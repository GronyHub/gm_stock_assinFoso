import sql from '@/lib/db'
import { once } from '@/lib/once'

// A check of a property (21 Dec 2026): anyone who looks at a piece of equipment says OK or Faulty, with a note and a photo. It is a row of the property's history
// (property_events, kind 'checked', result 'ok' | 'faulty', photo_url), and the Properties list shows the last one. This takes over from the old Shop checks forms for equipment, repairs and security.
export const ensurePropertyChecks = once(async () => {
  await sql`ALTER TABLE property_events ADD COLUMN IF NOT EXISTS photo_url TEXT`.catch(() => {})
  await sql`ALTER TABLE property_events ADD COLUMN IF NOT EXISTS result TEXT`.catch(() => {})
  // 29 Dec 2026: which kind of check it was (lib/propertyKinds.ts; none = Equipment), and a property's own choice of kinds (none = its type's).
  await sql`ALTER TABLE property_events ADD COLUMN IF NOT EXISTS check_kind TEXT`.catch(() => {})
  await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS check_kinds TEXT[]`.catch(() => {})
})
