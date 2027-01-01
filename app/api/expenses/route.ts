import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isConfidentialExpense } from '@/lib/roles'
import { hasFeature, getUserPermissionsMap } from '@/lib/permissions'
import { logActivity } from '@/lib/logger'
import { ensureDbInitialized } from '@/lib/api/dbInitCache'
import { NextRequest } from 'next/server'
import { once } from '@/lib/once'
import { ownAccountFor } from '@/lib/propertyMove'

const ensureSchema = once(async () => {
  await sql`ALTER TABLE expenses ADD COLUMN IF NOT EXISTS expense_group TEXT`.catch(() => {})
  await sql`ALTER TABLE expenses ADD COLUMN IF NOT EXISTS is_related_expense BOOLEAN DEFAULT false`.catch(() => {})
  await sql`ALTER TABLE expenses ADD COLUMN IF NOT EXISTS related_to_property_id INTEGER`.catch(() => {})
  await sql`ALTER TABLE expenses ADD COLUMN IF NOT EXISTS related_expense_reasons TEXT`.catch(() => {})
  await sql`ALTER TABLE expenses ADD COLUMN IF NOT EXISTS related_group TEXT`.catch(() => {})
})


function redact(rows: any[], canSeeAmounts: boolean) {
  if (canSeeAmounts) return rows
  return rows.map(r => isConfidentialExpense(r.expense_account) ? { ...r, amount: null, amount_hidden: true } : r)
}

