import sql from '@/lib/db'
import { getSetting } from '@/lib/shopSettings'
import { DEFAULT_LEAVE_OUT, isLeftOut, type PropertyLeaveOut } from '@/lib/propertyLeaveOut'
import { archiveProperty, restoreProperty, ensureArchiveCols } from '@/lib/propertyMove'

// Applies "what is not a property" (31 Dec 2026). A left-out property is archived (kept as history) and its expense becomes an
// ordinary expense (is_property = false), so it is on Non Prop. Exp. only. When a rule stops leaving it out, the record comes back,
// but only if the rule archived it: a record the owner moved by hand is left as it is.
export async function applyLeaveOut(): Promise<{ moved: number; back: number }> {
  await ensureArchiveCols()
  const lo: PropertyLeaveOut = await getSetting('property_leave_out', DEFAULT_LEAVE_OUT)
  const rows = await sql`
    SELECT p.id, p.name, p.expense_id, p.keep_in_list, p.stock_use, p.account_name, p.archived_at, p.archive_reason,
           e.expense_account, e.description, COALESCE(gi.cf_group, gn.cf_group) AS item_group
    FROM properties p
    LEFT JOIN expenses e ON e.id = p.expense_id
    LEFT JOIN items gi ON gi.id = p.item_id
    LEFT JOIN LATERAL (SELECT cf_group FROM items WHERE p.item_id IS NULL AND cf_group IS NOT NULL AND LOWER(TRIM(canonical_name)) = LOWER(TRIM(COALESCE(NULLIF(TRIM(e.description), ''), p.name))) LIMIT 1) gn ON true`
  let moved = 0, back = 0
  for (const r of rows) {
    const p = { name: String(r.description?.trim() || r.name), expense_description: null, item_group: r.item_group as string | null, stock_use: r.stock_use as boolean | null, keep_in_list: r.keep_in_list as boolean | null, expense_account: (r.expense_account ?? r.account_name) as string | null }
    const left = isLeftOut(p, lo)
    if (left && r.archived_at == null) { if (await archiveProperty(Number(r.id), 'Rule', 'rule', 'Left out by a rule: not a property. Its expense is on Non Prop. Exp.')) moved++ }
    else if (!left && r.archived_at != null && r.archive_reason === 'rule') { if (await restoreProperty(Number(r.id), 'Rule', null, 'Back on Properties: the rule no longer leaves it out.')) back++ }
  }
  return { moved, back }
}
