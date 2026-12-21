import sql from '@/lib/db'
import { getSetting } from '@/lib/shopSettings'
import { dayKey, weekStart } from '@/lib/dailyChecksShared'
import { isManagerName } from '@/lib/signers'

// A TASK DEADLINE (setting task_deadlines, chosen in the task's settings): { "<lawId>": { date, after, from } }.
//   date   the day it must be finished by (the shop's clock);
//   time   optional, HH:MM on that day (shop clock): the deadline passes at that time instead of at the end of the day;
//   after  what happens once that day has passed and it is still not done: 'none' (nothing), 'late' (shown as late), 'lock' (the people it is given to cannot clock in until it is done);
//   from   the day the deadline was set: a scheduled task counts as done when it was ticked on or after that day.
// Done: a scheduled task ticked; a weekly target reached for the week of the deadline; a fix task with no open rows left (or none of that person's share, when the rows are split).
// The CEO and the Managers are never held back.
export type DeadlineAfter = 'none' | 'late' | 'lock'
export type Deadline = { date: string; after: DeadlineAfter; from: string; time?: string }
export const deadlineSettings = async () => getSetting<Record<string, Deadline>>('task_deadlines', {})
export const isPast = (d: Deadline, today = dayKey(), now = new Date().toISOString().slice(11, 16)) => today > d.date || (today === d.date && !!d.time && now > d.time)

type Law = { id: number; label: string; law_type: string; tile_id: number | null; assignment: string | null; flag_key: string | null; target_measure: string | null; target_n: string | null; target_scale: boolean | null; target_ref: number | null }

// Who the task is given to (the CEO and the Managers are left out).
async function peopleOf(l: Law): Promise<string[]> {
  const { staffNames } = await import('@/lib/targets')
  const staff = await staffNames()
  let out: string[] = []
  if (l.law_type === 'target') out = staff
  else if (l.law_type === 'recurring') {
    const a = l.assignment ?? ''
    if (a.startsWith('person:')) out = [a.slice(7)]
    else if (a === 'opener' || a === 'closer') { const rr = await (await import('@/lib/rota')).rotaRolesFor(dayKey()).catch(() => null); const n = a === 'opener' ? rr?.opener : rr?.closer; out = n ? [n] : [] }
    else if (a === 'staff' || a === 'everyone') out = staff
  } else if (l.law_type === 'flag') out = Array.from((await flagShares(l)).keys())
  return out.map(x => x.toLowerCase()).filter(x => x && !isManagerName(x))
}

// A fix task's open rows per person (its position or its split share, from the fix task's card).
async function flagShares(l: Law): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  if (!l.flag_key) return out
  const { LAW_TO_CHIP } = await import('@/lib/flagChipMap'), fs = await import('@/lib/flagShares')
  const owners = await getSetting<Record<string, string>>('flag_owners', {}), shares = await getSetting<Record<string, string[]>>('flag_shares', {}), links = await getSetting<Record<string, number>>('flag_law_links', {})
  const chip = LAW_TO_CHIP[l.flag_key] ?? l.flag_key
  const keys = new Set([...Object.entries(links).filter(([, id]) => id === l.id).map(([k]) => k), ...[...Object.keys(owners), ...Object.keys(shares)].filter(k => { const c = k.split('|')[1]; return c === chip || c === l.flag_key })])
  let positions: string[] | null = null
  for (const k of keys) { const s = shares[k]; if (s && (s.length > 1 || s[0] === 'staff')) { positions = s; break } if (owners[k]) { positions = [owners[k]]; break } }
  if (!positions) return out
  const holders = await getSetting<{ ceo: string[]; manager: string[] }>('position_holders', { ceo: ['grony'], manager: ['joe'] })
  const rr = await (await import('@/lib/rota')).rotaRolesFor(dayKey()).catch(() => null), staff = await fs.allStaff()
  const rows = fs.orderRows((await (await import('@/lib/flagLaws')).openKeysAll()).keys[l.flag_key] ?? [])
  const slots = fs.slotsOf(positions, staff), single = positions.length === 1 && positions[0] !== 'staff', per: Record<string, number> = {}
  if (single) slots.forEach(s => { per[s] = rows.length }); else rows.forEach((_, i) => { const s = slots[i % slots.length]; if (s) per[s] = (per[s] ?? 0) + 1 })
  for (const s of slots) for (const w of (s.startsWith('staff:') ? [s.slice(6)] : s === 'opener' ? [rr?.opener ?? ''] : s === 'closer' ? [rr?.closer ?? ''] : (holders[s as 'ceo' | 'manager'] ?? []))) if (w) out.set(w, (out.get(w) ?? 0) + (per[s] ?? 0))
  return out
}

