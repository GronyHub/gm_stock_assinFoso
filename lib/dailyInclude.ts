import sql from '@/lib/db'
import { getSetting } from '@/lib/shopSettings'
import { isIncluded, type FixExclusion } from '@/lib/fixExclusions'

// The Daily Count's "Includes" (setting daily_count_include, 21 Dec 2026): which items are counted every morning, chosen by type, pack kind, group, stock level
// and single items (the same parts as a fix's Leaves out). It adds to the items whose own Count every is Daily. When it was never saved, the original ten
// single items that were once written into the code are the default.
export const DEFAULT_DAILY_ITEMS = [367, 368, 369, 370, 371, 372, 373, 374, 375, 376]
export const dailyInclude = async (): Promise<FixExclusion> => (await getSetting<FixExclusion | null>('daily_count_include', null)) ?? { items: DEFAULT_DAILY_ITEMS }

// Ids of the items the Includes setting counts every morning (an item whose own Count every is another number, or is Not counted, is never added).
export async function dailyIncludedIds(): Promise<number[]> {
  const spec = await dailyInclude()
  const dims = (spec.types?.length ?? 0) + (spec.gmc?.length ?? 0) + (spec.groups?.length ?? 0) + (spec.stock ? 1 : 0)
  if (!dims && !(spec.items?.length)) return []
  const rows = await sql`
    SELECT i.id, COALESCE(i.product_type, 'goods') AS type, COALESCE(i.gmc_type, '') AS gmc, COALESCE(i.cf_group, '') AS grp, COALESCE(s.calculated_soh, 0) AS soh
    FROM items i LEFT JOIN item_stock_summary s ON s.item_id = i.id
    WHERE COALESCE(i.count_excluded, false) = false AND COALESCE(i.product_type, 'goods') <> 'service'
      AND (i.status IS NULL OR LOWER(i.status) <> 'inactive') AND i.count_cadence_days IS NULL
  ` as unknown as { id: number; type: string; gmc: string; grp: string; soh: string | number }[]
  return rows.filter(r => isIncluded(spec, { id: Number(r.id), type: r.type, gmc: r.gmc, group: r.grp, soh: Number(r.soh) || 0 })).map(r => Number(r.id))
}
