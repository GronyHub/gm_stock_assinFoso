import sql from '@/lib/db'
import { once } from '@/lib/once'
import { parseTimeMins } from '@/lib/staffTimes'

// Time on a break is not time worked. Each break is recorded with the minute it started and the minute it ended (Ghana is on GMT, so UTC minutes are the shop's minutes).
// A break the person presses themselves, or one a supervisor presses for them after they were out more than half an hour, is never backdated: it starts when the button is pressed.
// A break still open when the person clocks out ends at the clock-out.
export const ensureBreaks = once(async () => {
  await sql`CREATE TABLE IF NOT EXISTS staff_breaks (id SERIAL PRIMARY KEY, staff TEXT NOT NULL, day TEXT NOT NULL, start_min INTEGER NOT NULL, end_min INTEGER,
    started_by TEXT, forced BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`.catch(() => {})
  await sql`CREATE INDEX IF NOT EXISTS staff_breaks_day ON staff_breaks (day, staff)`.catch(() => {})
})
export const nowMin = () => { const d = new Date(); return d.getUTCHours() * 60 + d.getUTCMinutes() }
const today = () => new Date().toISOString().slice(0, 10)

export async function startBreak(staff: string, day: string, by: string, forced: boolean) {
  await ensureBreaks()
  const s = staff.toLowerCase()
  const [open] = await sql`SELECT id FROM staff_breaks WHERE staff = ${s} AND day = ${day} AND end_min IS NULL`
  if (open) return
  await sql`INSERT INTO staff_breaks (staff, day, start_min, started_by, forced) VALUES (${s}, ${day}, ${nowMin()}, ${by.toLowerCase()}, ${forced})`
}
export async function endBreak(staff: string, day: string) {
  await ensureBreaks()
  await sql`UPDATE staff_breaks SET end_min = ${nowMin()} WHERE staff = ${staff.toLowerCase()} AND day = ${day} AND end_min IS NULL`
}

// Minutes on break, per person and day: key "name|YYYY-MM-DD" (name in lower case).
export async function breakMinutes(from: string, to: string): Promise<Map<string, number>> {
  await ensureBreaks()
  const rows = await sql`SELECT b.staff, b.day, b.start_min, b.end_min, t.actual_out FROM staff_breaks b
    LEFT JOIN staff_times t ON LOWER(t.staff_name) = b.staff AND t.work_date::text = b.day
    WHERE b.day >= ${from} AND b.day <= ${to}` as unknown as { staff: string; day: string; start_min: number; end_min: number | null; actual_out: string | null }[]
  const out = new Map<string, number>(), nowM = nowMin(), td = today()
  for (const r of rows) {
    const outM = r.actual_out ? parseTimeMins(r.actual_out) : null
    const end = r.end_min ?? (outM != null && outM >= r.start_min ? outM : r.day === td ? nowM : r.start_min)
    const m = Math.max(0, end - r.start_min)
    const k = `${r.staff}|${r.day}`
    out.set(k, (out.get(k) ?? 0) + m)
  }
  return out
}
