import sql from '@/lib/db'
import { PACK_PAIRING_CHAINS } from '@/lib/stockGuard'
import { once } from '@/lib/once'
import { getCountCriteria, queryCriteria } from '@/lib/countCriteria'

// 'excluded'/'dormant'/'daily'/'7'/'15'/'30'/a custom override -> the
// plain-text label shown next to price/cost/stock in item pickers, and next
// to the "Count every" field in the item edit form so a user can see the
// item's current effective cadence before deciding whether to override it.
// Shared by items/all (bulk) and items/[id] (single item) so both always
// agree on what an item's label actually is.
export function formatCountInterval(label: string | undefined): string | null {
  if (!label) return null
  if (label === 'excluded') return 'Not counted'
  if (label === 'dormant') return 'Dormant'
  if (label === 'daily') return 'Daily'
  return `Every ${label}d`
}

// items.count_excluded (set from an item's own edit form) is checked in
// itemRows/itemNamesOnly below, so it applies uniformly everywhere this
// file's exports are consumed -- the daily queue, the GMC/overdue queues
// (see the API routes' own item joins), the Opener penalty audit, and
// Today's summary all agree an excluded item was never supposed to be
// counted, rather than each surface needing its own copy of the check.

// Items counted every single day (hardcoded set chosen by the shop).
export const DAILY_ITEM_IDS = [367, 368, 369, 370, 371, 372, 373, 374, 375, 376]

// Cardboard and A4 Sheet dropped out of the daily singles count -- A4 Sheet
// is tracked through its pack instead (see PACK_PAIRING_CHAINS below), and
// Cardboard isn't tracked daily at all anymore. Filtered out by name rather
// than trimmed from DAILY_ITEM_IDS so the id list doesn't need editing.
const EXCLUDED_DAILY_SINGLE_NAMES = [/cardboard/i, /a4\s*sheet/i]

// Lazy self-migrating column add, same pattern as
// lib/billAttachments.ts's ensureBillAttachmentsColumn() -- called from
// itemRows/itemNamesOnly below (this file's only two raw item queries)
// and from the item edit PUT route, so the columns exist on first real
// request in an environment with DB access, instead of requiring
// scripts/add-count-cadence-fields.mjs to be run by hand first. Once the
// columns exist this is a fast no-op, so it's cheap to call on every
// request rather than tracking down every consumer route individually
// (the Opener audit and Today's summary both reach these functions
// indirectly).
async function ensureCountCadenceColumnsImpl() {
  await sql`ALTER TABLE items ADD COLUMN IF NOT EXISTS count_excluded BOOLEAN NOT NULL DEFAULT false`.catch(() => {})
  await sql`ALTER TABLE items ADD COLUMN IF NOT EXISTS count_cadence_days INTEGER`.catch(() => {})
  await sql`ALTER TABLE items ADD COLUMN IF NOT EXISTS count_excluded_reason TEXT`.catch(() => {})
}

async function ensureGmcColumnImpl() {
  await sql`ALTER TABLE items ADD COLUMN IF NOT EXISTS gmc_type TEXT NOT NULL DEFAULT ''`.catch(() => {})
}

export const ensureGmcColumn = once(ensureGmcColumnImpl)

// Max staff time (in seconds) to serve one unit of this item -- set from the
// item edit form's Time/unit field, applies to goods and services alike.
// The Log tab multiplies this by a tap's own quantity to estimate time
// spent per sale line (see item/page.tsx's liveUnitTimeByItemId).
async function ensureUnitTimeColumnImpl() {
  await sql`ALTER TABLE items ADD COLUMN IF NOT EXISTS unit_time_seconds INTEGER`.catch(() => {})
}

export const ensureUnitTimeColumn = once(ensureUnitTimeColumnImpl)

// Was run as a raw, un-memoized ALTER TABLE at the top of every
// /api/items/[id] GET/PUT and /api/items(/all) request -- a real round trip
// to Neon on every single item view/edit, forever, to re-confirm a migration
// that only ever needed to happen once per server process. Wrapping it in
// `once()` like every other ensureX* here fixes that.
async function ensureDerivedFromColumnImpl() {
  await sql`ALTER TABLE items ADD COLUMN IF NOT EXISTS derived_from_item_id INTEGER REFERENCES items(id)`.catch(() => {})
}

export const ensureDerivedFromColumn = once(ensureDerivedFromColumnImpl)

// Fixed reasons the item edit form offers for "Exclude from counts
// entirely" -- kept here (not just inline in the form) so the PUT route can
// validate against the same list a custom "Other" reason has to bypass.
export { COUNT_EXCLUDED_REASONS } from '@/lib/countReasons'