async function isDone(l: Law, who: string, d: Deadline): Promise<boolean> {
  if (l.law_type === 'recurring') {
    if (!l.tile_id) return false
    const [r] = await sql`SELECT 1 FROM daily_check_events WHERE tile_id = ${l.tile_id} AND value = 'Done' AND day >= ${d.from} LIMIT 1`
    return !!r
  }
  if (l.law_type === 'target') {
    const t = await import('@/lib/targets'), { measureOf } = await import('@/lib/targetMeasures')
    const m = measureOf(l.target_measure); if (!m || m.key === 'ticks') return true
    const ws = weekStart(d.date), target = t.scaled(await t.targetNFor({ id: l.id, target_n: l.target_n }, ws), await t.daysWorked(who, ws), l.target_scale !== false)
    return target <= 0 || (await t.measured(m.key, who, ws, l.target_ref)) >= target
  }
  if (l.law_type === 'flag') return ((await flagShares(l)).get(who) ?? 0) <= 0
  return true
}

const lawsWith = async (ids: number[]) => (ids.length ? await sql`SELECT id, COALESCE(NULLIF(title, ''), text) AS label, law_type, tile_id, assignment, flag_key, target_measure, target_n, target_scale, target_ref FROM page_laws WHERE id = ANY(${ids}) AND status = 'live'` as unknown as Law[] : [])

// The deadlines this person has missed and not finished yet (for the clock-in, the Waiting page and ticking before clocking in).
export type Missed = { lawId: number; tileId: number | null; label: string; date: string; after: DeadlineAfter }
export async function missedDeadlines(who0: string, onlyAfter?: DeadlineAfter): Promise<Missed[]> {
  const who = who0.toLowerCase()
  if (!who || isManagerName(who)) return []
  const all = await deadlineSettings(), today = dayKey()
  const ids = Object.entries(all).filter(([, d]) => d.after !== 'none' && (!onlyAfter || d.after === onlyAfter) && isPast(d, today)).map(([k]) => Number(k)).filter(Number.isInteger)
  const out: Missed[] = []
  for (const l of await lawsWith(ids)) {
    const d = all[String(l.id)]
    if (!(await peopleOf(l)).includes(who)) continue
    if (await isDone(l, who, d)) continue
    out.push({ lawId: l.id, tileId: l.tile_id, label: String(l.label).slice(0, 90), date: d.time ? `${d.date} ${d.time}` : d.date, after: d.after })
  }
  return out
}
export async function deadlineClockInMessage(who: string): Promise<string | null> {
  const m = await missedDeadlines(who, 'lock'); if (!m.length) return null
  return `The deadline has passed for ${m.map(x => `"${x.label}" (due ${x.date})`).join('; ')}. Finish ${m.length === 1 ? 'it' : 'them'}, then clock in.`
}
export async function canTickForDeadline(who: string, tileId: number): Promise<boolean> {
  return (await missedDeadlines(who, 'lock')).some(x => x.tileId === tileId)
}

// For the Waiting page: this person's tasks that are due within 2 days, or past their deadline, and not done yet.
export async function deadlineItems(who0: string): Promise<(Missed & { past: boolean })[]> {
  const who = who0.toLowerCase()
  if (!who || isManagerName(who)) return []
  const all = await deadlineSettings(), today = dayKey(), soon = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
  const ids = Object.entries(all).filter(([, d]) => d.date <= soon && (d.date >= today || d.after !== 'none')).map(([k]) => Number(k)).filter(Number.isInteger)
  const out: (Missed & { past: boolean })[] = []
  for (const l of await lawsWith(ids)) {
    const d = all[String(l.id)]
    if (!(await peopleOf(l)).includes(who) || (await isDone(l, who, d))) continue
    out.push({ lawId: l.id, tileId: l.tile_id, label: String(l.label).slice(0, 90), date: d.time ? `${d.date} ${d.time}` : d.date, after: d.after, past: isPast(d, today) })
  }
  return out
}
