import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { once } from '@/lib/once'
import { canRecord, meOf } from '@/lib/trainings'
import { NextRequest } from 'next/server'

// The shop notice board (137, 2 Jan 2027): short notices shown at the top of Tasks and notices. Everyone reads them; the owner and Joe write and remove them.
const ensure = once(async () => {
  await sql`CREATE TABLE IF NOT EXISTS shop_notices (id SERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT, created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), show_until DATE, active BOOLEAN NOT NULL DEFAULT true)`.catch(() => {})
})

// GET -- the notices still showing (not removed, not past their last day), newest first. mgr tells the page whether to show the write and remove controls.
export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensure()
    const rows = await sql`SELECT id, title, body, created_by, created_at, show_until::text AS show_until FROM shop_notices WHERE active AND (show_until IS NULL OR show_until >= CURRENT_DATE) ORDER BY created_at DESC LIMIT 50`
    return success({ rows, mgr: canRecord(session.user as never) })
  } catch (e) { return handleError('notices GET', e) }
}

// POST { title, body?, show_until? } -- add a notice (the owner and Joe).
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!canRecord(session.user as never)) return badRequest('Only the owner and Joe write notices.')
  try {
    await ensure()
    const b = await req.json().catch(() => ({})) as { title?: unknown; body?: unknown; show_until?: unknown }
    const title = String(b.title ?? '').trim().slice(0, 200)
    if (!title) return badRequest('Write the notice.')
    const until = /^\d{4}-\d{2}-\d{2}$/.test(String(b.show_until ?? '')) ? String(b.show_until) : null
    await sql`INSERT INTO shop_notices (title, body, created_by, show_until) VALUES (${title}, ${String(b.body ?? '').trim().slice(0, 2000) || null}, ${meOf(session.user as never)}, ${until})`
    return success({ ok: true })
  } catch (e) { return handleError('notices POST', e) }
}

// DELETE ?id= -- take a notice down (it is kept in the database, marked not active).
export async function DELETE(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!canRecord(session.user as never)) return badRequest('Only the owner and Joe remove notices.')
  try {
    await ensure()
    const id = Number(req.nextUrl.searchParams.get('id'))
    if (!id) return badRequest('Missing id')
    await sql`UPDATE shop_notices SET active = false WHERE id = ${id}`
    return success({ ok: true })
  } catch (e) { return handleError('notices DELETE', e) }
}
