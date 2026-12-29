// What is not a property (30 Dec 2026): the owner and Joe pick the item groups and the names that stay out of the Properties list (setting property_leave_out).
// Paper, ink, toner, stationery and services are used up, so they start left out; computer accessories, chargers, cables and the like stay in.
// Nothing is deleted: the "Left out" button shows them, and one property can be kept in the list whatever its group says (keep_in_list) or left out alone (stock_use).
export type PropertyLeaveOut = { groups: string[]; names: string[]; accounts: string[] }
export const DEFAULT_LEAVE_OUT: PropertyLeaveOut = {
  groups: ['Drums', 'HP Blades & Drums', 'Inks', 'Internet Services', 'Large Format', 'Photo Papers', 'Photo, Video, Hiring & Arts Services', 'Plain Papers', 'Printer Services', 'Printing Materials for work', 'Printing Press Services', 'Software Development', 'Stationery', 'Toner Blades', 'Toner Cartridges', 'Toner Refills'],
  names: [],
  accounts: [],
}
type P = { name: string; expense_description?: string | null; item_group?: string | null; stock_use?: boolean | null; keep_in_list?: boolean | null; expense_account?: string | null }
export const propLabel = (p: Pick<P, 'name' | 'expense_description'>) => p.expense_description?.trim() || p.name
export const nameKey = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
export const byGroupOrName = (p: P, s: PropertyLeaveOut) => (!!p.item_group && s.groups.includes(p.item_group)) || s.names.includes(nameKey(propLabel(p))) || (!!p.expense_account && (s.accounts ?? []).includes(nameKey(p.expense_account)))
export const isLeftOut = (p: P, s: PropertyLeaveOut) => !p.keep_in_list && (!!p.stock_use || byGroupOrName(p, s))
export function cleanLeaveOut(b: unknown): PropertyLeaveOut | null {
  const x = b as Partial<PropertyLeaveOut> | null
  if (!x || !Array.isArray(x.groups) || !Array.isArray(x.names)) return null
  const u = (l: unknown[], f: (s: string) => string) => Array.from(new Set(l.map(v => f(String(v).slice(0, 200))).filter(Boolean))).slice(0, 500)
  return { groups: u(x.groups, s => s.trim()), names: u(x.names, nameKey), accounts: Array.isArray(x.accounts) ? u(x.accounts, nameKey) : [] }
}