export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return success([])

  try {
    const canSeeAmounts = hasFeature(session!.user as any, 'confidential_expenses', await getUserPermissionsMap())

    const url = new URL(req.url)
    // Every caller (ExpensesTab, PropertiesPage, expenses/page.tsx) fetches
    // this with no limit/offset -- they want the full expense history, so a
    // low default silently hid everything older than the cap. Only an
    // explicit ?limit caps the result now.
    const limit = Math.min(Number(url.searchParams.get('limit')) || 50000, 50000)
    const offset = Math.max(Number(url.searchParams.get('offset')) || 0, 0)

    await ensureDbInitialized()

    try {
      await ensureSchema()
      const rows = await sql`
        SELECT
          e.id, e.expense_date::date AS expense_date, e.expense_account,
          e.description, e.cf_justify, e.vendor_name, e.amount, e.cf_expense_type,
          e.is_property, COALESCE(p.property_status, 'at_shop') AS property_status,
          p.property_type, p.availability, p.working, p.location, p.not_working_reason, p.not_available_reason,
          e.expense_group, e.entered_by, e.source, e.source_sheet,
          e.is_related_expense, e.related_to_property_id, e.related_expense_reasons, e.related_group
        FROM expenses e
        LEFT JOIN properties p ON p.expense_id = e.id
        ORDER BY e.expense_date DESC, e.id DESC
        LIMIT ${limit}
        OFFSET ${offset}
      `
      if (rows.length === limit) {
        console.warn(`expenses: hit the ${limit}-row cap -- results may be truncated, raise the cap`)
      }
      return success(redact(rows, canSeeAmounts))
    } catch (e) {
      console.error('First query failed, retrying without entered_by:', e)
      await ensureSchema()
      const rows = await sql`
        SELECT
          e.id, e.expense_date::date AS expense_date, e.expense_account,
          e.description, e.cf_justify, e.vendor_name, e.amount, e.cf_expense_type,
          e.is_property, COALESCE(p.property_status, 'at_shop') AS property_status,
          p.property_type, p.availability, p.working, p.location, p.not_working_reason, p.not_available_reason,
          e.expense_group, NULL AS entered_by, e.source, e.source_sheet,
          e.is_related_expense, e.related_to_property_id, e.related_expense_reasons, e.related_group
        FROM expenses e
        LEFT JOIN properties p ON p.expense_id = e.id
        ORDER BY e.expense_date DESC, e.id DESC
        LIMIT ${limit}
        OFFSET ${offset}
      `
      return success(redact(rows, canSeeAmounts))
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    console.error('Expenses GET failed:', message)
    return handleError('expenses GET', e)
  }
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error

  const { expense_date, expense_account, description, cf_justify, vendor_name, amount, cf_expense_type, is_property, expense_group, is_related_expense, related_to_property_id, related_expense_reasons, related_group } = await req.json()
  if (!expense_date || !expense_account || !amount) {
    return badRequest('Missing required fields')
  }
  if (isConfidentialExpense(expense_account) && !hasFeature(session!.user as any, 'confidential_expenses', await getUserPermissionsMap())) {
    return badRequest('You do not have access to record a Salaries expense')
  }

  const entry = await sql`
    SELECT COALESCE(MAX(entry_number::int), 0) + 1 AS next FROM expenses WHERE entry_number ~ '^[0-9]+$'
  `
  const entryNumber = String(entry[0].next)
  const zohoExpenseId = `APP-${Date.now()}-${entryNumber}`
  const isProp = is_property ?? false
  const relGroupVal = is_related_expense && related_to_property_id ? (String(related_group ?? '').trim().replace(/\s+/g, ' ').slice(0, 120) || null) : null
  if (is_related_expense && related_to_property_id && !relGroupVal) return badRequest('Choose or type the group this related expense belongs to (for example Dampers).')

  const enteredBy = session!.user?.name || (session!.user as any)?.username || null

  try {
    let row
    try {
      [row] = await sql`
        INSERT INTO expenses (zoho_expense_id, expense_date, expense_account, description, cf_justify, vendor_name, amount, total,
                              cf_expense_type, is_property, expense_group, source, entry_number, entered_by,
                              is_related_expense, related_to_property_id, related_expense_reasons, related_group)
        VALUES (${zohoExpenseId}, ${expense_date}, ${expense_account}, ${description ?? null}, ${cf_justify ?? null}, ${vendor_name ?? null},
                ${amount}, ${amount}, ${cf_expense_type ?? null}, ${isProp}, ${expense_group ?? null}, 'app', ${entryNumber}, ${enteredBy},
                ${is_related_expense ?? false}, ${related_to_property_id ?? null}, ${related_expense_reasons ?? null}, ${relGroupVal})
        RETURNING id, expense_date::date AS expense_date, expense_account, description, cf_justify,
                  vendor_name, amount, cf_expense_type, is_property, expense_group, entered_by,
                  is_related_expense, related_to_property_id, related_expense_reasons, related_group
      `
    } catch (e) {
      console.error('expenses insert with entered_by failed, retrying without it:', e)
      ;[row] = await sql`
        INSERT INTO expenses (zoho_expense_id, expense_date, expense_account, description, cf_justify, vendor_name, amount, total,
                              cf_expense_type, is_property, expense_group, source, entry_number,
                              is_related_expense, related_to_property_id, related_expense_reasons, related_group)
        VALUES (${zohoExpenseId}, ${expense_date}, ${expense_account}, ${description ?? null}, ${cf_justify ?? null}, ${vendor_name ?? null},
                ${amount}, ${amount}, ${cf_expense_type ?? null}, ${isProp}, ${expense_group ?? null}, 'app', ${entryNumber},
                ${is_related_expense ?? false}, ${related_to_property_id ?? null}, ${related_expense_reasons ?? null}, ${relGroupVal})
        RETURNING id, expense_date::date AS expense_date, expense_account, description, cf_justify,
                  vendor_name, amount, cf_expense_type, is_property, expense_group,
                  is_related_expense, related_to_property_id, related_expense_reasons, related_group
      `
    }

    if (isProp) {
      await sql`
        INSERT INTO properties (name, acquired_date, acquired_via, expense_id, amount, property_status, source, entered_by)
        VALUES (${expense_account}, ${expense_date}, 'external_expense', ${row.id}, ${amount}, 'at_shop', 'app', ${enteredBy})
        ON CONFLICT (expense_id) DO NOTHING
      `
    }

    try {
      const [existing] = await sql`SELECT 1 FROM cash_at_bank WHERE entry_date = ${expense_date}`
      if (!existing) await sql`INSERT INTO cash_at_bank (entry_date) VALUES (${expense_date})`
    } catch (e) {
      console.error('cash_at_bank ensure-row error (non-fatal):', e)
    }

    const confidential = isConfidentialExpense(expense_account)
    // 10 minutes flat -- a "typing" action (filling in the expense form by
    // hand), same treatment every other manual-entry form gets now (bills,
    // purchase orders, vendors, customers).
    await logActivity(enteredBy ?? 'Unknown', 'added expense',
      confidential ? `${expense_account} on ${expense_date}` : `${expense_account} · ₵${Number(amount).toFixed(2)} on ${expense_date}`, 600)
    // Related to a property: the property becomes its own account, and this expense is filed under it.
    if (row?.is_related_expense && row?.related_to_property_id) {
      const label = await ownAccountFor(Number(row.related_to_property_id))
      if (label) { await sql`UPDATE expenses SET expense_account = ${label} WHERE id = ${row.id}`; row.expense_account = label }
    }
    return success({ ...row, property_status: isProp ? 'at_shop' : null })
  } catch (e) {
    return handleError('expenses POST', e)
  }
}
