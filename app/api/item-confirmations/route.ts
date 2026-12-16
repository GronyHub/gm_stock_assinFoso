import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import sql from '@/lib/db'
import { NextRequest } from 'next/server'

// "Looked, it is fine": the Manager's confirmation of a check task on one item (VCP jump, loss, review, dupes, dead stock, low stock).
// The row stays off the list until something new happens to that item: the signature (what the item looked like when it was confirmed) is compared by the list.
// GET -> { rows: [{ item_id, kind, signature, note, by, at }] }.  POST { item_id, kind, signature, note }.  DELETE ?item_id=&kind= takes a confirmation back.
let ready: Promise<unknown> | null = null
const ensure = () => (ready ??= sql`CREATE TABLE IF NOT EXISTS item_confirmations (
  item_id INTEGER NOT NULL, kind TEXT NOT NULL, signature TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
  by_user TEXT NOT NULL DEFAULT '', at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (item_id, kind))`)
const canConfirm = (session: { user?: unknown }) => {
  const u = (session.user ?? {}) as { username?: string }
  return isOwnerLevel(session.user as never) || String(u.username ?? '').toLowerCase() === 'joe'
}
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try { await ensure(); return success({ rows: await sql`SELECT item_id, kind, signature, note, by_user AS "by", at FROM item_confirmations` }) } catch (e) { return handleError('item-confirmations GET', e) }
}
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!canConfirm(session)) return badRequest('Only the Manager or the owner confirms a check.')
  try {
    const b = await req.json() as { item_id?: number; kind?: string; signature?: string; note?: string; items?: { item_id: number; signature: string }[] }
    // One yes for a whole list (16 Dec 2026): { kind, note, items: [{ item_id, signature }] } confirms every item at once.
    if (Array.isArray(b.items) && b.items.length > 0) {
      const kind0 = String(b.kind ?? '').slice(0, 40), rows = b.items.slice(0, 2000).filter(x => Number(x.item_id) > 0)
      if (!kind0 || rows.length === 0) return badRequest('Which check and which items?')
      await ensure()
      const ids = rows.map(x => Number(x.item_id)), sigs = rows.map(x => String(x.signature ?? '').slice(0, 200)), by = actorKey(session.user as never), note = String(b.note ?? '').slice(0, 500)
      await sql`INSERT INTO item_confirmations (item_id, kind, signature, note, by_user, at) SELECT u.id, ${kind0}, u.sig, ${note}, ${by}, now() FROM unnest(${ids}::int[], ${sigs}::text[]) AS u(id, sig)
        ON CONFLICT (item_id, kind) DO UPDATE SET signature = EXCLUDED.signature, note = EXCLUDED.note, by_user = EXCLUDED.by_user, at = now()`
      return success({ ok: true, n: rows.length })
    }
    const id = Number(b.item_id), kind = String(b.kind ?? '').slice(0, 40)
    if (!id || !kind) return badRequest('Which item and which check?')
    await ensure()
    await sql`INSERT INTO item_confirmations (item_id, kind, signature, note, by_user, at) VALUES (${id}, ${kind}, ${String(b.signature ?? '').slice(0, 200)}, ${String(b.note ?? '').slice(0, 500)}, ${actorKey(session.user as never)}, now())
      ON CONFLICT (item_id, kind) DO UPDATE SET signature = EXCLUDED.signature, note = EXCLUDED.note, by_user = EXCLUDED.by_user, at = now()`
    return success({ ok: true })
  } catch (e) { return handleError('item-confirmations POST', e) }
}
export async function DELETE(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!canConfirm(session)) return badRequest('Only the Manager or the owner takes a confirmation back.')
  try {
    const id = Number(req.nextUrl.searchParams.get('item_id')), kind = req.nextUrl.searchParams.get('kind') ?? ''
    await ensure()
    await sql`DELETE FROM item_confirmations WHERE item_id = ${id} AND kind = ${kind}`
    return success({ ok: true })
  } catch (e) { return handleError('item-confirmations DELETE', e) }
}
