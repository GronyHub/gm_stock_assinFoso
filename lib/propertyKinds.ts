// What is checked on a property (29 Dec 2026): the old Shop checks categories (Cleanliness, Security...) are now kinds of check that a property has.
// A shop setting holds the list of kinds and the kinds each type of property gets; one property can have its own choice instead (properties.check_kinds).
export type PropertyChecks = { kinds: string[]; byType: Record<string, string[]> }
export const SPACE = 'Space'          // a part of the shop, not a thing: Front counter, Shop floor, Display window
export const BASE_KIND = 'Equipment'  // "does it work": every check made before kinds existed counts as this one, and only this one changes Working
export const DEFAULT_PROPERTY_CHECKS: PropertyChecks = { kinds: [BASE_KIND, 'Cleanliness', 'Security', 'Arrangement', 'Customer display'], byType: { [SPACE]: ['Cleanliness', 'Arrangement'] } }
export function kindsFor(s: PropertyChecks, type: string | null | undefined, own: string[] | null | undefined): string[] {
  const list = own ?? s.byType[type ?? ''] ?? (type === SPACE ? DEFAULT_PROPERTY_CHECKS.byType[SPACE] : [BASE_KIND])
  return s.kinds.filter(k => list.includes(k))
}
// A name typed by the owner, made safe; and the whole setting, checked.
const word = (v: unknown) => String(v ?? '').trim().slice(0, 40)
export function cleanPropertyChecks(b: unknown): PropertyChecks | null {
  const x = b as Partial<PropertyChecks> | null
  if (!x || !Array.isArray(x.kinds) || typeof x.byType !== 'object' || !x.byType) return null
  const kinds = Array.from(new Set([BASE_KIND, ...x.kinds.map(word).filter(Boolean)])).slice(0, 30)
  return { kinds, byType: Object.fromEntries(Object.entries(x.byType).slice(0, 100).map(([t, l]) => [word(t), Array.isArray(l) ? kinds.filter(k => l.includes(k)) : []])) }
}
