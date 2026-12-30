import { NextRequest } from 'next/server'
import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isOwnerLevel } from '@/lib/roles'
import { ensureArchiveCols } from '@/lib/propertyMove'

// The expense accounts the properties were paid from (30 Dec 2026). An account is the text on each expense; the accounts table is the short pick-list
// for new expenses. Merge changes the expenses of one account to another; delete only removes an account nothing uses.
const clean = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)

export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try {
    // properties: bought with an expense of this account, or kept under it with no expense.
    // expenses: the expenses that bought a property. ordinary: the expenses on Non Prop. Exp. (not a property). total: all of them.
    await ensureArchiveCols()
    const byExp = await sql`
      SELECT e.expense_account AS name, COUNT(DISTINCT p.id)::int AS properties,
             COUNT(DISTINCT e.id) FILTER (WHERE p.id IS NOT NULL)::int AS expenses,
             COUNT(DISTINCT e.id) FILTER (WHERE NOT COALESCE(e.is_property, false))::int AS ordinary,
             COUNT(DISTINCT e.id)::int AS total
      FROM expenses e LEFT JOIN properties p ON p.expense_id = e.id AND p.archived_at IS NULL
      WHERE e.expense_account IS NOT NULL AND TRIM(e.expense_account) <> ''
      GROUP BY e.expense_account`
    const byProp = await sql`SELECT p.account_name AS name, COUNT(*)::int AS properties FROM properties p WHERE p.expense_id IS NULL AND p.archived_at IS NULL AND p.account_name IS NOT NULL GROUP BY p.account_name`
    const merged = new Map<string, { name: string; properties: number; expenses: number; ordinary: number; total: number }>()
    for (const r of byExp) merged.set(String(r.name), { name: String(r.name), properties: Number(r.properties), expenses: Number(r.expenses), ordinary: Number(r.ordinary), total: Number(r.total) })
    for (const r of byProp) { const m = merged.get(String(r.name)) ?? { name: String(r.name), properties: 0, expenses: 0, ordinary: 0, total: 0 }; m.properties += Number(r.properties); merged.set(m.name, m) }
    const rows = Array.from(merged.values()).sort((a, b) => a.name.localeCompare(b.name))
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