// Called from three separate entry points in this file, several of which run
// on the same request -- memoizing collapses those into one round trip too.
export const ensureCountCadenceColumns = once(ensureCountCadenceColumnsImpl)

// Dormant, same rule as /api/stock/overdue and /api/stock/gmc-weekly: last
// 2+ counts all zero with no bill since -- applies here too now, so a
// dormant item drops off the Daily list the same as everywhere else,
// regardless of it being one of the fixed DAILY_ITEM_IDS.
async function itemRows(itemIds: number[]) {
  if (itemIds.length === 0) return []
  await ensureCountCadenceColumns()
  const cc = queryCriteria(await getCountCriteria())
  return await sql`
    WITH ranked AS (
      SELECT item_id, count_date::date AS d, quantity_counted,
             ROW_NUMBER() OVER (PARTITION BY item_id ORDER BY count_date DESC, id DESC) AS rn
      FROM stock_counts
      WHERE item_id = ANY(${itemIds})
    ),
    recent AS (
      SELECT item_id,
             COUNT(*) FILTER (WHERE rn <= ${cc.dn}) AS n2,
             BOOL_AND(quantity_counted = 0) FILTER (WHERE rn <= ${cc.dn}) AS zeros2,
             MIN(d) FILTER (WHERE rn <= ${cc.dn}) AS since2,
             COUNT(*) FILTER (WHERE rn <= ${cc.sn}) AS n3,
             COUNT(DISTINCT quantity_counted) FILTER (WHERE rn <= ${cc.sn}) AS distinct3,
             MIN(d) FILTER (WHERE rn <= ${cc.sn}) AS since3
      FROM ranked WHERE rn <= ${cc.limit}
      GROUP BY item_id
    ),
    last_bill AS (
      SELECT bl.item_id, MAX(b.bill_date::date) AS d
      FROM bill_lines bl JOIN bills b ON b.id = bl.bill_id
      WHERE bl.item_id = ANY(${itemIds})
      GROUP BY bl.item_id
    ),
    lastc AS (
      SELECT item_id, MAX(count_date) AS last_count_date
      FROM stock_counts
      GROUP BY item_id
    )
    SELECT
      s.item_id,
      COALESCE(i.canonical_name, s.item_name) AS item_name,
      s.cf_group,
      s.calculated_soh,
      c.last_count_date,
      CASE
        WHEN c.last_count_date IS NULL THEN NULL
        ELSE (CURRENT_DATE - c.last_count_date::date - cad.days)
      END AS days_overdue
    FROM item_stock_summary s
    LEFT JOIN items i ON i.id = s.item_id
    LEFT JOIN lastc c ON c.item_id = s.item_id
    LEFT JOIN recent r ON r.item_id = s.item_id
    LEFT JOIN last_bill lb ON lb.item_id = s.item_id
    CROSS JOIN LATERAL (
      SELECT COALESCE(i.count_cadence_days, 1) AS days
    ) cad
    WHERE s.item_id = ANY(${itemIds})
      AND s.cf_group IS DISTINCT FROM 'Large Format'
      AND COALESCE(i.product_type, 'goods') <> 'service'
      AND COALESCE(i.count_excluded, false) = false
      AND NOT (COALESCE(r.n2, 0) >= ${cc.dn} AND COALESCE(r.zeros2, false) AND (lb.d IS NULL OR lb.d <= r.since2))
      AND (c.last_count_date IS NULL OR (CURRENT_DATE - c.last_count_date::date - cad.days) >= 0)
    ORDER BY COALESCE(i.canonical_name, s.item_name) ASC
  `
}

// The daily-count item IDs whose name matches a *blocking* pack chain (see
// PACK_PAIRING_CHAINS). Their pack needs a same-day count too, same as
// packPairingCheck already requires at save time -- this just surfaces it
// as its own line in the list up front instead of only reactively when the
// singles side is saved.
export async function blockingPackDailyIds(): Promise<number[]> {
  const rows = await sql`
    SELECT id, canonical_name FROM items WHERE id = ANY(${DAILY_ITEM_IDS})
  ` as { id: number; canonical_name: string }[]
  const blockingChains = PACK_PAIRING_CHAINS.filter(c => c.blocking)
  return rows
    .filter(r => blockingChains.some(c => c.match.test(r.canonical_name)))
    .map(r => r.id)
}

