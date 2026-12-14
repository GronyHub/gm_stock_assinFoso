import { clearItemsCache } from '@/lib/itemsCache'
import { requireAuth, getActorName, badRequest, notFound, success, handleError } from '@/lib/api'
import { getIdParam } from '@/lib/api/params'
import sql from '@/lib/db'
import { logActivity } from '@/lib/logger'
import { isOwnerLevel } from '@/lib/roles'
import { recordCountRevision } from '@/lib/countRevisions'
import { expectedStockAt } from '@/lib/stockGuard'
import { invalidateCache } from '@/lib/cacheStore'
import { NextRequest } from 'next/server'

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  clearItemsCache()
  const { session, error } = await requireAuth()
  if (error) return error

  const countId = await getIdParam(params)
  const { quantity_counted, notes, loss_reason, manager_response, counted_at } = await req.json()

  if (counted_at) {
    const [updated] = await sql`
      UPDATE stock_counts
      SET count_date = ${counted_at}
      WHERE id = ${countId}
      RETURNING item_id, count_date::text AS counted_at
    `
    if (!updated) return notFound()
    invalidateCache(`losses:${updated.item_id}`); invalidateCache('count-records'); invalidateCache('losses:by-day')
    return success({ counted_at: updated.counted_at })
  }

  if (quantity_counted == null) return badRequest('Missing qty')
  if (Number(quantity_counted) < 0 || isNaN(Number(quantity_counted))) {
    return badRequest('Not allowed — a count can never be negative. Stock on hand must be 0 or more.')
  }

  const actor = getActorName(session)

  // Keep the previous value so the count cell can show its edit history.
  const [before] = await sql`
    SELECT item_id, count_date::date::text AS count_date, quantity_counted, counted_by, CASE WHEN COALESCE(notes, '') ILIKE '%PACK RESET%' THEN NULL ELSE counted_at END AS counted_at
    FROM stock_counts WHERE id = ${countId}
  `

  let lossNote: string | null = null
  let gainNote: string | null = null
  if (before?.item_id && before.count_date) {
    // Deepening a loss (or creating one) on edit needs the same acknowledgement
    // as a fresh count: a reason, plus the manager's response for non-managers.
    const isManager = isOwnerLevel(session.user as any)
    const expected = await expectedStockAt(before.item_id, before.count_date, (before as { counted_at?: string | Date | null }).counted_at ?? null)
    const lossQty = expected !== null ? parseFloat((expected - Number(quantity_counted)).toFixed(4)) : 0
    const worsens = Number(quantity_counted) < Number(before.quantity_counted)
    // More than the system expects is allowed: saved as counted and recorded as a gain.
    const gainQty = expected !== null ? parseFloat((Number(quantity_counted) - expected).toFixed(4)) : 0
    if (gainQty > 0.001) gainNote = `[GAIN +${gainQty}]` + (isManager ? ' (manager counted)' : '')
    if (expected !== null && lossQty > 0.001 && worsens) {
      if (!loss_reason || !String(loss_reason).trim()) {
        return success({
          requires_loss_reason: true,
          expected, counted: Number(quantity_counted), loss: lossQty, is_manager: isManager,
          error: `Loss detected: expected ${expected}, counted ${quantity_counted} (-${lossQty}). A reason is required before this count can be saved.`,
        }, 409)
      }
      if (!isManager && (!manager_response || !String(manager_response).trim())) {
        return success({
          requires_loss_reason: true,
          expected, counted: Number(quantity_counted), loss: lossQty, is_manager: isManager,
          error: `Inform the manager of this loss and enter what the manager said before saving.`,
        }, 409)
      }
      lossNote = `[LOSS -${lossQty}] Reason: ${String(loss_reason).trim()}`
        + (isManager ? ' (manager counted)' : ` | Manager said: ${String(manager_response).trim()}`)
    }
  }

  if (before && Number(before.quantity_counted) !== Number(quantity_counted)) {
    await recordCountRevision({
      stockCountId: countId,
      itemId: before.item_id,
      countDate: before.count_date,
      oldQty: before.quantity_counted,
      oldCountedBy: before.counted_by,
      changedBy: actor,
    })
  }

  const finalNotes = [gainNote || lossNote, (notes && String(notes).trim()) || null].filter(Boolean).join(' · ') || null
  const rows = await sql`
    UPDATE stock_counts
    SET quantity_counted = ${quantity_counted}, notes = ${finalNotes}
    WHERE id = ${countId}
    RETURNING id, item_name, count_date::text AS count_date, quantity_counted, notes, counted_by, source
  `
  await logActivity(actor, 'edited stock count', `${rows[0].item_name} · qty ${quantity_counted} on ${rows[0].count_date}`)
  if (lossNote) await logActivity(actor, 'reported count loss', `${rows[0].item_name} · ${rows[0].count_date} — ${lossNote}`)
  if (before?.item_id) invalidateCache(`losses:${before.item_id}`); invalidateCache('count-records'); invalidateCache('losses:by-day')
  return success(rows[0])
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  clearItemsCache()
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as any)) {
    return badRequest('Only Grony or Joe can delete a count')
  }

  const countId = await getIdParam(params)
  const [row] = await sql`
    SELECT id, item_id, item_name, count_date::date::text AS count_date, quantity_counted, counted_by
    FROM stock_counts WHERE id = ${countId}
  `
  if (!row) return notFound()

  const actor = getActorName(session)

  await recordCountRevision({
    stockCountId: countId,
    itemId: row.item_id,
    countDate: row.count_date,
    oldQty: row.quantity_counted,
    oldCountedBy: row.counted_by,
    changedBy: actor,
    action: 'deleted',
  })

  await sql`DELETE FROM stock_counts WHERE id = ${countId}`

  await logActivity(actor, 'deleted stock count', `${row.item_name} · qty ${Number(row.quantity_counted)} on ${row.count_date}`)
  invalidateCache(`losses:${row.item_id}`); invalidateCache('count-records'); invalidateCache('losses:by-day')
  return success({ ok: true })
}
