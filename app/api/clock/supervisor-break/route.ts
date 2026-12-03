import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { recordActivity } from '@/lib/logger'
import { actorKey } from '@/lib/clockState'
import { canLogAgainst, logsNeedConfirm } from '@/lib/violationLog'
import { SIGNERS } from '@/lib/signers'
import { parseTimeMins } from '@/lib/staffTimes'
import { lastActivity, to12h } from '@/lib/attendance'
import { addPoint } from '@/lib/penalties'
import { startBreak, nowMin } from '@/lib/breaks'
import { pushToUsers } from '@/lib/checklistAlerts'
import { cap } from '@/lib/strings'
import { once } from '@/lib/once'
import { NextRequest } from 'next/server'

// A supervisor presses Break for a staff member who has been out of the shop for more than 30 minutes and did not press it themselves (the owner and Joe for anyone,
// Bino for James: the same rights as logging a violation). The break starts NOW: it is never backdated, so the supervisor cannot set the time the person went out.
// The person gets a violation for not pressing Break themselves, and the minutes on break are not counted as hours worked.
const IDLE_MIN = 30
const ensureCol = once(async () => { await sql`ALTER TABLE staff_times ADD COLUMN IF NOT EXISTS on_break BOOLEAN NOT NULL DEFAULT FALSE`.catch(() => {}) })

async function state(staff: string) {
  await ensureCol()
  const day = new Date().toISOString().slice(0, 10)
  const [t] = await sql`SELECT actual_in, actual_out, on_break FROM staff_times WHERE LOWER(staff_name) = ${staff} AND work_date = ${day} AND actual_in IS NOT NULL AND staff_name <> '__shop_open__'` as unknown as { actual_in: string; actual_out: string | null; on_break: boolean }[]
  if (!t || t.actual_out || t.on_break) return { day, ok: false as const }
  const inM = parseTimeMins(t.actual_in)
  if (inM == null) return { day, ok: false as const }
  const a = await lastActivity(staff, day, inM)
  const idle = nowMin() - a.mins
  return { day, ok: true as const, idle, last: a.found ? to12h(a.mins) : t.actual_in }
}

// GET ?staff= -- can I press Break for this person right now?
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const staff = String(req.nextUrl.searchParams.get('staff') ?? '').toLowerCase()
    if (!SIGNERS.includes(staff) || staff === 'grony' || !canLogAgainst(session.user as never, staff)) return success({ can: false })
    const s = await state(staff)
    if (!s.ok) return success({ can: false })
    return success({ can: true, idle: s.idle, eligible: s.idle >= IDLE_MIN, last: s.last })
  } catch (e) { return handleError('supervisor-break GET', e) }
}

// POST { staff }
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const b = await req.json().catch(() => ({}))
    const staff = String(b.staff ?? '').toLowerCase(), me = actorKey(session.user as never)
    if (!SIGNERS.includes(staff) || staff === 'grony' || staff === me || !canLogAgainst(session.user as never, staff)) return badRequest('You cannot put this person on break.')
    const s = await state(staff)
    if (!s.ok) return badRequest('That person is not clocked in, or is already on break.')
    if (s.idle < IDLE_MIN) return badRequest(`They have been out of the shop for ${Math.max(0, s.idle)} minutes. You can press Break for them after ${IDLE_MIN} minutes.`)
    await sql`UPDATE staff_times SET on_break = TRUE WHERE LOWER(staff_name) = ${staff} AND work_date = ${s.day}`
    await startBreak(staff, s.day, me, true)
    await addPoint({ staff, reason: `Did not press Break when going out (${me} put them on break after ${s.idle} minutes away)`, source: 'break-refused', ref: `break:${s.day}:${nowMin()}`, day: s.day, by: me, status: logsNeedConfirm(session.user as never) ? 'pending' : 'active', violation: 'Did not press Break' })
    void pushToUsers([staff], `${cap(me)} put you on break`, `You were away from the shop for ${s.idle} minutes without pressing Break. The break started now and is not counted as hours worked. A violation was recorded. Press End Break when you are back.`)
    void recordActivity(me, 'put a colleague on break', `${cap(staff)} (away ${s.idle} minutes, last seen at the shop ${s.last})`)
    return success({ ok: true, idle: s.idle })
  } catch (e) { return handleError('supervisor-break POST', e) }
}
