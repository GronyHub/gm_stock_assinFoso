import sql from '@/lib/db'

// One rule for property and Non Prop. Exp. (owner, 31 Dec 2026 onwards): an expense is either a property or an ordinary expense.
// A property that is not one any more is kept as history: its record is archived (archived_at set), so it leaves the Properties
// list and shows only on the Properties history page. Moving it back restores the same record, with its history.

export async function ensureArchiveCols() {
  await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ`.catch(() => {})
  await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS archive_reason TEXT`.catch(() => {})
}

// Not a property any more. reason 'rule' = a leave-out rule did it (it may be undone by the rule); 'manual' = the owner did it.
export async function archiveProperty(propertyId: number, by: string, reason: 'rule' | 'manual', note: string): Promise<boolean> {
  const [p] = await sql`UPDATE properties SET archived_at = NOW(), archive_reason = ${reason} WHERE id = ${propertyId} AND archived_at IS NULL RETURNING id, expense_id`
  if (!p) return false
  if (p.expense_id != null) await sql`UPDATE expenses SET is_property = false WHERE id = ${p.expense_id}`
  await sql`INSERT INTO property_events (property_id, kind, note, by) VALUES (${propertyId}, 'moved', ${note}, ${by})`
  return true
}

// Back to Properties: the same record comes out of history. Its expense becomes a property under `account` (its property account).
export async function restoreProperty(propertyId: number, by: string, account: string | null, note: string): Promise<boolean> {
  const [p] = await sql`UPDATE properties SET archived_at = NULL, archive_reason = NULL WHERE id = ${propertyId} AND archived_at IS NOT NULL RETURNING id, expense_id`
  if (!p) return false
  if (p.expense_id != null) {
    if (account) await sql`UPDATE expenses SET is_property = true, expense_account = ${account} WHERE id = ${p.expense_id}`
    else await sql`UPDATE expenses SET is_property = true WHERE id = ${p.expense_id}`
  } else if (account) {
    await sql`UPDATE properties SET account_name = ${account} WHERE id = ${propertyId}`
  }
  await sql`INSERT INTO property_events (property_id, kind, note, by) VALUES (${propertyId}, 'moved', ${note}, ${by})`
  return true
}

// A related expense is filed under its property's own account, so that property becomes an account on its own (owner, 31 Dec 2026).
// The account is named after the property. Returns that name, or null when the property is not there.
export async function ownAccountFor(propertyId: number): Promise<string | null> {
  const [p] = await sql`SELECT p.name, p.expense_id, e.description FROM properties p LEFT JOIN expenses e ON e.id = p.expense_id WHERE p.id = ${propertyId}`
  if (!p) return null
  const label = String(p.description ?? '').trim() || String(p.name ?? '').trim()
  if (!label) return null
  if (p.expense_id != null) await sql`UPDATE expenses SET expense_account = ${label} WHERE id = ${p.expense_id}`
  else await sql`UPDATE properties SET account_name = ${label} WHERE id = ${propertyId}`
  await sql`INSERT INTO accounts (name) VALUES (${label}) ON CONFLICT (name) DO NOTHING`
  return label
}
