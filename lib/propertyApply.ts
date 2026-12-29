import sql from '@/lib/db'
import { getSetting } from '@/lib/shopSettings'
import { DEFAULT_LEAVE_OUT, isLeftOut, type PropertyLeaveOut } from '@/lib/propertyLeaveOut'

// Applies "what is not a property" to the expenses themselves (31 Dec 2026). A left-out property's expense becomes an ordinary expense
// (is_property = false), so it moves to Non Prop. Exp. at once and leaves the Properties list. Un-leaving one brings it back.
export async function applyLeaveOut(): Promise<{ moved: number; back: number }> {
  const lo: PropertyLeaveOut = await getSetting('property_leave_out', DEFAULT_LEAVE_OUT)
  const rows = await sql`
    SELECT p.expense_id, p.keep_in_list, p.stock_use, e.expense_account, COALESCE(NULLIF(TRIM(e.description), ''), p.name) AS label, COALESCE(gi.cf_group, gn.cf_group) AS item_group
    FROM properties p
    JOIN expenses e ON e.id = p.expense_id
    LEFT JOIN items gi ON gi.id = p.item_id
    LEFT JOIN LATERAL (SELECT cf_group FROM items WHERE p.item_id IS NULL AND cf_group IS NOT NULL AND LOWER(TRIM(canonical_name)) = LOWER(TRIM(COALESCE(NULLIF(TRIM(e.description), ''), p.name))) LIMIT 1) gn ON true`
  const out: number[] = [], back: number[] = []
  for (const r of rows) {
    const p = { name: String(r.label), expense_description: null, item_group: r.item_group as string | null, stock_use: r.stock_use as boolean | null, keep_in_list: r.keep_in_list as boolean | null, expense_account: r.expense_account as string | null }
    ;(isLeftOut(p, lo) ? out : back).push(Number(r.expense_id))
  }
  if (out.length) await sql`UPDATE expenses SET is_property = false WHERE id = ANY(${out}::int[])`
  if (back.length) await sql`UPDATE expenses SET is_property = true WHERE id = ANY(${back}::int[])`
  return { moved: out.length, back: back.length }
}
