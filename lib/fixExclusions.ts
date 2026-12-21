// Rows a fix task leaves out (setting fix_exclusions, keyed "<list>|<chip>"): by type, pack kind, group, a stock rule, or picked items. Chosen in the task's settings.
export type FixExclusion = { types?: string[]; gmc?: string[]; groups?: string[]; items?: number[]; stock?: { op: 'lt' | 'lte' | 'eq' | 'gte' | 'gt'; n: number } | null; every?: string[]; only?: ExDim[] }   // only: the parts that read "Only these" instead of "Leave these out"
export type ExDim = 'types' | 'gmc' | 'groups' | 'items' | 'stock' | 'every'
export const EX_DIMS: ExDim[] = ['types', 'gmc', 'groups', 'every', 'stock', 'items']
// How often an item is counted (its Count every column on Live): daily, every 3, 7, 15, 30 or 45 days, or Automatic.
export const EVERY_OPTIONS: [string, string][] = [['daily', 'Daily'], ['3', 'Every 3 days'], ['7', 'Every 7 days'], ['15', 'Every 15 days'], ['30', 'Every 30 days'], ['45', 'Every 45 days'], ['auto', 'Automatic']]
export type ExcludeRow = { id: number; type: string; gmc: string; group: string; soh: number; every?: string }
// Does the row match one part of the rule (its types, pack kinds, groups, stock level or single items)? A part with nothing chosen matches nothing and is skipped.
export function matchesDim(ex: FixExclusion | undefined, d: ExDim, r: ExcludeRow): boolean | null {
  if (!ex) return null
  if (d === 'items') return ex.items?.length ? ex.items.includes(r.id) : null
  if (d === 'types') return ex.types?.length ? ex.types.includes(r.type) : null
  if (d === 'gmc') return ex.gmc?.length ? !!r.gmc && ex.gmc.includes(r.gmc) : null
  if (d === 'groups') return ex.groups?.length ? ex.groups.includes(r.group || '(no group)') : null
  if (d === 'every') return ex.every?.length ? !!r.every && ex.every.includes(r.every) : null
  const s = ex.stock
  if (!s || !Number.isFinite(s.n)) return null
  const v = r.soh, n = s.n
  return (s.op === 'lt' && v < n) || (s.op === 'lte' && v <= n) || (s.op === 'eq' && v === n) || (s.op === 'gte' && v >= n) || (s.op === 'gt' && v > n)
}
// A fix leaves a row out when it matches a part set to "Leave these out", or fails a part set to "Only these". (A rule with no "only" parts works exactly as before.)
export function isExcluded(ex: FixExclusion | undefined, r: ExcludeRow): boolean {
  if (!ex) return false
  for (const d of EX_DIMS) {
    const m = matchesDim(ex, d, r); if (m === null) continue
    if (ex.only?.includes(d) ? !m : m) return true
  }
  return false
}
// The Daily Count's "Includes": a row is counted every morning when it is one of the single items chosen, or when it matches every other part chosen.
export function isIncluded(ex: FixExclusion | undefined, r: ExcludeRow): boolean {
  if (!ex) return false
  if (ex.items?.includes(r.id)) return true
  let any = false
  for (const d of EX_DIMS) { if (d === 'items') continue; const m = matchesDim(ex, d, r); if (m === null) continue; any = true; if (!m) return false }
  return any
}
export const STOCK_OPS: { key: 'lt' | 'lte' | 'eq' | 'gte' | 'gt'; label: string }[] = [{ key: 'lt', label: 'below' }, { key: 'lte', label: 'at or below' }, { key: 'eq', label: 'exactly' }, { key: 'gte', label: 'at or above' }, { key: 'gt', label: 'above' }]
