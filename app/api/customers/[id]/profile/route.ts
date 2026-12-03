import { requireAuth, notFound, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { NextRequest } from 'next/server'

// Everything about one customer in one answer: who they are, the receipts they were given (with what was on each), what they have bought and at what prices, and the jobs they left.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth()
  if (error) return error
  try {
    const { id } = await params
    const cid = Number(id)
    const [customer] = await sql`SELECT id, customer_id_code, display_name, company_name, first_name, last_name, email, phone, location, status, payment_terms_label, opening_balance, credit_limit, notes, whatsapp_group_added, last_visited::text AS last_visited, service_goods, created_at::text AS created_at, added_by FROM customers WHERE id = ${cid}`
    if (!customer) return notFound()
    const [receipts, goods, jobs, dayReceipts] = await Promise.all([
      sql`SELECT i.id, i.invoice_number, i.invoice_date::text AS invoice_date, i.status, i.total::float8 AS total, i.balance::float8 AS balance, i.wa_sent_at IS NOT NULL AS sent,
            COALESCE((SELECT json_agg(json_build_object('item', COALESCE(l.resolved_name, l.raw_item_name), 'qty', l.quantity, 'price', l.item_price, 'total', l.item_total) ORDER BY l.id) FROM invoice_lines l WHERE l.invoice_id = i.id), '[]'::json) AS lines
          FROM invoices i WHERE i.customer_id = ${cid} ORDER BY i.invoice_date DESC, i.id DESC`,
      sql`SELECT COALESCE(l.resolved_name, l.raw_item_name) AS item, COUNT(DISTINCT i.id)::int AS receipts, COALESCE(SUM(l.quantity), 0)::float8 AS qty, COALESCE(SUM(l.item_total), 0)::float8 AS spent,
            MIN(l.item_price)::float8 AS min_price, MAX(l.item_price)::float8 AS max_price, MIN(i.invoice_date)::text AS first_date, MAX(i.invoice_date)::text AS last_date,
            (ARRAY_AGG(l.item_price ORDER BY i.invoice_date DESC, l.id DESC))[1]::float8 AS last_price
          FROM invoice_lines l JOIN invoices i ON i.id = l.invoice_id WHERE i.customer_id = ${cid}
          GROUP BY COALESCE(l.resolved_name, l.raw_item_name) ORDER BY spent DESC`,
      sql`SELECT j.id, j.job, j.left_on::text AS left_on, j.due_on::text AS due_on, j.status, j.total::float8 AS total, j.done_at::text AS done_at, j.created_by, j.note,
            COALESCE((SELECT SUM(amount) FROM pending_job_payments p WHERE p.job_id = j.id), 0)::float8 AS paid
          FROM pending_jobs j WHERE j.customer_id IN (${String(cid)}, ${String(customer.customer_id_code ?? '')}) ORDER BY j.left_on DESC, j.id DESC`.catch(() => []),
      sql`SELECT id, receipt_number, receipt_date::text AS receipt_date, total::float8 AS total, balance::float8 AS balance, payment_mode FROM sales_receipts WHERE customer_id = ${cid} ORDER BY receipt_date DESC, id DESC LIMIT 200`.catch(() => []),
    ])
    return success({ customer, receipts, goods, jobs, dayReceipts })
  } catch (e) { return handleError('customers profile GET', e) }
}
