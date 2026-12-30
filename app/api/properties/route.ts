import { requireAuth, getActorName, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { logActivity } from '@/lib/logger'
import { ensurePropertyChecks } from '@/lib/propertyChecks'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { DEFAULT_LEAVE_OUT, isLeftOut } from '@/lib/propertyLeaveOut'
import { BASE_KIND, SPACE } from '@/lib/propertyKinds'
import { ensurePropertyTaskCols } from '@/lib/propertyTasks'
import { ensureArchiveCols } from '@/lib/propertyMove'
import { applyLeaveOut } from '@/lib/propertyApply'

// Properties are their own table now (see migration in
// .claude/PROPERTIES_TABLE_MIGRATION.md) -- a property acquired externally
// (real cash out) links to the expense that paid for it; a property drawn
// from existing GMC stock links to the sale that consumed the stock and
// never touches expenses at all, since no new cash was spent. That split is
// what stops a GMC stock draw from being double-counted as both a sale and
// a fresh expense.
let stockUseReady = false
// A property can also be one the shop already owned before the app ('owned_before': no expense, no money entry), and its date may be only approximate (date_precision).
let ownedReady = false
async function ensureOwned() {
  if (ownedReady) return
  await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS date_precision text NOT NULL DEFAULT 'exact'`.catch(() => {})
  await sql`ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_acquired_via_check`.catch(() => {})
  await sql`ALTER TABLE properties DROP CONSTRAINT IF EXISTS properties_check`.catch(() => {})
  await sql`ALTER TABLE properties ADD CONSTRAINT properties_acquired_via_check CHECK (acquired_via = ANY (ARRAY['external_expense','gmc_stock','owned_before']))`.catch(() => {})
  await sql`ALTER TABLE properties ADD CONSTRAINT properties_check CHECK ((acquired_via = 'external_expense' AND expense_id IS NOT NULL) OR (acquired_via IN ('gmc_stock','owned_before') AND expense_id IS NULL))`.catch(() => {})
  ownedReady = true
}
export async function GET(req: Request) {
  const { error } = await requireAuth()
  if (error) return error

  const { searchParams } = new URL(req.url)
  // Back-compat: ExpensesTab's "related property" dropdown only wants
  // {id, name} for every property, not the full record.
  if (searchParams.get('minimal') === '1') {
    try {
      await ensureArchiveCols()
      // the account and date tell two properties with the same name apart (the related-expense picker)
      const rows = await sql`SELECT p.id, p.name, COALESCE(e.expense_account, p.account_name) AS account, p.acquired_date FROM properties p LEFT JOIN expenses e ON e.id = p.expense_id WHERE p.archived_at IS NULL ORDER BY COALESCE(e.expense_account, p.account_name) NULLS LAST, p.name ASC`
      return success(rows)
    } catch (e) {
      return handleError('GET /api/properties minimal', e)
    }
  }

  try {
    // stock_use: a property row that is really stock used up in the shop (envelopes, staple pins...). The Properties list hides these unless asked.
    if (!stockUseReady) { await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS stock_use boolean NOT NULL DEFAULT false`; await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS keep_in_list boolean NOT NULL DEFAULT false`; await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS avail_checked_at timestamptz`; await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS working_checked_at timestamptz`; await sql`CREATE TABLE IF NOT EXISTS property_events (id serial PRIMARY KEY, property_id integer NOT NULL REFERENCES properties(id) ON DELETE CASCADE, at timestamptz NOT NULL DEFAULT now(), kind text NOT NULL, note text, by text)`; stockUseReady = true }
    await ensureOwned()
    await ensurePropertyChecks()
    await ensurePropertyTaskCols()
    await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS account_name TEXT`.catch(() => {})   // read by the list below, so it must exist before the first read
    await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS photo_url TEXT`.catch(() => {})
    await ensureArchiveCols()
    // One-time move (31 Dec 2026): the leave-out rules archive their properties, so the Properties list no longer hides them with a chip.
    if (!(await getSetting<boolean>('property_archive_v1', false))) { await applyLeaveOut(); await setSetting('property_archive_v1', true, 'system') }
    // Archived = not a property any more: they are on the Properties history page only (see /api/properties?archived=1).
    if (searchParams.get('archived') === '1') {
      const gone = await sql`SELECT p.id, p.name, p.property_type, p.archived_at, p.archive_reason, COALESCE(e.expense_account, p.account_name) AS expense_account, e.amount, e.expense_date
        FROM properties p LEFT JOIN expenses e ON e.id = p.expense_id WHERE p.archived_at IS NOT NULL ORDER BY p.archived_at DESC, p.id DESC`
      return success(gone)
    }
    const rows = await sql`
      SELECT p.id, p.item_id, p.name, p.acquired_date, p.date_precision, p.acquired_via, p.expense_id, p.amount, p.photo_url,
             COALESCE(p.vendor_name, e.vendor_name) AS vendor_name,
             p.property_status, p.property_type, p.availability, p.working, p.location,
             p.not_working_reason, p.not_available_reason, p.source, p.entered_by, p.stock_use, p.keep_in_list, COALESCE(gi.cf_group, gn.cf_group) AS item_group, p.check_kinds, kc.kind_checks, p.avail_checked_at, p.working_checked_at,
             COALESCE(e.expense_account, p.account_name) AS expense_account, e.description AS expense_description,
             lc.at AS last_check_at, lc.by AS last_check_by, lc.result AS last_check_result, lc.photo_url AS last_check_photo, lc.note AS last_check_note,
             COALESCE(ot.n, 0) AS open_tasks, ot.next_due, ot.next_task, COALESCE(ot.coming_back, false) AS coming_back
      FROM properties p
      LEFT JOIN expenses e ON e.id = p.expense_id
      LEFT JOIN items gi ON gi.id = p.item_id
      LEFT JOIN LATERAL (SELECT cf_group FROM items WHERE p.item_id IS NULL AND cf_group IS NOT NULL AND LOWER(TRIM(canonical_name)) = LOWER(TRIM(COALESCE(NULLIF(TRIM(e.description), ''), p.name))) LIMIT 1) gn ON true
      LEFT JOIN LATERAL (SELECT at, by, result, photo_url, note FROM property_events WHERE property_id = p.id AND kind = 'checked' ORDER BY at DESC, id DESC LIMIT 1) lc ON true
      LEFT JOIN (SELECT property_id, jsonb_object_agg(k, jsonb_build_object('at', at, 'by', by, 'result', result)) AS kind_checks
        FROM (SELECT DISTINCT ON (property_id, k) property_id, k, at, by, result
          FROM (SELECT id, property_id, at, by, result, COALESCE(check_kind, ${BASE_KIND}) AS k FROM property_events WHERE kind = 'checked') y   -- the kind is worked out once: a value sent twice is two different expressions to Postgres
          ORDER BY property_id, k, at DESC, id DESC) z GROUP BY property_id) kc ON kc.property_id = p.id
      LEFT JOIN (SELECT property_id, COUNT(*)::int AS n, bool_or(after_done = 'back') AS coming_back,
          MIN(substr(due_date::text, 1, 10) || ' ' || COALESCE(due_time, '')) AS next_due, (array_agg(title ORDER BY due_date NULLS LAST, due_time NULLS LAST, id))[1] AS next_task
        FROM custom_tasks WHERE property_id IS NOT NULL AND NOT COALESCE(done, false) GROUP BY property_id) ot ON ot.property_id = p.id
      WHERE p.archived_at IS NULL
      ORDER BY p.acquired_date DESC NULLS LAST, p.id DESC
    `
    // left_out: by the owner's groups and names, or on its own (see lib/propertyLeaveOut.ts).
    const lo = await getSetting('property_leave_out', DEFAULT_LEAVE_OUT)
    const out = rows.map(r => ({ ...r, left_out: isLeftOut(r as never, lo) })) as (Record<string, unknown> & { left_out: boolean; expense_id: number | null })[]
    // Only the expenses of the left-out ones: they are ordinary expenses again on the Expenses page.
    if (searchParams.get('left_out_expenses') === '1') return success(out.filter(r => r.left_out && r.expense_id != null).map(r => r.expense_id))
    return success(out)
  } catch (e) {
    return handleError('GET /api/properties', e)
  }
}

// Creates a property directly from a GMC stock draw -- no expenses row,
// since the cash was already spent when the item was originally purchased
// as sellable stock. Called from the Live Sale "Mark as property" prompt
// right after a GMC tap succeeds (see item/page.tsx's gmcPropertyPrompt).
export async function POST(req: Request) {
  const { session, error } = await requireAuth()
  if (error) return error

  const body = await req.json()
  if (body.mode === 'new') return createProperty(body, session)
  const { itemId, sourceLiveSaleTapId, name, amount } = body
  if (!itemId || !sourceLiveSaleTapId) return badRequest('itemId and sourceLiveSaleTapId are required')

  try {
    const [existing] = await sql`SELECT id FROM properties WHERE source_live_sale_tap_id = ${sourceLiveSaleTapId}`
    if (existing) return success(existing)

    const [tap] = await sql`SELECT tapped_at FROM live_sale_taps WHERE id = ${sourceLiveSaleTapId}`
    if (!tap) return badRequest('Live sale tap not found')

    const [row] = await sql`
      INSERT INTO properties (item_id, name, acquired_date, acquired_via, source_live_sale_tap_id, amount, property_status, source, entered_by)
      VALUES (${itemId}, ${name}, ${tap.tapped_at}::date, 'gmc_stock', ${sourceLiveSaleTapId}, ${amount ?? null}, 'at_shop', 'app', ${session.user?.name ?? null})
      RETURNING id, item_id, name, acquired_date, amount
    `
    await logActivity(getActorName(session), 'marked GMC tap as property', `${name} (from stock, ₵${amount ?? '—'})`, 600)
    return success(row)
  } catch (e) {
    return handleError('POST /api/properties', e)
  }
}

// A property entered on the Properties page (the only place a property is entered). Bought: it also records the money going out as an expense. Owned before the app: no expense, so no account balance moves.
// The date can be exact, a month, a year, or unknown (only for a property owned before the app).
async function createProperty(b: { name?: string; property_type?: string | null; acquired_date?: string; date_precision?: string; amount?: number | string | null; vendor_name?: string | null; owned_before?: boolean; account_name?: string | null; property_status?: string | null }, session: { user?: { name?: string | null; username?: string | null } | null }) {
  const name = String(b.name ?? '').trim()
  if (!name) return badRequest('What is it? Give the property a name.')
  // A space (Front counter, Shop floor) was never bought: no date, no cost, no expense.
  if (b.property_type === SPACE) b = { ...b, owned_before: true, date_precision: 'unknown', acquired_date: '', amount: null, vendor_name: null }
  const prec = ['exact', 'month', 'year', 'unknown'].includes(String(b.date_precision)) ? String(b.date_precision) : 'exact'
  const owned = !!b.owned_before
  let date: string | null = null
  const raw = String(b.acquired_date ?? '')
  if (prec === 'exact' && /^\d{4}-\d{2}-\d{2}$/.test(raw)) date = raw
  else if (prec === 'month' && /^\d{4}-\d{2}$/.test(raw.slice(0, 7))) date = raw.slice(0, 7) + '-01'
  else if (prec === 'year' && /^\d{4}/.test(raw)) date = raw.slice(0, 4) + '-01-01'
  if (prec !== 'unknown' && !date) return badRequest('Enter the date, or choose another way of giving it.')
  if (prec === 'unknown' && !owned) return badRequest('If you do not know the date, mark it "Owned before the app". A purchase needs a date so the money lands on the right day.')
  const amount = b.amount === '' || b.amount == null ? null : Number(b.amount)
  if (amount != null && (!isFinite(amount) || amount < 0)) return badRequest('The amount is not a number.')
  if (!owned && !(amount && amount > 0)) return badRequest('Enter what it cost, or mark it "Owned before the app" (no money entry).')
  const by = session.user?.name || session.user?.username || null
  try {
    await ensureOwned()
    await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS stock_use boolean NOT NULL DEFAULT false`.catch(() => {})
    let expenseId: number | null = null
    if (!owned) {
      const entry = await sql`SELECT COALESCE(MAX(entry_number::int), 0) + 1 AS next FROM expenses WHERE entry_number ~ '^[0-9]+$'`
      // The property goes under the account chosen for it (default: its own name, as before).
      const expAcct = String(b.account_name ?? '').trim().replace(/\s+/g, ' ').slice(0, 120) || name
      await sql`INSERT INTO accounts (name) VALUES (${expAcct}) ON CONFLICT (name) DO NOTHING`.catch(() => {})
      const [e] = await sql`INSERT INTO expenses (zoho_expense_id, expense_date, expense_account, description, vendor_name, amount, total, is_property, source, entry_number, entered_by)
        VALUES (${`APP-${Date.now()}-${entry[0].next}`}, ${date}, ${expAcct}, ${null}, ${b.vendor_name ?? null}, ${amount}, ${amount}, true, 'app', ${String(entry[0].next)}, ${by}) RETURNING id`
      expenseId = e.id
      const [existing] = await sql`SELECT 1 FROM cash_at_bank WHERE entry_date = ${date}`.catch(() => [null])
      if (!existing) await sql`INSERT INTO cash_at_bank (entry_date) VALUES (${date})`.catch(() => {})
    }
    // A property with no expense keeps its account name itself (it has no expense to carry it). Status: at the shop, or not at the shop.
    const status = ['at_shop', 'not_at_shop', 'spoilt'].includes(String(b.property_status)) ? String(b.property_status) : 'at_shop'
    const acct = String(b.account_name ?? '').trim().replace(/\s+/g, ' ').slice(0, 120) || null
    await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS account_name TEXT`.catch(() => {})
    const [row] = await sql`INSERT INTO properties (name, acquired_date, date_precision, acquired_via, expense_id, amount, vendor_name, property_type, property_status, source, entered_by, account_name)
      VALUES (${name}, ${date}, ${prec}, ${owned ? 'owned_before' : 'external_expense'}, ${expenseId}, ${amount}, ${b.vendor_name ?? null}, ${b.property_type || null}, ${status}, 'app', ${by}, ${expenseId == null ? acct : null}) RETURNING id, name, acquired_date, date_precision`
    // No date bought yet: Grony fills it in, as a task on this property.
    if (prec === 'unknown') await sql`INSERT INTO custom_tasks (title, notes, assigned_to, task_type, created_by, submenu, property_id) VALUES (${`Fill in the date bought: ${name}`}, ${'Added without a date. Open the property and set when it was bought (or the month or year).'}, 'grony', 'Property task', ${by ?? 'app'}, 'Properties', ${row.id})`.catch(() => {})
    await logActivity(by ?? 'Unknown', 'added property', `${name}${owned ? ' (owned before the app)' : ` · ₵${amount}`}`, 600)
    return success(row)
  } catch (e) {
    return handleError('POST /api/properties new', e)
  }
}
