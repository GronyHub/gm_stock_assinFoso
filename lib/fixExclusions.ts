// Rows a fix task leaves out (setting fix_exclusions, keyed "<list>|<chip>"): by type, pack kind, group, a stock rule, or picked items. Chosen in the task's settings.
export type FixExclusion = { types?: string[]; gmc?: string[]; groups?: string[]; items?: number[]; stock?: { op: 'lt' | 'lte' | 'eq' | 'gte' | 'gt'; n: number } | null }
export type ExcludeRow = { id: number; type: string; gmc: string; group: string; soh: number }
export function isExcluded(ex: FixExclusion | undefined, r: ExcludeRow): boolean {
  if (!ex) return false
  if (ex.items?.includes(r.id)) return true
  if (ex.types?.length && ex.types.includes(r.type)) return true
  if (ex.gmc?.length && r.gmc && ex.gmc.includes(r.gmc)) return true
  if (ex.groups?.length && ex.groups.includes(r.group || '(no group)')) return true
  const s = ex.stock
  if (s && Number.isFinite(s.n)) { const v = r.soh, n = s.n; if ((s.op === 'lt' && v < n) || (s.op === 'lte' && v <= n) || (s.op === 'eq' && v === n) || (s.op === 'gte' && v >= n) || (s.op === 'gt' && v > n)) return true }
  return false
}
export const STOCK_OPS: { key: 'lt' | 'lte' | 'eq' | 'gte' | 'gt'; label: string }[] = [{ key: 'lt', label: 'below' }, { key: 'lte', label: 'at or below' }, { key: 'eq', label: 'exactly' }, { key: 'gte', label: 'at or above' }, { key: 'gt', label: 'above' }]
