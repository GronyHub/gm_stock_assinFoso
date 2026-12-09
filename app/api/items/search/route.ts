import { requireAuth, success, unauthorized } from '@/lib/api'
import sql from '@/lib/db'
import { NextRequest } from 'next/server'

export async function GET(req: NextRequest) {
  const { error } = await requireAuth()
  if (error) return unauthorized()
  const q = req.nextUrl.searchParams.get('q') || ''
  const rows = await sql`
    SELECT i.id, i.canonical_name AS name, i.cf_group AS "group",
           COALESCE(s.calculated_soh, 0) AS soh,
           COALESCE(i.selling_rate, 0) AS selling_price,
           (COALESCE(i.product_type, 'goods') = 'service' OR COALESCE(i.count_excluded, false) OR EXISTS (SELECT 1 FROM stock_counts c WHERE c.item_id = i.id AND c.count_date >= date_trunc('week', CURRENT_DATE)::date)) AS counted_week
    FROM active_items i
    LEFT JOIN item_stock_summary s ON s.item_id = i.id
    WHERE i.canonical_name ILIKE ${'%' + q + '%'} OR i.cf_group ILIKE ${'%' + q + '%'}
    ORDER BY i.canonical_name
    LIMIT 50
  `
  return success(rows)
}
