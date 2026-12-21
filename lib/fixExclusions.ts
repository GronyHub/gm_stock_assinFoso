// Rows a fix task leaves out (setting fix_exclusions, keyed "<list>|<chip>"): by type, pack kind, group, a stock rule, or picked items. Chosen in the task's settings.
export type FixExclusion = { types?: string[]; gmc?: string[]; groups?: string[]; items?: number[]; stock?: { op: 'lt' | 'lte' | 'eq' | 'gte' | 'gt'; n: number } | null; every?: string[]; only?: ExDim[]; rules?: ColRule[]; rulesJoin?: 'all' | 'any'; rulesMode?: 'out' | 'only' }   // only: the parts that read "Only these" instead of "Leave these out"
// Rules on any column of the page's list (21 Dec 2026): "Group is Stationery", "Sold 90d is at most 0", "Phone is empty". A rule names a column of the list, a test and a value.
export type ColRule = { col: string; op: string; v: string }
export const NUM_OPS: [string, string][] = [['lt', 'is below'], ['lte', 'is at most'], ['eq', 'is exactly'], ['ne', 'is not'], ['gte', 'is at least'], ['gt', 'is above'], ['empty', 'is empty'], ['filled', 'is filled']]
export const TEXT_OPS: [string, string][] = [['is', 'is'], ['isnot', 'is not'], ['contains', 'contains'], ['notcontains', 'does not contain'], ['empty', 'is empty'], ['filled', 'is filled']]
export const ALL_OPS: [string, string][] = [...NUM_OPS, ...TEXT_OPS.filter(([k]) => !['empty', 'filled'].includes(k))]
export function ruleMatches(r: ColRule, val: unknown): boolean {
  const blank = val === null || val === undefined || val === '' || (typeof val === 'number' && Number.isNaN(val))
  if (r.op === 'empty') return blank
  if (r.op === 'filled') return !blank
  if (blank) return r.op === 'isnot' || r.op === 'notcontains' || r.op === 'ne'
  const t = String(val).trim().toLowerCase(), want = r.v.trim().toLowerCase(), a = Number(val), b = Number(r.v)
  const nums = Number.isFinite(a) && Number.isFinite(b) && r.v.trim() !== ''
  switch (r.op) {
    case 'lt': return nums && a < b
    case 'lte': return nums && a <= b
    case 'gte': return nums && a >= b
    case 'gt': return nums && a > b
    case 'eq': case 'is': return nums ? a === b : t === want
    case 'ne': case 'isnot': return nums ? a !== b : t !== want
    case 'contains': return t.includes(want)
    case 'notcontains': return !t.includes(want)
    default: return false
  }
}
// Left out when the rules (all of them, or any of them) match, or, in Only these mode, when they do NOT match.
export function rulesExclude(ex: FixExclusion | undefined, get: (col: string) => unknown): boolean {
  const rs = ex?.rules?.filter(r => r.col && r.op)
  if (!ex || !rs?.length) return false
  const hit = ex.rulesJoin === 'any' ? rs.some(r => ruleMatches(r, get(r.col))) : rs.every(r => ruleMatches(r, get(r.col)))
  return ex.rulesMode === 'only' ? !hit : hit
}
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
