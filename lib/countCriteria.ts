import { getSetting, setSetting } from '@/lib/shopSettings'

// What "Automatic" means for Count every (15 Dec 2026): the owner's criteria, in Settings > Automatic counting. The defaults are exactly the rules the app
// always used, so nothing changes until the owner changes one.
//   - Dormant: the last `dormantCounts` counts were all zero and nothing was bought since -> the item drops off the count lists.
//   - Used in the shop (GMC): an item sold to Grony Multimedia as Customer is counted every `gmcDays` days.
//   - Steady: the last `steadyCounts` counts were the same number and nothing was bought since -> every `steadyDays` days.
//   - Everything else: every `normalDays` days.
//   - To fix (the "To count" task on Live and Count): on or off, and how many days overdue an item must be before it counts as a fix (0 = as soon as it is due).
export type CountCriteria = { dormantOn: boolean; dormantCounts: number; gmcOn: boolean; gmcDays: number; steadyOn: boolean; steadyCounts: number; steadyDays: number; normalDays: number; fixOn: boolean; fixOverdueDays: number }
export const DEFAULT_COUNT_CRITERIA: CountCriteria = { dormantOn: true, dormantCounts: 2, gmcOn: true, gmcDays: 7, steadyOn: true, steadyCounts: 3, steadyDays: 30, normalDays: 15, fixOn: true, fixOverdueDays: 0 }
const clamp = (v: unknown, lo: number, hi: number, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d }
export function cleanCriteria(b: Partial<Record<keyof CountCriteria, unknown>>): CountCriteria {
  const d = DEFAULT_COUNT_CRITERIA
  return { dormantOn: b.dormantOn === undefined ? d.dormantOn : !!b.dormantOn, dormantCounts: clamp(b.dormantCounts, 1, 10, d.dormantCounts), gmcOn: b.gmcOn === undefined ? d.gmcOn : !!b.gmcOn,
    gmcDays: clamp(b.gmcDays, 1, 365, d.gmcDays), steadyOn: b.steadyOn === undefined ? d.steadyOn : !!b.steadyOn, steadyCounts: clamp(b.steadyCounts, 2, 10, d.steadyCounts),
    steadyDays: clamp(b.steadyDays, 1, 365, d.steadyDays), normalDays: clamp(b.normalDays, 1, 365, d.normalDays), fixOn: b.fixOn === undefined ? d.fixOn : !!b.fixOn, fixOverdueDays: clamp(b.fixOverdueDays, 0, 365, d.fixOverdueDays) }
}
export async function getCountCriteria(): Promise<CountCriteria> { return cleanCriteria(await getSetting<Partial<CountCriteria>>('count_criteria', {})) }
export async function saveCountCriteria(v: CountCriteria, by: string) { await setSetting('count_criteria', v, by) }
// The numbers the count queries use. A switched-off dormant rule becomes "never enough counts"; the history window covers both rules.
export function queryCriteria(c: CountCriteria) {
  return { dn: c.dormantOn ? c.dormantCounts : 1000, limit: Math.max(c.dormantOn ? c.dormantCounts : 1, c.steadyOn ? c.steadyCounts : 1), sn: c.steadyOn ? c.steadyCounts : 1000, steadyDays: c.steadyDays, normalDays: c.normalDays, gmcDays: c.gmcDays, gmcOn: c.gmcOn }
}
