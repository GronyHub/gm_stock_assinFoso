import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { ensureHr, INDUCTION } from '@/lib/hr'
import { ensureStarter } from '@/lib/starter'
import { canRecord, meOf } from '@/lib/trainings'
import { NextRequest } from 'next/server'

// GET ?staff= -- HR records (owner and Joe: all kinds; a person: only their own induction and documents).
// POST { staff, kind, title, day?, body?, expires?, rating? } adds one; { id, done } ticks an induction item; { staff, kind: 'induction-start' } adds the standard checklist.
// DELETE ?id= removes one.
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensureHr()
    const mgr = canRecord(session.user as never), me = meOf(session.user as never)
    const staff = mgr ? String(req.nextUrl.searchParams.get('staff') ?? '').toLowerCase() : me
    const rows = await sql`SELECT id, kind, day, title, body, expires, rating, done FROM staff_hr WHERE staff = ${staff} ${mgr ? sql`` : sql`AND kind IN ('induction', 'document')`} ORDER BY COALESCE(day, created_at::date::text) DESC, id`
    return success({ rows, mgr })
  } catch (e) { return handleError('staff-hr GET', e) }
}
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!canRecord(session.user as never)) return badRequest('Only the owner and Joe change HR records.')
  try {
    await ensureHr()
    const me = meOf(session.user as never), b = await req.json().catch(() => ({}))
    if (b.id) { await sql`UPDATE staff_hr SET done = ${!!b.done} WHERE id = ${Number(b.id)}`; return success({ ok: true }) }
    const staff = String(b.staff ?? '').toLowerCase().trim()
    if (!staff) return badRequest('Choose a person.')
    if (b.kind === 'starter-start') {
      // Enrol the person in the Starter checklist (lib/starter.ts): the induction list is created if they have none yet, and clock-in is held until the first-shift items are ticked.
      await ensureStarter()
      await sql`INSERT INTO starter_enrol (staff, enrolled_by) VALUES (${staff}, ${me}) ON CONFLICT (staff) DO NOTHING`
      const have = await sql`SELECT 1 FROM staff_hr WHERE staff = ${staff} AND kind = 'induction' LIMIT 1`
      if (!have.length) for (const t of INDUCTION) await sql`INSERT INTO staff_hr (staff, kind, title, created_by) VALUES (${staff}, 'induction', ${t}, ${me})`
      return success({ ok: true })
    }
    if (b.kind === 'induction-start') {
      const have = await sql`SELECT 1 FROM staff_hr WHERE staff = ${staff} AND kind = 'induction' LIMIT 1`
      if (have.length) return badRequest('Their induction checklist already exists.')
      for (const t of INDUCTION) await sql`INSERT INTO staff_hr (staff, kind, title, created_by) VALUES (${staff}, 'induction', ${t}, ${me})`
      return success({ ok: true })
    }
    const kind = String(b.kind ?? ''), title = String(b.title ?? '').trim()
    if (!['induction', 'review', 'oneone', 'document'].includes(kind) || !title) return badRequest('Say what it is.')
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(b.day ?? '')) ? String(b.day) : new Date().toISOString().slice(0, 10)
    const exp = /^\d{4}-\d{2}-\d{2}$/.test(String(b.expires ?? '')) ? String(b.expires) : null
    const rating = b.rating === '' || b.rating == null ? null : Math.max(1, Math.min(5, Number(b.rating) || 0)) || null
    await sql`INSERT INTO staff_hr (staff, kind, day, title, body, expires, rating, created_by) VALUES (${staff}, ${kind}, ${day}, ${title.slice(0, 200)}, ${String(b.body ?? '').slice(0, 2000) || null}, ${exp}, ${rating}, ${me})`
    return success({ ok: true })
  } catch (e) { return handleError('staff-hr POST', e) }
}
export async function DELETE(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!canRecord(session.user as never)) return badRequest('Only the owner and Joe change HR records.')
  try {
    await ensureHr()
    const id = Number(req.nextUrl.searchParams.get('id'))
    if (!id) return badRequest('Missing id')
    await sql`DELETE FROM staff_hr WHERE id = ${id}`
    return success({ ok: true })
  } catch (e) { return handleError('staff-hr DELETE', e) }
}
