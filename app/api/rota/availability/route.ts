import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { recordActivity } from '@/lib/logger'
import { pushToUsers } from '@/lib/checklistAlerts'
import { dayKey } from '@/lib/dailyChecksShared'
import { ACTIVE_STAFF } from '@/lib/staffList'
import { once } from '@/lib/once'
import { NextRequest } from 'next/server'

// A change in a staff member's availability (21 Dec 2026): they have more time and can work more, or less, or their free times changed. Told to Joe and the owner, shown on the Rota page.
// POST { kind: 'more' | 'less' | 'change', from, to?, days?, fromTime?, toTime?, note?, staff? }; GET -> the open ones (a manager sees everyone's, a staff member their own); DELETE ?id= withdraws one.
const KINDS: Record<string, string> = { more: 'can work more', less: 'can work less', change: 'availability changed' }
const cap = (n: string) => n.charAt(0).toUpperCase() + n.slice(1)
const ensure = once(async () => { await sql`CREATE TABLE IF NOT EXISTS staff_availability (id SERIAL PRIMARY KEY, staff_name TEXT NOT NULL, kind TEXT NOT NULL, start_date DATE NOT NULL, end_date DATE, days TEXT, from_time TEXT, to_time TEXT, note TEXT, entered_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`.catch(() => {}) })

export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensure()
    const me = actorKey(session?.user as never), owner = isOwnerLevel(session?.user as never), today = dayKey()
    const rows = await sql`SELECT id, staff_name, kind, start_date::text AS start_date, end_date::text AS end_date, days, from_time, to_time, note, created_at FROM staff_availability WHERE (end_date IS NULL OR end_date >= ${today}) ORDER BY created_at DESC LIMIT 200` as unknown as { staff_name: string }[]
    return success(owner ? rows : rows.filter(r => r.staff_name.toLowerCase() === me))
  } catch (e) { return handleError('availability GET', e) }
}
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const b = await req.json().catch(() => ({})), me = actorKey(session?.user as never), owner = isOwnerLevel(session?.user as never)
    const who = owner && b.staff ? String(b.staff).toLowerCase() : me
    if (!ACTIVE_STAFF.includes(who) || who === 'grony') return badRequest('Availability is reported for the team members on the rota.')
    const kind = String(b.kind), from = String(b.from ?? ''), to = String(b.to ?? '')
    if (!KINDS[kind]) return badRequest('Say what changed.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return badRequest('Pick the day it starts.')
    if (to && (!/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from)) return badRequest('The last day cannot be before the first.')
    const t = (v: unknown) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v ?? '')) ? String(v) : null)
    const days = (Array.isArray(b.days) ? b.days : []).map((d: unknown) => String(d).toLowerCase()).filter((d: string) => ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].includes(d)).join(',') || null
    const note = String(b.note ?? '').trim().slice(0, 300)
    await ensure()
    const [row] = await sql`INSERT INTO staff_availability (staff_name, kind, start_date, end_date, days, from_time, to_time, note, entered_by) VALUES (${cap(who)}, ${kind}, ${from}, ${to || null}, ${days}, ${t(b.fromTime)}, ${t(b.toTime)}, ${note || null}, ${me}) RETURNING id`
    const when = `${from}${to ? ` to ${to}` : ' onwards'}${days ? `, ${days}` : ''}${t(b.fromTime) ? `, ${t(b.fromTime)}${t(b.toTime) ? `-${t(b.toTime)}` : ''}` : ''}`
    void recordActivity(me, 'reported a change in availability', `${cap(who)}: ${KINDS[kind]}, ${when}${note ? ` (${note})` : ''}`)
    void pushToUsers(['grony', 'joe'].filter(n => n !== me), `${cap(who)}: ${KINDS[kind]}`, `${when}${note ? `: ${note}` : ''}.`)
    return success({ id: row.id }, 201)
  } catch (e) { return handleError('availability POST', e) }
}
export async function DELETE(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensure()
    const id = Number(req.nextUrl.searchParams.get('id')), me = actorKey(session?.user as never), owner = isOwnerLevel(session?.user as never)
    if (!Number.isInteger(id)) return badRequest('Missing id')
    await sql`DELETE FROM staff_availability WHERE id = ${id} AND (${owner} OR LOWER(staff_name) = ${me})`
    return success({ ok: true })
  } catch (e) { return handleError('availability DELETE', e) }
}
