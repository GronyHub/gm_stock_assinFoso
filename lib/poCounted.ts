import sql from '@/lib/db'
import { getSetting } from '@/lib/shopSettings'
import { weekStart, dayKey } from '@/lib/dailyChecksShared'

// A purchase order only takes items that have been counted this week (Monday to Sunday), so an order is never placed on a stock figure nobody has checked.
// Services, and items set to be left out of counts, are not held to it. A shop setting ("po_require_counted", on by default) switches it off.
export async function uncountedForOrder(itemIds: number[], alreadyOn: number[] = []): Promise<string[]> {
  const ids = Array.from(new Set(itemIds)).filter(i => Number.isInteger(i) && !alreadyOn.includes(i))
  if (!ids.length || !(await getSetting<boolean>('po_require_counted', true))) return []
  const ws = weekStart(dayKey())
  const rows = await sql`SELECT i.canonical_name AS name FROM items i WHERE i.id = ANY(${ids}) AND COALESCE(i.product_type, 'goods') <> 'service' AND COALESCE(i.count_excluded, false) = false
    AND NOT EXISTS (SELECT 1 FROM stock_counts s WHERE s.item_id = i.id AND s.count_date >= ${ws}::date)` as unknown as { name: string }[]
  return rows.map(r => r.name)
}
export const uncountedMessage = (names: string[]) => `Count these first, then order them (items not counted this week cannot go on a purchase order): ${names.slice(0, 8).join(', ')}${names.length > 8 ? ` and ${names.length - 8} more` : ''}.`
