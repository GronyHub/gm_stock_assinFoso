import { NextRequest } from 'next/server'
import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isOwnerLevel } from '@/lib/roles'

// The expense accounts the properties were paid from (30 Dec 2026). An account is the text on each expense; the accounts table is the short pick-list
// for new expenses. Merge changes the expenses of one account to another; delete only removes an account nothing uses.
const clean = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)

export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try {
    const rows = await sql`
      SELECT e.expense_account AS name, COUNT(DISTINCT p.id)::int AS properties, COUNT(DISTINCT e.id)::int AS expenses
      FROM expenses e JOIN properties p ON p.expense_id = e.id
      WHERE e.expense_account IS NOT NULL AND TRIM(e.expense_account) <> ''
      GROUP BY e.expense_account
      UNION ALL
      SELECT p.account_name AS name, COUNT(*)::int AS properties, 0 AS expenses FROM properties p WHERE p.expense_id IS NULL AND p.account_name IS NOT NULL GROUP BY p.account_name
      ORDER BY 1`
    const listed = (await sql`SELECT name FROM accounts ORDER BY LOWER(name)`).map(r => String(r.name))
    return success({ accounts: rows, listed })
  } catch (e) { return handleError('property-accounts GET', e) }
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner or Joe changes accounts.')
  try {
    const b = await req.json().catch(() => ({})) as { action?: string; name?: string; from?: string; to?: string }
    if (b.action === 'create') {
      const name = clean(b.name)
      if (name.length < 2) return badRequest('Write the account name.')
      await sql`INSERT INTO accounts (name) VALUES (${name}) ON CONFLICT (name) DO NOTHING`
      return success({ name })
    }
    if (b.action === 'merge') {
      const from = clean(b.from), to = clean(b.to)
      if (!from || !to) return badRequest('Choose the account to merge and the one to keep.')
      if (from.toLowerCase() === to.toLowerCase()) return badRequest('Those are the same account.')
      const moved = await sql`UPDATE expenses SET expense_account = ${to} WHERE expense_account = ${from} RETURNING id`
      await sql`UPDATE properties SET account_name = ${to} WHERE account_name = ${from}`.catch(() => {})
      await sql`DELETE FROM accounts WHERE name = ${from}`
      await sql`INSERT INTO accounts (name) VALUES (${to}) ON CONFLICT (name) DO NOTHING`
      return success({ moved: moved.length, into: to })
    }
    if (b.action === 'rename') {
      const from = clean(b.from), to = clean(b.to)
      if (!from || to.length < 2) return badRequest('Write the new name.')
      if (from === to) return badRequest('It already has that name.')
      const [same] = await sql`SELECT 1 FROM (SELECT DISTINCT expense_account AS n FROM expenses UNION SELECT name AS n FROM accounts) x WHERE LOWER(n) = LOWER(${to}) AND n <> ${from} LIMIT 1`
      if (same) return badRequest(`${to} already exists. Use Merge to put ${from} into it.`)
      const moved = await sql`UPDATE expenses SET expense_account = ${to} WHERE expense_account = ${from} RETURNING id`
      await sql`UPDATE properties SET account_name = ${to} WHERE account_name = ${from}`.catch(() => {})
      await sql`UPDATE accounts SET name = ${to}, updated_at = now() WHERE name = ${from}`.catch(() => {})
      await sql`INSERT INTO accounts (name) VALUES (${to}) ON CONFLICT (name) DO NOTHING`
      return success({ renamed: moved.length, to })
    }
    if (b.action === 'delete') {
      const name = clean(b.name)
      const [u] = await sql`SELECT (SELECT COUNT(*) FROM expenses WHERE expense_account = ${name}) + (SELECT COUNT(*) FROM properties WHERE account_name = ${name}) AS n`
      if (Number(u?.n ?? 0) > 0) return badRequest(`${name} is used by ${u.n} expense${u.n === 1 ? '' : 's'}. Merge it into another account instead.`)
      await sql`DELETE FROM accounts WHERE name = ${name}`
      return success({ deleted: name })
    }
    return badRequest('Unknown action.')
  } catch (e) { return handleError('property-accounts POST', e) }
}
