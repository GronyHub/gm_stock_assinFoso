import { requireAuth, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { actorKey } from '@/lib/clockState'
import { isOwnerLevel } from '@/lib/roles'
import { NextRequest } from 'next/server'

// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD -- what the Time grid shows beside each recorded day (14 Dec 2026):
// the rota's planned hours, any lateness or absence the person reported, and the points their times earned them
// (late or absent without telling the shop, back-dated clock-ins, refusing a break). Points of other people only for the owner and Joe.
const TIME_SOURCES = ['attendance', 'backdate', 'backdate-point', 'break-refused']
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const q = req.nextUrl.searchParams, ok = (d: string | null) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d)
    const to = ok(q.get('to')) ? q.get('to')! : new Date().toISOString().slice(0, 10)
    const from = ok(q.get('from')) ? q.get('from')! : new Date(Date.now() - 62 * 864e5).toISOString().slice(0, 10)
    const me = actorKey(session.user as never), boss = isOwnerLevel(session.user as never)
    const rota = await sql`SELECT LOWER(staff_name) AS staff, rota_date::text AS date, sched_in, sched_out, is_off FROM staff_rota WHERE rota_date BETWEEN ${from}::date AND ${to}::date`
    const reports = await sql`SELECT LOWER(staff_name) AS staff, start_date::text AS start_date, end_date::text AS end_date, COALESCE(absence_type, 'absent') AS type, expected_time FROM staff_absences WHERE end_date >= ${from}::date AND start_date <= ${to}::date`
    const points = await sql`SELECT LOWER(staff) AS staff, day, SUM(points)::int AS points, string_agg(reason, ' | ') AS reasons FROM staff_penalties
      WHERE status = 'active' AND source = ANY(${TIME_SOURCES}) AND day BETWEEN ${from} AND ${to} AND (${boss} OR LOWER(staff) = ${me}) GROUP BY 1, 2`
    return success({ rota, reports, points })
  } catch (e) { return handleError('staff-times extras', e) }
}
