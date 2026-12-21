import { requireAuth, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { NextRequest } from 'next/server'

// ── Staff config ────────────────────────────────────────────────────────────
// Rawlings has resigned: the rota is planned for the active staff only. His past rota records are kept.
const FULL_TIME = ['Joe', 'James']
const ALL_STAFF = ['Joe', 'James', 'Bino']
const MONTHLY_TARGET = 210  // hours, full-time
const LEAVE_TARGET   = 170  // hours on a leave month
const BINO_TARGET    = 100

// Shift definitions (full-time)
type Shift = { in: string; out: string; hours: number }
const SHIFTS: Record<string, Shift> = {
  opener:  { in: '8:00am',   out: '5:00pm',  hours: 9 },
  mid:     { in: '10:00am',  out: '7:00pm',  hours: 9 },
  closer:  { in: '11:30am',  out: '8:00pm',  hours: 8.5 },
  full:    { in: '8:00am',   out: '8:00pm',  hours: 12 },
}

// Bino fixed shifts
const BINO_WKDAY = { in: '3:45pm', out: '6:45pm', hours: 3 }
const BINO_SAT   = { in: '10:00am', out: '6:30pm', hours: 8.5 }

// Off-day rotation: week index (0-3) → preferred off day (1=Mon…6=Sat)
// Joe and James never share the same off day
const OFF_ROTATION: Record<string, number[]> = {
  Joe:      [2, 3, 4, 6],  // Tue, Wed, Thu, Sat
  James:    [4, 6, 2, 3],  // Thu, Sat, Tue, Wed
}

// Changes in availability that staff reported (staff_availability, 21 Dec 2026), used by the plan:
//   can work more: with times, the shift becomes those times; without, a longer shift (the 10:00am-7:00pm one);
//   can work less / times changed: with times, the shift is cut to those times; without times it cannot be applied and is listed for the manager.
// The full-time staff keep their off day; their "can work more" is listed (nothing to add). The rota is still checked by hand.
type Avail = { staff_name: string; kind: string; start_date: string; end_date: string | null; days: string | null; from_time: string | null; to_time: string | null }
const DOW3 = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const toMin12 = (t: string) => { const m = /^(\d{1,2}):(\d{2})(am|pm)$/i.exec(t); if (!m) return null; let h = Number(m[1]) % 12; if (m[3].toLowerCase() === 'pm') h += 12; return h * 60 + Number(m[2]) }
const toMin24 = (t: string | null) => { const m = /^(\d{2}):(\d{2})$/.exec(t ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null }
const fmt12 = (min: number) => { const h = Math.floor(min / 60), m = min % 60, ap = h >= 12 ? 'pm' : 'am', h12 = h % 12 === 0 ? 12 : h % 12; return `${h12}:${String(m).padStart(2, '0')}${ap}` }

function isoDate(y: number, m: number, d: number) {
  return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`
}

function daysInMonth(y: number, m: number) {
  return new Date(y, m, 0).getDate()
}

function weekIndex(date: Date): number {
  // ISO week of month (0-based), capped at 3
  const firstDay = new Date(date.getFullYear(), date.getMonth(), 1)
  const weekOfYear = (d: Date) => Math.floor((d.getTime() - firstDay.getTime()) / (7 * 86400000))
  return Math.min(weekIndex2(date), 3)
}

function weekIndex2(date: Date): number {
  return Math.floor((date.getDate() - 1) / 7)
}

type RotaEntry = {
  staff_name: string
  rota_date: string
  sched_in: string | null
  sched_out: string | null
  is_off: boolean
  role: string | null
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error

  const { year, month, leaveStaff } = await req.json()
  // leaveStaff: array of staff names who are on paid leave this month (170h target)

  // Load absences for this month
  const firstDay = isoDate(year, month, 1)
  const lastDay  = isoDate(year, month, daysInMonth(year, month))
  const absences = await sql`
    SELECT staff_name, start_date::text AS start_date, end_date::text AS end_date
    FROM staff_absences
    WHERE COALESCE(absence_type, '') <> 'late' AND start_date <= ${lastDay} AND end_date >= ${firstDay}
  `

  let avail: Avail[] = []
  try { avail = await sql`SELECT staff_name, kind, start_date::text AS start_date, end_date::text AS end_date, days, from_time, to_time FROM staff_availability WHERE start_date <= ${lastDay} AND (end_date IS NULL OR end_date >= ${firstDay})` as unknown as Avail[] } catch { /* no availability reported yet */ }
  const applied: string[] = [], unapplied: string[] = []
  // The shift a person gets on a day once their reported availability is taken into account.
  function withAvail(staff: string, dateStr: string, dow: number, shift: { in: string; out: string; hours: number }): { in: string; out: string; hours: number } {
    let cur = shift
    for (const a of avail.filter(x => x.staff_name.toLowerCase() === staff.toLowerCase() && x.start_date <= dateStr && (!x.end_date || x.end_date >= dateStr) && (!x.days || x.days.split(',').includes(DOW3[dow])))) {
      const f = toMin24(a.from_time), t = toMin24(a.to_time), ci = toMin12(cur.in), co = toMin12(cur.out)
      if (ci == null || co == null) continue
      if (a.kind === 'more') {
        if (FULL_TIME.includes(staff)) { const m = `${staff}: can work more from ${a.start_date} (already full-time)`; if (!unapplied.includes(m)) unapplied.push(m); continue }
        const nin = f ?? toMin12(SHIFTS.mid.in)!, nout = t ?? toMin12(SHIFTS.mid.out)!
        if (nout > nin) { cur = { in: fmt12(Math.min(ci, nin)), out: fmt12(Math.max(co, nout)), hours: Math.round((Math.max(co, nout) - Math.min(ci, nin)) / 30) / 2 }; applied.push(`${staff} ${dateStr}: longer shift ${cur.in}-${cur.out}`) }
      } else if (f != null || t != null) {
        const nin = Math.max(ci, f ?? ci), nout = Math.min(co, t ?? co)
        if (nout > nin) { cur = { in: fmt12(nin), out: fmt12(nout), hours: Math.round((nout - nin) / 30) / 2 }; applied.push(`${staff} ${dateStr}: shift cut to ${cur.in}-${cur.out}`) }
      } else { const m = `${staff}: reported "${a.kind === 'less' ? 'can work less' : 'times changed'}" from ${a.start_date} without hours, not applied`; if (!unapplied.includes(m)) unapplied.push(m) }
    }
    return cur
  }

  function isAbsent(staff: string, dateStr: string): boolean {
    return absences.some(a =>
      a.staff_name === staff && a.start_date <= dateStr && a.end_date >= dateStr
    )
  }

  // Build weekly off-day map: staffName → Set of dates that are off
  // Strategy: each week, assign off day from rotation, but skip if staff is already absent
  const offDays: Record<string, Set<string>> = {}
  for (const s of FULL_TIME) offDays[s] = new Set()

  const totalDays = daysInMonth(year, month)
  // Group working days by week
  const weekDays: Record<number, Date[]> = {}
  for (let d = 1; d <= totalDays; d++) {
    const date = new Date(year, month - 1, d)
    const dow = date.getDay()
    if (dow === 0) continue // Sunday always off
    const wi = weekIndex2(date)
    if (!weekDays[wi]) weekDays[wi] = []
    weekDays[wi].push(date)
  }

  for (const [wiStr, days] of Object.entries(weekDays)) {
    const wi = Number(wiStr)
    for (const staff of FULL_TIME) {
      const preferredDow = OFF_ROTATION[staff][wi % 4]
      // Find the preferred day in this week that staff is NOT already absent
      const candidate = days.find(d => d.getDay() === preferredDow && !isAbsent(staff, isoDate(d.getFullYear(), d.getMonth()+1, d.getDate())))
      if (candidate) {
        offDays[staff].add(isoDate(candidate.getFullYear(), candidate.getMonth()+1, candidate.getDate()))
      } else {
        // Fall back: first available day in this week that isn't their off day yet
        const fallback = days.find(d => {
          const ds = isoDate(d.getFullYear(), d.getMonth()+1, d.getDate())
          return !isAbsent(staff, ds) && !offDays[staff].has(ds)
        })
        if (fallback) {
          offDays[staff].add(isoDate(fallback.getFullYear(), fallback.getMonth()+1, fallback.getDate()))
        }
      }
    }
  }

  // Generate all entries
  const entries: RotaEntry[] = []

  for (let d = 1; d <= totalDays; d++) {
    const date = new Date(year, month - 1, d)
    const dow  = date.getDay()
    const dateStr = isoDate(year, month, d)
    const isSunday = dow === 0
    const isSat    = dow === 6

    for (const staff of ALL_STAFF) {
      // Sunday: all off
      if (isSunday) {
        entries.push({ staff_name: staff, rota_date: dateStr, sched_in: null, sched_out: null, is_off: true, role: null })
        continue
      }

      // Bino
      if (staff === 'Bino') {
        if (isAbsent('Bino', dateStr)) {
          entries.push({ staff_name: 'Bino', rota_date: dateStr, sched_in: null, sched_out: null, is_off: true, role: null })
        } else if (isSat) {
          { const sh = withAvail('Bino', dateStr, dow, BINO_SAT); entries.push({ staff_name: 'Bino', rota_date: dateStr, sched_in: sh.in, sched_out: sh.out, is_off: false, role: 'normal' }) }
        } else {
          { const sh = withAvail('Bino', dateStr, dow, BINO_WKDAY); entries.push({ staff_name: 'Bino', rota_date: dateStr, sched_in: sh.in, sched_out: sh.out, is_off: false, role: 'normal' }) }
        }
        continue
      }

      // Full-time staff
      const absent = isAbsent(staff, dateStr)
      const dayOff = offDays[staff]?.has(dateStr) ?? false

      if (absent || dayOff) {
        entries.push({ staff_name: staff, rota_date: dateStr, sched_in: null, sched_out: null, is_off: true, role: null })
        continue
      }

      // Working day — determine available full-time on this day
      const workingFT = FULL_TIME.filter(s => !isAbsent(s, dateStr) && !(offDays[s]?.has(dateStr)))

      // Assign role/shift
      let shift: Shift = SHIFTS.mid
      let role = 'normal'

      // Opener: Joe first, else James
      const openerStaff = workingFT.find(s => s === 'Joe') ?? workingFT.find(s => s === 'James')
      // Closer: James (if not the opener)
      const closerStaff = workingFT.find(s => s !== openerStaff && s === 'James')

      if (staff === openerStaff) {
        // If only 1-2 working full-time, opener covers a longer shift
        shift = workingFT.length <= 2 ? SHIFTS.full : SHIFTS.opener
        role = 'opener'
      } else if (staff === closerStaff) {
        shift = SHIFTS.closer
        role = 'closer'
      } else {
        shift = SHIFTS.mid
        role = 'normal'
      }

      const sh2 = withAvail(staff, dateStr, dow, shift)
      entries.push({ staff_name: staff, rota_date: dateStr, sched_in: sh2.in, sched_out: sh2.out, is_off: false, role })
    }
  }

  // Batch upsert all entries in parallel
  if (entries.length > 0) {
    await Promise.all(entries.map(e =>
      sql`
        INSERT INTO staff_rota (staff_name, rota_date, sched_in, sched_out, is_off, role)
        VALUES (${e.staff_name}, ${e.rota_date}, ${e.sched_in}, ${e.sched_out}, ${e.is_off}, ${e.role})
        ON CONFLICT (staff_name, rota_date) DO UPDATE
          SET sched_in=EXCLUDED.sched_in, sched_out=EXCLUDED.sched_out, is_off=EXCLUDED.is_off, role=EXCLUDED.role
      `
    ))
  }

  return success({ ok: true, count: entries.length, applied, unapplied })
}