// Excludes dormant items too (see itemRows above) -- this feeds the Opener
// penalty audit as well as the display list, so a dormant item can't stay
// invisible in the "what's due" UI while staff still get penalized for not
// counting something they were never shown.
async function itemNamesOnly(ids: number[]): Promise<{ id: number; name: string }[]> {
  if (ids.length === 0) return []
  await ensureCountCadenceColumns()
  const cc = queryCriteria(await getCountCriteria())
  const rows = await sql`
    WITH ranked AS (
      SELECT item_id, count_date::date AS d, quantity_counted,
             ROW_NUMBER() OVER (PARTITION BY item_id ORDER BY count_date DESC, id DESC) AS rn
      FROM stock_counts
      WHERE item_id = ANY(${ids})
    ),
    recent AS (
      SELECT item_id,
             COUNT(*) FILTER (WHERE rn <= ${cc.dn}) AS n2,
             BOOL_AND(quantity_counted = 0) FILTER (WHERE rn <= ${cc.dn}) AS zeros2,
             MIN(d) FILTER (WHERE rn <= ${cc.dn}) AS since2
      FROM ranked WHERE rn <= ${cc.dn}
      GROUP BY item_id
    ),
    last_bill AS (
      SELECT bl.item_id, MAX(b.bill_date::date) AS d
      FROM bill_lines bl JOIN bills b ON b.id = bl.bill_id
      WHERE bl.item_id = ANY(${ids})
      GROUP BY bl.item_id
    )
    SELECT s.item_id AS id, COALESCE(i.canonical_name, s.item_name) AS name
    FROM item_stock_summary s
    LEFT JOIN items i ON i.id = s.item_id
    LEFT JOIN recent r ON r.item_id = s.item_id
    LEFT JOIN last_bill lb ON lb.item_id = s.item_id
    WHERE s.item_id = ANY(${ids})
      AND s.cf_group IS DISTINCT FROM 'Large Format'
      AND COALESCE(i.product_type, 'goods') <> 'service'
      AND COALESCE(i.count_excluded, false) = false
      AND NOT (COALESCE(r.n2, 0) >= ${cc.dn} AND COALESCE(r.zeros2, false) AND (lb.d IS NULL OR lb.d <= r.since2))
  `
  return rows as unknown as { id: number; name: string }[]
}

// The full set of items that must be counted every single day (id + name
// only, no count-status) -- the 10 singles minus Cardboard/A4 Sheet, plus
// the pack of any blocking-chain item among them. Shared by
// outstandingDailyItems() (today's still-outstanding subset) and the
// Opener penalty audit (per-day count completion history, see
// /api/violations/auto-check), so both agree on what "the daily list" is.
export async function requiredDailyItemIds(): Promise<{ id: number; name: string }[]> {
  const singles = (await itemNamesOnly(DAILY_ITEM_IDS))
    .filter(r => !EXCLUDED_DAILY_SINGLE_NAMES.some(p => p.test(r.name)))

  const blockingIds = await blockingPackDailyIds()
  let packs: { id: number; name: string }[] = []
  if (blockingIds.length > 0) {
    const packItems = await sql`SELECT id FROM items WHERE converts_to_item_id = ANY(${blockingIds})` as { id: number }[]
    if (packItems.length > 0) packs = await itemNamesOnly(packItems.map(p => p.id))
  }
  return [...singles, ...packs]
}

// Items from today's fixed daily-count list that haven't been counted
// today (minus Cardboard/A4 Sheet, see EXCLUDED_DAILY_SINGLE_NAMES), plus
// the packs of any blocking-chain item in that list (also not yet counted
// today) -- so the daily list itself shows the pack lines, not just a
// prompt after saving the singles side.
// The opening (before-work) count list is a setting on each item: "Count every: Daily" (count_cadence_days = 1), set on Live's
// "About the item" page. The original ten singles (DAILY_ITEM_IDS) stay on it while their own interval is left on Automatic;
// giving one of them any other interval takes it off.
export async function openingCountItemIds(): Promise<number[]> {
  await ensureCountCadenceColumns()
  const rows = await sql`
    SELECT id FROM items
    WHERE COALESCE(count_excluded, false) = false AND COALESCE(product_type, 'goods') <> 'service'
      AND (status IS NULL OR LOWER(status) <> 'inactive')
      AND count_cadence_days = 1
  ` as { id: number }[]
  // Plus what the Daily Count's Includes setting chooses (by type, group, stock level, single items; the original ten singles are its default).
  const extra = await (await import('@/lib/dailyInclude')).dailyIncludedIds().catch(() => DAILY_ITEM_IDS.filter(() => false))
  return Array.from(new Set([...rows.map(r => Number(r.id)), ...extra]))
}

