import { requireAuth, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isOwnerLevel } from '@/lib/roles'
import { parseTimeMins } from '@/lib/staffTimes'
import { breakMinutes, nowMin } from '@/lib/breaks'

// The team as one list, for the Waiting page's Everyone view: who is in now, hours, points, lateness and sales over the last 30 days. Owner and Joe only.
export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  const me = String((session.user as { username?: string }).username ?? '').toLowerCase()
  if (!isOwnerLevel(session.user as never) && me !== 'joe') return success({ people: [] })
  try {
    const today = new Date().toISOString().slice(0, 10)
    const from = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10)
    const [users, times, pens, sales, brk, shirts, opens] = await Promise.all([
      sql`SELECT LOWER(username) AS u FROM app_users WHERE active IS NOT FALSE AND role NOT IN ('owner', 'children_manager') ORDER BY username`,
      sql`SELECT LOWER(staff_name) AS who, work_date::text AS day, actual_in, actual_out, on_break FROM staff_times WHERE work_date >= ${from} AND actual_in IS NOT NULL AND staff_name <> '__shop_open__'`,
      sql`SELECT staff, reason, points, counted, status FROM staff_penalties WHERE kind = 'violation' AND status IN ('active', 'pending') AND day >= ${from}`,
      sql`SELECT LOWER(staff_name) AS who, COALESCE(SUM(price * COALESCE(quantity, 1)), 0)::float AS total FROM live_sale_taps WHERE NOT COALESCE(undone, false) AND tapped_at >= ${from}::date GROUP BY 1`,
      breakMinutes(from, today).catch(() => new Map<string, number>()),
      sql`SELECT LOWER(staff_name) AS who FROM staff_profiles WHERE NOT COALESCE(has_company_tshirt, false) AND tshirt_due_date IS NOT NULL AND tshirt_due_date < CURRENT_DATE`.catch(() => []),
      sql`SELECT LOWER(staff_name) AS who, COUNT(*)::int AS n FROM staff_times WHERE actual_in IS NOT NULL AND actual_out IS NULL AND staff_name <> '__shop_open__' AND work_date < CURRENT_DATE GROUP BY 1`.catch(() => []),
    ])
    const nowM = nowMin()
    const people = (users as { u: string }[]).map(({ u }) => {
      const mine = (times as { who: string; day: string; actual_in: string; actual_out: string | null; on_break: boolean }[]).filter(t => t.who === u)
      const t = mine.find(x => x.day === today) ?? null
      let minutes = 0, days = 0
      for (const x of mine) {
        const a = parseTimeMins(x.actual_in), z = x.actual_out ? parseTimeMins(x.actual_out) : (x.day === today ? nowM : null)
        if (a != null && z != null && z > a) { minutes += Math.max(0, z - a - (brk.get(`${u}|${x.day}`) ?? 0)); days += 1 }
      }
      const a = t ? parseTimeMins(t.actual_in) : null, z = t ? (t.actual_out ? parseTimeMins(t.actual_out) : nowM) : null
      const workedToday = a != null && z != null && z > a ? Math.max(0, z - a - (brk.get(`${u}|${today}`) ?? 0)) : 0
      const ps = (pens as { staff: string; reason: string; points: number; counted: boolean; status: string }[]).filter(p => String(p.staff).toLowerCase() === u)
      return {
        shirtOverdue: (shirts as { who: string }[]).some(x => x.who === u), openDays: Number((opens as { who: string; n: number }[]).find(x => x.who === u)?.n ?? 0),
        name: u, in: t?.actual_in ?? null, out: t?.actual_out ?? null, onBreak: !!t?.on_break && !t?.actual_out, workedToday,
        minutes, days,
        points: ps.filter(p => p.counted && p.status === 'active').reduce((s, p) => s + Number(p.points), 0),
        pilot: ps.filter(p => !p.counted).reduce((s, p) => s + Number(p.points), 0),
        pending: ps.filter(p => p.status === 'pending').length,
        late: ps.filter(p => /^Late without/i.test(p.reason)).length, absent: ps.filter(p => /^Absent without/i.test(p.reason)).length,
        sales: Number((sales as { who: string; total: number }[]).find(s => s.who === u)?.total ?? 0),
      }
    })
    return success({ people })
  } catch (e) { return handleError('team-list GET', e) }
}
