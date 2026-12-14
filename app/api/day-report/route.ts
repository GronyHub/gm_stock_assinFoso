import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { actorKey } from '@/lib/clockState'
import { ensureAdhoc, dayKey, CHECKLIST_START } from '@/lib/dailyChecks'
import { isOwnerLevel } from '@/lib/roles'
import { viewablePeople } from '@/lib/myDay'
import { ACTIVE_STAFF_ORDERED } from '@/lib/staffList'
import { dayReport } from '@/lib/dayReport'
import { NextRequest } from 'next/server'

// GET ?day=YYYY-MM-DD[&person=name] -- the day report. With person: that person's own report (themselves, or someone they supervise).
// Without: the Team report, every person's report together (the owner and Joe). Counted by who each task falls on.
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const user = session.user as { username?: string | null; name?: string | null; role?: string | null }
    const q = req.nextUrl.searchParams
    const today = dayKey()
    const d = q.get('day') ?? ''
    const day = /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= CHECKLIST_START && d <= today ? d : today
    const self = actorKey(user as never)
    const person = (q.get('person') ?? '').toLowerCase()
    let people: string[]
    if (person) {
      if (person !== self && !viewablePeople(user).includes(person)) return badRequest('You cannot see that report.')
      people = [person]
    } else {
      if (!isOwnerLevel(user as never)) return badRequest('The Team report is for the owner and Joe. Your own report is on your Tasks.')
      people = ACTIVE_STAFF_ORDERED
    }
    const reports = await dayReport(day, people)
    await ensureAdhoc()
    const adhoc = await sql`SELECT recorded_by, category, note, minutes FROM daily_adhoc WHERE day = ${day} ORDER BY recorded_at` as unknown as { recorded_by: string; category: string; note: string; minutes: number }[]
    const extra = adhoc.filter(a => people.includes(String(a.recorded_by).toLowerCase()))
    return success({ day, team: !person, reports, adhoc: extra })
  } catch (e) { return handleError('day-report GET', e) }
}