export async function outstandingDailyItems() {
  const dailyRows = (await itemRows(await openingCountItemIds()))
    .filter(r => !EXCLUDED_DAILY_SINGLE_NAMES.some(p => p.test(String(r.item_name))))

  const blockingIds = await blockingPackDailyIds()
  let packRows: Awaited<ReturnType<typeof itemRows>> = []
  if (blockingIds.length > 0) {
    const packs = await sql`
      SELECT id FROM items WHERE converts_to_item_id = ANY(${blockingIds})
    ` as { id: number }[]
    packRows = await itemRows(packs.map(p => p.id))
  }

  return [...dailyRows, ...packRows].sort((a, b) => String(a.item_name).localeCompare(String(b.item_name)))
}

// Every countable item's own effective cadence, as a plain label -- not
// just the ones currently due, unlike the 3 queue endpoints above. Mirrors
// the exact same rules those endpoints (and their WHERE clauses) use, so
// the label an item shows here always matches which queue it'll actually
// show up on: 'excluded' (count_excluded), 'dormant' (last 2+ counts all
// zero with no bill since -- overrides every other cadence below, daily and
// GMC included), 'daily' (DAILY_ITEM_IDS minus Cardboard/A4 Sheet, or the
// pack of a blocking-chain daily item), a fixed number (count_cadence_days
// override), '7' (GMC history), or the dynamic 15/30-day default (3
// identical counts with no bill since -> 30).
// Services aren't in the returned map at all -- they're never countable.
export async function itemCountIntervalLabels(): Promise<Map<number, string>> {
  await ensureCountCadenceColumns()
  const blockingIds = await blockingPackDailyIds()
  const cc = queryCriteria(await getCountCriteria())
  const rows = await sql`
    WITH ranked AS (
      SELECT item_id, count_date::date AS d, quantity_counted,
             ROW_NUMBER() OVER (PARTITION BY item_id ORDER BY count_date DESC, id DESC) AS rn
      FROM stock_counts
    ),
    recent AS (
      SELECT item_id,
             COUNT(*) FILTER (WHERE rn <= ${cc.dn}) AS n2,
             BOOL_AND(quantity_counted = 0) FILTER (WHERE rn <= ${cc.dn}) AS zeros2,
             MIN(d) FILTER (WHERE rn <= ${cc.dn}) AS since2,
             COUNT(*) FILTER (WHERE rn <= ${cc.sn}) AS n3,
             COUNT(DISTINCT quantity_counted) FILTER (WHERE rn <= ${cc.sn}) AS distinct3,
             MIN(d) FILTER (WHERE rn <= ${cc.sn}) AS since3
      FROM ranked WHERE rn <= ${cc.limit}
      GROUP BY item_id
    ),
    last_bill AS (
      SELECT bl.item_id, MAX(b.bill_date::date) AS d
      FROM bill_lines bl JOIN bills b ON b.id = bl.bill_id
      GROUP BY bl.item_id
    ),
    gmc_items AS (
      SELECT DISTINCT srl.item_id
      FROM sales_receipt_lines srl
      JOIN sales_receipts sr ON sr.id = srl.receipt_id
      WHERE ${cc.gmcOn}::boolean AND sr.customer_name = 'Grony Multimedia as Customer' AND srl.item_id IS NOT NULL
    )
    SELECT
      i.id AS item_id,
      CASE
        WHEN COALESCE(i.count_excluded, false) THEN 'excluded'
        WHEN COALESCE(r.n2, 0) >= ${cc.dn} AND COALESCE(r.zeros2, false) AND (lb.d IS NULL OR lb.d <= r.since2) THEN 'dormant'
        -- User's explicit count_cadence_days setting takes priority over heuristics
        WHEN i.count_cadence_days = 1 THEN 'daily'
        WHEN i.count_cadence_days IS NOT NULL THEN i.count_cadence_days::text
        WHEN i.id = ANY(${DAILY_ITEM_IDS})
             AND i.canonical_name !~* 'cardboard' AND i.canonical_name !~* 'a4\s*sheet' THEN 'daily'
        WHEN i.converts_to_item_id = ANY(${blockingIds}) THEN 'daily'
        WHEN i.id IN (SELECT item_id FROM gmc_items) THEN ${String(cc.gmcDays)}::text
        ELSE (CASE
          WHEN COALESCE(r.n3, 0) = ${cc.sn} AND r.distinct3 = 1 AND (lb.d IS NULL OR lb.d <= r.since3)
          THEN ${String(cc.steadyDays)}::text ELSE ${String(cc.normalDays)}::text
        END)
      END AS label
    FROM items i
    LEFT JOIN recent r ON r.item_id = i.id
    LEFT JOIN last_bill lb ON lb.item_id = i.id
    WHERE COALESCE(i.product_type, 'goods') <> 'service'
  ` as { item_id: number; label: string }[]
  return new Map(rows.map(r => [r.item_id, r.label]))
}
