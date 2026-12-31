import { NextRequest } from 'next/server'
import { requireAuth, getActorName, badRequest, notFound, success, handleError } from '@/lib/api'
import sql from '@/lib/db'

// POST { parts: [{ description, amount, account }] }: split an expense into parts, each in its own account.
// The first part is the expense itself (and, if it is a property, the property); each other part is a new ordinary expense on the same day, with the same vendor.
// The parts must add up to the expense's total.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth()
  if (error) return error
  const { id } = await params
  const b = await req.json().catch(() => ({})) as { parts?: { description?: string; amount?: number | string; account?: string }[] }
  const parts = (Array.isArray(b.parts) ? b.parts : []).map(p => ({
    description: String(p.description ?? '').trim().slice(0, 200),
    amount: Math.round(Number(p.amount) * 100) / 100,
    account: String(p.account ?? '').trim().replace(/\s+/g, ' ').slice(0, 120),
  }))
  if (parts.length < 2) return badRequest('Split it into at least two parts.')
  if (parts.some(p => !isFinite(p.amount) || p.amount <= 0 || !p.account)) return badRequest('Every part needs an amount and an account.')
  try {
    const [row] = await sql`SELECT id, amount, is_property, expense_date, vendor_name FROM expenses WHERE id = ${Number(id)}`
    if (!row) return notFound()
    const total = Math.round(Number(row.amount) * 100) / 100
    const sum = Math.round(parts.reduce((s, p) => s + p.amount, 0) * 100) / 100
    if (sum !== total) return badRequest(`The parts add up to ${sum.toFixed(2)}, but the expense is ${total.toFixed(2)}. They must be equal.`)
    const by = getActorName(session)
    const [first, ...rest] = parts
    await sql`INSERT INTO accounts (name) VALUES (${first.account}) ON CONFLICT (name) DO NOTHING`.catch(() => {})
    await sql`UPDATE expenses SET description = ${first.description || null}, expense_account = ${first.account}, amount = ${first.amount}, total = ${first.amount} WHERE id = ${Number(id)}`
    if (row.is_property) await sql`UPDATE properties SET amount = ${first.amount}, updated_at = NOW() WHERE expense_id = ${Number(id)}`
    for (const p of rest) {
      const entry = await sql`SELECT COALESCE(MAX(entry_number::int), 0) + 1 AS next FROM expenses WHERE entry_number ~ '^[0-9]+$'`
      await sql`INSERT INTO accounts (name) VALUES (${p.account}) ON CONFLICT (name) DO NOTHING`.catch(() => {})
      await sql`INSERT INTO expenses (zoho_expense_id, expense_date, expense_account, description, vendor_name, amount, total, is_property, source, entry_number, entered_by)
        VALUES (${`APP-SPLIT-${Date.now()}-${entry[0].next}`}, ${row.expense_date}, ${p.account}, ${p.description || null}, ${row.vendor_name}, ${p.amount}, ${p.amount}, false, 'app', ${String(entry[0].next)}, ${by})`
    }
    return success({ ok: true, parts: parts.length })
  } catch (e) {
    return handleError('POST /api/expenses/[id]/split', e)
  }
}
