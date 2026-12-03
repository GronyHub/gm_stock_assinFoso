import { requireAuth, notFound, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isOwnerLevel } from '@/lib/roles'
import { NextRequest } from 'next/server'

// Everything about one vendor in one answer: who they are, the bills, what was bought and at what prices, the purchase orders, the payments and the expenses paid to them.
// Matched by the vendor's id where a record carries it, else by the name (older bills and expenses carry only the name). Owner level only: it shows money.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return success({ forbidden: true })
  try {
    const { id } = await params
    const vid = Number(id)
    const [vendor] = await sql`SELECT id, display_name, company_name, email, phone, location, status, payment_terms_label, opening_balance, notes FROM vendors WHERE id = ${vid}`
    if (!vendor) return notFound()
    const name = String(vendor.display_name ?? '').toLowerCase(), comp = String(vendor.company_name ?? '').toLowerCase()
    const [bills, goods, orders, payments, expenses] = await Promise.all([
      sql`SELECT b.id, b.bill_number, b.bill_date::text AS bill_date, b.status, b.total::float8 AS total, b.balance::float8 AS balance, b.entered_by,
            (SELECT COUNT(*)::int FROM bill_lines l WHERE l.bill_id = b.id) AS lines
          FROM bills b WHERE b.vendor_id = ${vid} OR LOWER(b.vendor_name) IN (${name}, ${comp || name}) ORDER BY b.bill_date DESC, b.id DESC`,
      sql`SELECT COALESCE(l.resolved_name, l.raw_item_name) AS item, l.item_id, COUNT(DISTINCT b.id)::int AS bills, COALESCE(SUM(l.quantity), 0)::float8 AS qty,
            COALESCE(SUM(l.item_total), 0)::float8 AS spent, MIN(l.unit_price)::float8 AS min_price, MAX(l.unit_price)::float8 AS max_price,
            MIN(b.bill_date)::text AS first_date, MAX(b.bill_date)::text AS last_date,
            (ARRAY_AGG(l.unit_price ORDER BY b.bill_date DESC, l.id DESC))[1]::float8 AS last_price
          FROM bill_lines l JOIN bills b ON b.id = l.bill_id
          WHERE b.vendor_id = ${vid} OR LOWER(b.vendor_name) IN (${name}, ${comp || name})
          GROUP BY COALESCE(l.resolved_name, l.raw_item_name), l.item_id ORDER BY spent DESC`,
      sql`SELECT p.id, p.po_number, p.order_date::text AS order_date, p.expected_date::text AS expected_date, p.status, p.notes, p.created_by,
            COALESCE((SELECT json_agg(json_build_object('item', pl.item_name, 'ordered', pl.qty_ordered, 'received', pl.qty_received, 'price', pl.unit_price) ORDER BY pl.sort_order, pl.id) FROM purchase_order_lines pl WHERE pl.po_id = p.id), '[]'::json) AS lines
          FROM purchase_orders p WHERE p.vendor_id = ${vid} OR LOWER(p.vendor_name) IN (${name}, ${comp || name}) ORDER BY p.order_date DESC NULLS LAST, p.id DESC`,
      sql`SELECT id, payment_date::text AS payment_date, payment_number, amount::float8 AS amount, mode, paid_through, reference_number, bill_number, payment_status, description
          FROM vendor_payments WHERE vendor_id = ${vid} ORDER BY payment_date DESC, id DESC`,
      sql`SELECT id, expense_date::text AS expense_date, expense_account, description, amount::float8 AS amount
          FROM expenses WHERE LOWER(vendor_name) IN (${name}, ${comp || name}) ORDER BY expense_date DESC, id DESC LIMIT 500`.catch(() => []),
    ])
    return success({ vendor, bills, goods, orders, payments, expenses })
  } catch (e) { return handleError('vendors profile GET', e) }
}
