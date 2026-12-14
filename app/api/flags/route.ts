import sql from '@/lib/db'
import { getSetting } from '@/lib/shopSettings'
import { ensureAdvertStatusTable } from '@/lib/advertStatus'
import { ensureManageLogs } from '@/lib/manageLogs'
import { ensureClosingReports } from '@/lib/closingReports'
import { ensureSalesAttachmentsColumn } from '@/lib/salesAttachments'
import { ensureBillAttachmentsColumn } from '@/lib/billAttachments'
import { ensureBillExpensesTable } from '@/lib/billExpenses'
import { ensureDismissedVcpJumpsTable } from '@/lib/vcpJumpDismissals'
import { getGmcOpenOverageMap } from '@/lib/gmcStock'
import { success } from '@/lib/api'
import { ensureDbInitialized } from '@/lib/api/dbInitCache'
import { once } from '@/lib/once'

// This route runs ~20 flag checks per call and is polled by the Item page,
// so its own inline schema-setup was among the last per-request DDL left
// after 0147cfa. Same once()-per-process treatment as the lib/ ensures.
const ensurePgTrgm = once(async () => {
  await sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`.catch(() => {})
  // Backs the `%` pre-filter in the duplicate-name check below. Without it
  // that query compared every item against every other (~1.4 s); with it,
  // ~60 ms with identical results.
  await sql`CREATE INDEX IF NOT EXISTS items_lower_name_trgm ON items USING gin (LOWER(canonical_name) gin_trgm_ops)`.catch(() => {})
})

const ensureTshirtColumns = once(async () => {
  await sql`ALTER TABLE staff_profiles ADD COLUMN IF NOT EXISTS has_company_tshirt BOOLEAN NOT NULL DEFAULT FALSE`.catch(() => {})
  await sql`ALTER TABLE staff_profiles ADD COLUMN IF NOT EXISTS tshirt_due_date DATE`.catch(() => {})
})

// Cache flags response. Was 2 minutes, which nearly matched this route's
// own 2-minute poll interval (useViolations.ts's loadFlags) -- almost every
// poll tick was a cache miss, re-running all ~20 flag queries plus 4
// schema-ensure calls (including two that pg_stat_statements showed costing
// ~1-1.4 seconds each per cold-started process) from scratch. 30 minutes
// keeps flags reasonably current for staff without re-running that on
// nearly every poll tick.
let cachedFlags: any = null
let cachedFlagsTime: number = 0
const FLAGS_CACHE_TTL = 30 * 60 * 1000

export const dynamic = 'force-dynamic'

async function safeQuery(query: () => Promise<any[]>, fallback: any[] = []): Promise<any[]> {
  try { return await query() } catch (e) { console.error('[flags]', e); return fallback }
}

// Most recent required equipment-check day (every Monday and Thursday) on
// or before today, as YYYY-MM-DD.
function lastRequiredEquipmentCheckDate(): string {
  const today = new Date()
  const day = today.getDay() // Sunday = 0 .. Saturday = 6
  const sinceMonday = (day + 6) % 7
  const sinceThursday = (day + 3) % 7
  const daysSince = Math.min(sinceMonday, sinceThursday)
  const due = new Date(today)
  due.setDate(due.getDate() - daysSince)
  return due.toISOString().slice(0, 10)
}

// ── Duplicate filtering rules ────────────────────────────────────────────────

// Paper — include large format (A0/A1/A2)
function paperSize(n: string) { return n.match(/\b(A0|A1|A2|A3|A4|A5)\b/i)?.[1]?.toUpperCase() ?? null }
function paperGrams(n: string) {
  // With explicit unit suffix (most reliable)
  const withUnit = n.match(/\b(\d{2,3})\s*(?:g\b|grams?\b|gsm\b)/i)?.[1]
  if (withUnit) return withUnit
  // Bare 3-digit number in 100–399 range (covers "A4 210" style names)
  // Only when the name also contains a photo-paper keyword to avoid false positives
  if (/photo|gloss|matte|satin|lustre|silk/i.test(n)) {
    return n.match(/\b(1\d{2}|2\d{2}|3\d{2})\b/)?.[1] ?? null
  }
  return null
}
function isGramPaper(n: string) {
  return paperSize(n) !== null && paperGrams(n) !== null &&
    !/toner|refill|cartridge|binding|slide/i.test(n)
}

// Toners / cartridges
function tonerCode(n: string): string | null {
  const m = [...n.matchAll(/\b([A-Z]?\d{1,4}[A-Z])\b/gi)].map(x => x[1].toUpperCase())
  return m[0] ?? null
}
function isToner(n: string) { return /\b(toner|cartridge)\b/i.test(n) }

// Inks
function inkVolume(n: string) { return n.match(/\b(\d+)\s*ml\b/i)?.[1] ?? null }
function inkColor(n: string) {
  const m = n.match(/[-–]\s*(.+)$/)
  return m ? m[1].trim().toLowerCase().replace(/\s+/g, ' ') : null
}
function isInk(n: string) { return /\bink\b/i.test(n) && /\d\s*ml/i.test(n) && !/toner/i.test(n) }

// Slides (binding slides and their binding services) — same alphanumeric code = duplicate; different code = different item
function isSlideItem(n: string) { return /\bslides?\b/i.test(n) }
function slideCode(n: string): string | null {
  // Extract alphanumeric codes like A4, A3, 10mm, 16mm, etc.
  const m = [...n.matchAll(/\b([A-Z]\d+|\d+[A-Z]+|\d{1,3}\s*mm)\b/gi)].map(x => x[1].toUpperCase().replace(/\s+/g, ''))
  return m.length ? m.join('-') : null
}

// Chargers — same voltage = duplicate; different voltage = different item
function isCharger(n: string) { return /\bcharger\b/i.test(n) }
function chargerVoltage(n: string): string | null {
  return n.match(/\b(\d+(?:\.\d+)?)\s*v\b/i)?.[1] ?? null
}

function shouldKeepPair(n1: string, n2: string): boolean {
  if (isGramPaper(n1) && isGramPaper(n2)) {
    return paperSize(n1) === paperSize(n2) && paperGrams(n1) === paperGrams(n2)
  }
  if (isToner(n1) && isToner(n2)) {
    const c1 = tonerCode(n1), c2 = tonerCode(n2)
    return c1 !== null && c1 === c2
  }
  if (isInk(n1) && isInk(n2)) {
    return inkVolume(n1) === inkVolume(n2) && inkColor(n1) === inkColor(n2)
  }
  if (isSlideItem(n1) && isSlideItem(n2)) {
    const c1 = slideCode(n1), c2 = slideCode(n2)
    return c1 !== null && c1 === c2
  }
  if (isCharger(n1) && isCharger(n2)) {
    const v1 = chargerVoltage(n1), v2 = chargerVoltage(n2)
    return v1 !== null && v1 === v2
  }
  return true
}

export async function GET() {
  // Return cached flags if still fresh
  const now = Date.now()
  if (cachedFlags && now - cachedFlagsTime < FLAGS_CACHE_TTL) {
    // A NextResponse's body is a one-shot stream -- it was being cached and
    // re-returned as-is here, which serves a corrupted/empty body on every
    // request after the first within the cache window (this is almost
    // always what's actually running, since the whole point of a 30-minute
    // cache is to be hit repeatedly). Cache the plain data instead and
    // build a fresh response from it every time.
    return success(cachedFlags)
  }

  await ensureSalesAttachmentsColumn()
  // Needed before query #4 (ACP-based cost>=selling check) below, which
  // reads bill_expenses directly.
  await ensureBillExpensesTable()
  // Needed before query #4b (vcpJumps) below, which reads dismissed_vcp_jumps.
  await ensureDismissedVcpJumpsTable()
  await ensureBillAttachmentsColumn()

  const timesFrom = String(await getSetting<string>('times_missing_from', '2025-05-14').catch(() => '2025-05-14')).slice(0, 10)   // "times missing" counts only from this day (times were first recorded on 14 May 2025): a shop setting
  const belowDays = Math.max(1, Math.min(3650, Number(await getSetting<number>('below_cost_days', 30).catch(() => 30)) || 30))   // how far back "Sold below cost" looks
  const [
    noCash,
    missingDays,
    duplicates,
    costGteSell,
    vcpJumps,
    notInInventory,
    noGroup,
    noStaffTimes,
    uncheckedCab,
    dupReceipts,
    unlinkedNamed,
    noAttachment,
    noVendorBills,
    noItemsBills,
    billTotalMismatch,
    billNoAttachment,
    billNoExpense,
    highWnw,
    lowConfidenceAlias,
    prezohoNotes,
    unknownQty,
    gmcOverage,
  ] = await Promise.all([

    // 1. Walk-in customers with no cash counted
    // Walk-in receipts created through the app store customer_name as NULL --
    // "Walk-in Customer" is only a display fallback, never the literal saved
    // value. Older/imported rows may still have the literal string.
    safeQuery(() => sql`
      SELECT id, receipt_number, receipt_date::text AS receipt_date,
             customer_name, total AS invoice_amount
      FROM sales_receipts
      WHERE (customer_name IS NULL OR LOWER(TRIM(customer_name)) = 'walk in customer')
        AND (cash_counted IS NULL OR cash_counted = 0)
        AND EXISTS (SELECT 1 FROM staff_times st WHERE st.work_date::date = receipt_date::date AND st.actual_in IS NOT NULL AND st.staff_name <> '__shop_open__')
        AND (receipt_date::date < CURRENT_DATE OR NOT EXISTS (SELECT 1 FROM staff_times st2 WHERE st2.work_date::date = CURRENT_DATE AND st2.actual_in IS NOT NULL AND st2.actual_out IS NULL AND st2.staff_name <> '__shop_open__'))
      ORDER BY receipt_date DESC
    `),

    // 2. Days with no sales receipt (exclude Sundays, today, and no-work days)
    safeQuery(() => sql`
      WITH date_series AS (
        SELECT generate_series(
          (SELECT MIN(receipt_date) FROM sales_receipts),
          CURRENT_DATE - INTERVAL '1 day',
          INTERVAL '1 day'
        )::date AS d
      )
      SELECT d::text AS missing_date
      FROM date_series
      WHERE EXTRACT(DOW FROM d) <> 0
        AND d NOT IN (SELECT DISTINCT receipt_date::date FROM sales_receipts)
        AND d NOT IN (SELECT work_date FROM no_work_days)
        AND EXISTS (SELECT 1 FROM staff_times st WHERE st.work_date::date = d AND st.actual_in IS NOT NULL AND st.staff_name <> '__shop_open__')
      ORDER BY d DESC
    `),

    // 3. Duplicate/similar item names (tries pg_trgm similarity; exact-match fallback)
    safeQuery(async () => {
      await ensurePgTrgm()
      try {
        return await sql`
          SELECT a.id AS id1, a.canonical_name AS name1,
                 b.id AS id2, b.canonical_name AS name2
          FROM items a
          JOIN items b ON a.id < b.id
            AND LOWER(a.canonical_name) % LOWER(b.canonical_name)
            AND (
              LOWER(TRIM(a.canonical_name)) = LOWER(TRIM(b.canonical_name))
              OR SIMILARITY(LOWER(a.canonical_name), LOWER(b.canonical_name)) > 0.65
            )
          WHERE (a.status IS NULL OR LOWER(a.status) != 'inactive') AND (b.status IS NULL OR LOWER(b.status) != 'inactive')
            AND a.canonical_name NOT ILIKE 'old stop%'
            AND b.canonical_name NOT ILIKE 'old stop%'
            AND a.canonical_name NOT ILIKE 'old-stop%'
            AND b.canonical_name NOT ILIKE 'old-stop%'
            AND NOT EXISTS (
              SELECT 1 FROM dismissed_duplicates dd
              WHERE dd.item_id1 = LEAST(a.id, b.id) AND dd.item_id2 = GREATEST(a.id, b.id)
            )
          ORDER BY a.canonical_name
        `
      } catch {
        // pg_trgm unavailable — exact match only
        return await sql`
          SELECT a.id AS id1, a.canonical_name AS name1,
                 b.id AS id2, b.canonical_name AS name2
          FROM items a
          JOIN items b ON a.id < b.id
            AND LOWER(TRIM(a.canonical_name)) = LOWER(TRIM(b.canonical_name))
          WHERE (a.status IS NULL OR LOWER(a.status) != 'inactive') AND (b.status IS NULL OR LOWER(b.status) != 'inactive')
            AND a.canonical_name NOT ILIKE 'old stop%'
            AND b.canonical_name NOT ILIKE 'old stop%'
            AND a.canonical_name NOT ILIKE 'old-stop%'
            AND b.canonical_name NOT ILIKE 'old-stop%'
            AND NOT EXISTS (
              SELECT 1 FROM dismissed_duplicates dd
              WHERE dd.item_id1 = LEAST(a.id, b.id) AND dd.item_id2 = GREATEST(a.id, b.id)
            )
          ORDER BY a.canonical_name
        `
      }
    }),

    // 4. Sales lines where ACP (Adjusted Cost Price -- VCP + that bill's
    // apportioned Shared Expenses, as of the sale's own date) >= selling
    // price. VCP itself comes from the most recent real bill on or before
    // that date, same "as of that date" reasoning lib/itemDayRows.ts uses
    // for Item 360's own per-day VCP/ACP -- keep the two in sync if this
    // ever changes.
    safeQuery(() => sql`
      SELECT sr.id AS receipt_id, sr.receipt_number, sr.receipt_date::text AS receipt_date,
             i.id AS item_id, COALESCE(srl.resolved_name, srl.raw_item_name) AS item_name,
             srl.item_price AS selling_price,
             (vcp_src.unit_price + CASE WHEN grp.total_qty > 0 THEN COALESCE(be.total, 0) / grp.total_qty ELSE 0 END) AS cost_price
      FROM sales_receipt_lines srl
      JOIN sales_receipts sr ON sr.id = srl.receipt_id
      JOIN items i ON i.id = srl.item_id
      JOIN LATERAL (
        SELECT bl2.unit_price, bl2.bill_id
        FROM bill_lines bl2
        JOIN bills b2 ON b2.id = bl2.bill_id
        WHERE bl2.item_id = i.id
          AND b2.source IS DISTINCT FROM 'live_sale'
          AND bl2.unit_price IS NOT NULL
          AND b2.bill_date <= sr.receipt_date::date
        ORDER BY b2.bill_date DESC, bl2.id DESC
        LIMIT 1
      ) vcp_src ON true
      JOIN LATERAL (
        SELECT MAX(b1.id) AS rep_id, SUM(bl1.quantity) AS total_qty
        FROM bills b1
        JOIN bill_lines bl1 ON bl1.bill_id = b1.id
        JOIN bills vb ON vb.id = vcp_src.bill_id
        WHERE b1.bill_date = vb.bill_date
          AND COALESCE(b1.vendor_name, '') = COALESCE(vb.vendor_name, '')
          AND b1.source IS DISTINCT FROM 'live_sale'
      ) grp ON true
      LEFT JOIN LATERAL (
        SELECT SUM(amount) AS total FROM bill_expenses WHERE bill_id = grp.rep_id
      ) be ON true
      WHERE srl.item_price IS NOT NULL
        AND srl.item_price > 0
        -- Only the last N days (owner setting below_cost_days, default 30; owner, 14 Nov 2026): older history stays in Item 360.
        AND sr.receipt_date >= CURRENT_DATE - make_interval(days => ${belowDays})
        AND (vcp_src.unit_price + CASE WHEN grp.total_qty > 0 THEN COALESCE(be.total, 0) / grp.total_qty ELSE 0 END) >= srl.item_price
      ORDER BY sr.receipt_date DESC
    `),

    // 4b. Bills where an item's VCP jumped 20%+ from its own previous bill --
    // same threshold/reasoning as Item 360's own VCP jump badge (see
    // LossTab.tsx's computeVcpJumps), computed catalog-wide here via a
    // window function instead of per-item LATERAL lookups, since this runs
    // for every item at once rather than one item's own history.
    safeQuery(() => sql`
      WITH item_bills AS (
        SELECT bl.item_id, i.canonical_name AS item_name, bl.bill_id, b.bill_date, bl.unit_price, bl.id AS bill_line_id
        FROM bill_lines bl
        JOIN bills b ON b.id = bl.bill_id
        JOIN items i ON i.id = bl.item_id
        WHERE b.source IS DISTINCT FROM 'live_sale'
          AND bl.unit_price IS NOT NULL
      ),
      item_bills_lag AS (
        SELECT *, LAG(unit_price) OVER (PARTITION BY item_id ORDER BY bill_date, bill_line_id) AS prev_vcp
        FROM item_bills
      )
      SELECT item_id, item_name, bill_id, bill_date::text AS bill_date,
             prev_vcp, unit_price AS new_vcp,
             ROUND(((unit_price - prev_vcp) / prev_vcp) * 100, 1) AS pct
      FROM item_bills_lag
      WHERE prev_vcp IS NOT NULL AND prev_vcp > 0
        AND ABS((unit_price - prev_vcp) / prev_vcp) >= 0.20
        -- Confirmed-correct jumps (see /api/flags/dismiss-vcp-jump) don't
        -- come back once reviewed.
        AND NOT EXISTS (
          SELECT 1 FROM dismissed_vcp_jumps dvj
          WHERE dvj.item_id = item_bills_lag.item_id AND dvj.bill_id = item_bills_lag.bill_id
        )
      ORDER BY bill_date DESC
    `),

    // 5. Item names in receipts or counts not matching any canonical_name in inventory
    safeQuery(() => sql`
      SELECT item_name, source FROM (
        SELECT DISTINCT COALESCE(resolved_name, raw_item_name) AS item_name, 'Sales Receipt' AS source
        FROM sales_receipt_lines
        WHERE NOT EXISTS (
          SELECT 1 FROM items i
          WHERE LOWER(i.canonical_name) = LOWER(COALESCE(resolved_name, raw_item_name))
        )
        UNION
        SELECT DISTINCT item_name, 'Stock Count' AS source
        FROM stock_counts sc
        WHERE NOT EXISTS (
          SELECT 1 FROM items i WHERE LOWER(i.canonical_name) = LOWER(sc.item_name)
        )
      ) t
      ORDER BY item_name
    `),

    // 6. Items with no group
    safeQuery(() => sql`
      SELECT id, canonical_name AS item_name, status
      FROM items
      WHERE (cf_group IS NULL OR TRIM(cf_group) = '')
        AND (status IS NULL OR LOWER(status) != 'inactive')
      ORDER BY canonical_name
    `),

    // 7. Days with a sales receipt but no staff times entered at all
    safeQuery(() => sql`
      SELECT DISTINCT receipt_date::date::text AS missing_date
      FROM sales_receipts sr
      WHERE sr.receipt_date::date < CURRENT_DATE AND sr.receipt_date::date >= ${timesFrom}::date
        AND NOT EXISTS (
          SELECT 1 FROM staff_times st
          WHERE st.work_date = sr.receipt_date::date
        )
      ORDER BY missing_date DESC
    `),

    // 8. Weeks with no cash-at-bank confirmation (cab_total not recorded)
    safeQuery(() => sql`
      WITH week_series AS (
        SELECT DATE_TRUNC('week', generate_series(
          DATE_TRUNC('week', (SELECT MIN(entry_date) FROM cash_at_bank)),
          DATE_TRUNC('week', CURRENT_DATE) - INTERVAL '7 days',
          INTERVAL '1 week'
        ))::date AS week_start
      )
      SELECT
        w.week_start::text,
        (w.week_start + INTERVAL '6 days')::date::text AS week_end
      FROM week_series w
      WHERE NOT EXISTS (
        SELECT 1 FROM cash_at_bank cab
        WHERE cab.entry_date >= w.week_start
          AND cab.entry_date <= w.week_start + INTERVAL '6 days'
          AND cab.cab_total IS NOT NULL
      )
      ORDER BY w.week_start DESC
    `),

    // 9. Dates with more than one receipt for the same customer type (WIC or GMC)
    safeQuery(() => sql`
      SELECT
        receipt_date::text AS receipt_date,
        CASE WHEN customer_name = 'Grony Multimedia as Customer' THEN 'GMC' ELSE 'WIC' END AS customer_type,
        COUNT(*) AS receipt_count,
        STRING_AGG(receipt_number, ', ' ORDER BY receipt_number) AS receipt_numbers,
        STRING_AGG(id::text, ',' ORDER BY id) AS receipt_ids
      FROM sales_receipts
      GROUP BY receipt_date::date, CASE WHEN customer_name = 'Grony Multimedia as Customer' THEN 'GMC' ELSE 'WIC' END
      HAVING COUNT(*) > 1
      ORDER BY receipt_date DESC
    `),

    // 10. Sales lines whose name matches an active item by text but were never
    // actually linked to it (item_id is null) -- usually from hand-editing a
    // line's name to the right text without re-picking the item. These pass
    // the #5 "not in inventory" check since that only compares names, so this
    // is the only place they surface; the quantity/revenue on these lines is
    // silently missing from that item's own activity until linked.
    safeQuery(() => sql`
      SELECT COALESCE(srl.resolved_name, srl.raw_item_name) AS item_name, i.id AS item_id,
             COUNT(*)::int AS line_count
      FROM sales_receipt_lines srl
      JOIN items i ON LOWER(i.canonical_name) = LOWER(COALESCE(srl.resolved_name, srl.raw_item_name))
      WHERE srl.item_id IS NULL AND (i.status IS NULL OR LOWER(i.status) != 'inactive')
      GROUP BY COALESCE(srl.resolved_name, srl.raw_item_name), i.id
      ORDER BY item_name
    `),

    // 11. Walk-in receipts with no form photo/scan attached -- "W" here
    // matches the app's own client-side rule (fmtCust): anything that
    // isn't literally the GMC customer name counts as Walk-In, not just
    // NULL/"walk in customer" like the older #1 noCash check above.
    safeQuery(() => sql`
      SELECT id, receipt_number, receipt_date::text AS receipt_date, customer_name
      FROM sales_receipts
      WHERE customer_name IS DISTINCT FROM 'Grony Multimedia as Customer'
        AND (attachments IS NULL OR jsonb_array_length(attachments) = 0)
      ORDER BY receipt_date DESC
    `),

    // 12. Bills with no vendor recorded
    safeQuery(() => sql`
      SELECT id, bill_number, bill_date::text AS bill_date, total
      FROM bills
      WHERE vendor_name IS NULL OR TRIM(vendor_name) = ''
      ORDER BY bill_date DESC
    `),

    // 12b. Bills with a real total but no bill_lines resolving to an actual
    // item -- either zero lines at all, or a placeholder line (e.g. a raw
    // name like "Goods from X = 5390") that was never linked to one. Mostly
    // historical pre-Zoho BIZIMS bills entered as a total with no itemized
    // breakdown.
    safeQuery(() => sql`
      SELECT id, bill_number, vendor_name, bill_date::text AS bill_date, total
      FROM bills b
      WHERE COALESCE(b.total, 0) > 0
        AND NOT EXISTS (SELECT 1 FROM bill_lines bl WHERE bl.bill_id = b.id AND bl.item_id IS NOT NULL)
      ORDER BY bill_date DESC
    `),

    // 12c. Bills whose resolved line-item total doesn't match the bill's
    // own recorded total -- a real discrepancy (a missing line, a wrong
    // price/qty, or a total that was typed wrong). Bills with no resolved
    // lines at all are already covered by the "No Items" flag above, so
    // those are excluded here to avoid double-flagging the same bill under
    // two different names. A small tolerance (₵1) absorbs rounding.
    safeQuery(() => sql`
      SELECT b.id, b.bill_number, b.vendor_name, b.bill_date::text AS bill_date, b.total,
        (SELECT COALESCE(SUM(bl.item_total), 0) FROM bill_lines bl WHERE bl.bill_id = b.id AND bl.item_id IS NOT NULL) AS lines_total
      FROM bills b
      WHERE EXISTS (SELECT 1 FROM bill_lines bl WHERE bl.bill_id = b.id AND bl.item_id IS NOT NULL)
        AND ABS(COALESCE(b.total, 0) - (SELECT COALESCE(SUM(bl.item_total), 0) FROM bill_lines bl WHERE bl.bill_id = b.id AND bl.item_id IS NOT NULL)) > 1
      ORDER BY bill_date DESC
    `),

    // 12d. Bills with a real total but no receipt/scan attached.
    safeQuery(() => sql`
      SELECT id, bill_number, vendor_name, bill_date::text AS bill_date, total
      FROM bills
      WHERE COALESCE(total, 0) > 0
        AND (attachments IS NULL OR jsonb_array_length(attachments) = 0)
      ORDER BY bill_date DESC
    `),

    // 12e. Bills with no corresponding bill_expenses row -- bill_expenses.
    // bill_id only ever points at one representative row for a whole
    // (bill_date, vendor_name) group (BillsTab.tsx groups several `bills`
    // rows -- one per line item -- into one visual bill the same way), so
    // this checks whether ANY row in b's own group has a linked expense,
    // not just b.id itself directly.
    safeQuery(() => sql`
      SELECT b.id, b.bill_number, b.vendor_name, b.bill_date::text AS bill_date, b.total
      FROM bills b
      WHERE b.source IS DISTINCT FROM 'live_sale'
        AND NOT EXISTS (
          SELECT 1 FROM bill_expenses be
          JOIN bills rep ON rep.id = be.bill_id
          WHERE rep.bill_date = b.bill_date
            AND COALESCE(rep.vendor_name, '') = COALESCE(b.vendor_name, '')
        )
      ORDER BY b.bill_date DESC
    `),

    // 13. Receipts where cash counted exceeds the recorded total by more
    // than ₵200 -- an unusually large excess worth a second look (recount,
    // or a sale that never got itemized).
    safeQuery(() => sql`
      SELECT id, receipt_number, receipt_date::text AS receipt_date, customer_name,
             cash_counted, total AS invoice_amount, (cash_counted - total) AS wnw
      FROM sales_receipts
      WHERE cash_counted IS NOT NULL AND (cash_counted - total) > 200
      ORDER BY receipt_date DESC
    `),

    // 14. Items whose pre-Zoho alias was resolved by best-guess (price/name
    // heuristics picking one of 2+ candidates, see the 78-pair prezoho
    // disambiguation pass) rather than a confident match -- source
    // 'prezoho_bulk_low_confidence' marks exactly these, set once at
    // resolution time and never re-derived, so this is a plain lookup.
    safeQuery(() => sql`
      SELECT DISTINCT a.item_id, i.canonical_name AS item_name, a.alias_name
      FROM item_aliases a
      JOIN items i ON i.id = a.item_id
      WHERE a.source = 'prezoho_bulk_low_confidence'
      ORDER BY item_name
    `),

    // 15. Items with at least one unreviewed pre-Zoho ledger note (see
    // prezoho_text_cells) -- historical context already classified as not
    // needing backfill, just worth a reviewer's eyes at some point.
    safeQuery(() => sql`
      SELECT p.item_id, i.canonical_name AS item_name, COUNT(*)::int AS note_count
      FROM prezoho_text_cells p
      JOIN items i ON i.id = p.item_id
      WHERE p.reviewed = false
      GROUP BY p.item_id, i.canonical_name
      ORDER BY item_name
    `),

    // 16. Items with at least one sale line that has real revenue
    // (item_total) but an unknown quantity -- the original bizims_historical
    // import left quantity/item_price NULL on ~3,700 rows while still
    // recording the correct item_total. Most were reconstructed (2026-09-14)
    // by dividing item_total by that item's own dominant historical price,
    // but only where one price covered a large enough share of the item's
    // known sales to trust; these are the ones left over -- either no
    // dominant price at all, or too inconsistent to guess safely. Surfaced
    // so a reviewer can look at each item's own history and decide (accept
    // an assumed price, leave as-is, or something else) the same way
    // Passport and the 19-item medium-consistency batch were resolved.
    safeQuery(() => sql`
      SELECT srl.item_id, i.canonical_name AS item_name,
             COUNT(*)::int AS row_count, SUM(srl.item_total) AS revenue
      FROM sales_receipt_lines srl
      JOIN items i ON i.id = srl.item_id
      WHERE srl.quantity IS NULL
        AND srl.item_total IS NOT NULL AND srl.item_total <> 0
      GROUP BY srl.item_id, i.canonical_name
      ORDER BY revenue DESC
    `),

    // 17. GMC targets whose current pack cycle has already used more than
    // it was given, with no newer pack tapped in yet -- see
    // lib/gmcStock.ts's getGmcOpenOverageMap, which already computes this
    // (and already drives the passive "USAGE EXCEEDS PACK" Item 360 card
    // badge). Surfaced here too so it's a reviewable, filterable violation
    // instead of only a badge easy to miss. Confirmed as a real, ongoing
    // risk (2026-09-15): cross-checking srv's MATERIALS purchase log
    // against M-LAWS_ENTRY's own "before/after new A4" notes showed the
    // shop kept opening fresh A4 packs through Sept 2025 with zero
    // matching purchase record, because srv's own log stops recording
    // 22 May 2025 -- this flag is the ongoing way to catch that going
    // forward, not just for A4.
    safeQuery(async () => {
      const overageMap = await getGmcOpenOverageMap()
      if (overageMap.size === 0) return []
      const ids = Array.from(overageMap.keys())
      const names = await sql`SELECT id, canonical_name FROM items WHERE id = ANY(${ids})`
      const nameById = new Map(names.map((n: any) => [n.id, n.canonical_name]))
      return ids.map(id => {
        const o = overageMap.get(id)!
        return { item_id: id, item_name: nameById.get(id) ?? `Item ${id}`, given: o.given, used: o.used, exhausted_on_date: o.exhaustedOnDate }
      })
    }),
  ])

  const filteredDups = duplicates.filter((r: any) => shouldKeepPair(r.name1, r.name2))

  const groupNames = await safeQuery(() => sql`
    SELECT DISTINCT TRIM(cf_group) AS group_name
    FROM items
    WHERE cf_group IS NOT NULL AND TRIM(cf_group) <> ''
    ORDER BY group_name
  `)

  // 11. Items/services with no audio advert recorded (Grony Manage > Advert > Audio's own rule)
  await ensureDbInitialized()
  await ensureAdvertStatusTable()
  const noAdvert = await safeQuery(() => sql`
    SELECT i.id AS item_id, i.canonical_name AS item_name, COALESCE(i.product_type, 'goods') AS product_type
    FROM items i
    LEFT JOIN item_audio_advert_status s ON s.item_id = i.id AND s.has_advert = true
    WHERE (i.status IS NULL OR LOWER(i.status) != 'inactive') AND s.item_id IS NULL
    ORDER BY i.canonical_name
  `)

  // 12/13. Audio jingle (monthly) and equipment check (Mon/Thu) -- both
  // logged through the generic manage_logs table under their own category.
  await ensureManageLogs()
  const jingleThisMonth = await safeQuery(() => sql`
    SELECT 1 FROM manage_logs
    WHERE category = 'audio_jingle' AND log_date >= DATE_TRUNC('month', CURRENT_DATE)
    LIMIT 1
  `)
  const jingleOverdue = jingleThisMonth.length === 0
    ? [{ month: new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) }]
    : []

  const dueDate = lastRequiredEquipmentCheckDate()
  const [lastEquipmentCheck] = await safeQuery(() => sql`
    SELECT MAX(log_date)::text AS d FROM manage_logs WHERE category = 'audio_equipment_check'
  `, [{ d: null }])
  const equipmentCheckOverdue = (!lastEquipmentCheck?.d || lastEquipmentCheck.d < dueDate)
    ? [{ due_date: dueDate }]
    : []

  // 14. Days with staff actually present (and sales) but no closing report --
  // the Closer's mandatory task got skipped that day. Only past days count;
  // today's closer hasn't necessarily clocked out yet.
  await ensureClosingReports()
  const missingClosingReports = await safeQuery(() => sql`
    SELECT DISTINCT sr.receipt_date::date::text AS missing_date
    FROM sales_receipts sr
    WHERE sr.receipt_date::date < CURRENT_DATE
      AND EXISTS (SELECT 1 FROM staff_times st WHERE st.work_date = sr.receipt_date::date AND st.actual_in IS NOT NULL AND st.staff_name <> '__shop_open__')
      AND NOT EXISTS (SELECT 1 FROM closing_reports cr WHERE cr.work_date = sr.receipt_date::date)
    ORDER BY missing_date DESC
  `)

  // 16. Dress code -- staff who don't yet own a company t-shirt past their given deadline. (The closing report's
  // "did not wear the T-shirt" answers are only recorded: the owner decided they are no flag and no point.)
  await ensureTshirtColumns()

  const tshirtProfiles = await safeQuery(() => sql`
    SELECT staff_name, has_company_tshirt, tshirt_due_date::text AS tshirt_due_date
    FROM staff_profiles
  `)

  // Past days someone clocked in and never clocked out (owner, 14 Nov 2026: flagged here so Joe can close them).
  const openClocks = await safeQuery(() => sql`
    SELECT LOWER(staff_name) AS staff_name, work_date::text AS missing_date FROM staff_times
    WHERE actual_in IS NOT NULL AND actual_out IS NULL AND staff_name <> '__shop_open__' AND work_date < CURRENT_DATE
    ORDER BY work_date, staff_name
  `)
  const todayStr = new Date().toISOString().slice(0, 10)
  const shirtOverdue = tshirtProfiles
    .filter((p: any) => !p.has_company_tshirt && p.tshirt_due_date && p.tshirt_due_date < todayStr)
    .map((p: any) => ({ staff_name: p.staff_name, due_date: p.tshirt_due_date }))

  const data = {
    noCash, missingDays, duplicates: filteredDups, costGteSell, vcpJumps, notInInventory, noGroup, noStaffTimes, openClocks,
    uncheckedCab, dupReceipts, unlinkedNamed, groupNames: groupNames.map((r: any) => r.group_name),
    noAdvert, jingleOverdue, equipmentCheckOverdue, missingClosingReports,
    shirtOverdue, noAttachment, noVendorBills, noItemsBills, billTotalMismatch, billNoAttachment, billNoExpense, highWnw,
    lowConfidenceAlias, prezohoNotes, unknownQty, gmcOverage,
  }

  // Cache the plain data, not a Response object (see the comment above the
  // cache-hit check) -- every serve builds its own fresh response.
  cachedFlags = data
  cachedFlagsTime = now
  return success(data)
}
