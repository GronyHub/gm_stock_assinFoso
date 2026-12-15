import { NextRequest } from 'next/server'
import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { once } from '@/lib/once'
import { actorKey } from '@/lib/clockState'
import { isOwnerLevel } from '@/lib/roles'

// The wording review (15 Dec 2026): every rule and task, with its proposed command wording and kind (Always, Never, When, At a time, Fix).
// The owner and Joe mark each one Yes, Change (with their own wording) or Leave. Nothing in the rulebook changes until the marks are applied.
// GET -> rows (old wording from page_laws + the proposal + the mark). PATCH { id, decision: 'yes'|'change'|'leave'|null, edited_text? } saves a mark.
const ensure = once(async () => {
  await sql`CREATE TABLE IF NOT EXISTS law_reword (law_id INT PRIMARY KEY, kind TEXT NOT NULL, new_text TEXT NOT NULL, note TEXT, decision TEXT, edited_text TEXT, decided_by TEXT, decided_at TIMESTAMPTZ)`.catch(() => {})
})
export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe review the wording.')
  try {
    await ensure()
    const rows = await sql`SELECT r.law_id AS id, r.kind, r.new_text, r.note, r.decision, r.edited_text, r.decided_by, p.law_type, p.category, COALESCE(p.subcategory, '') AS sub,
        COALESCE(NULLIF(p.title, ''), p.text) AS old_text, p.text AS full_text, p.dos, p.donts, p.points, p.law_time, p.frequency
      FROM law_reword r JOIN page_laws p ON p.id = r.law_id WHERE p.status = 'live' ORDER BY p.category, COALESCE(p.subcategory, ''), p.law_type, r.law_id`
    return success({ rows })
  } catch (e) { return handleError('law-reword GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe review the wording.')
  try {
    await ensure()
    const b = await req.json().catch(() => ({}))
    const id = Number(b.id), d = b.decision === null ? null : String(b.decision ?? '')
    if (!id || !(d === null || ['yes', 'change', 'leave'].includes(d))) return badRequest('Bad mark.')
    const edited = d === 'change' ? String(b.edited_text ?? '').trim().slice(0, 1500) : null
    if (d === 'change' && edited!.length < 3) return badRequest('Write your wording.')
    await sql`UPDATE law_reword SET decision = ${d}, edited_text = ${edited}, decided_by = ${d ? actorKey(session.user as never) : null}, decided_at = ${d ? new Date().toISOString() : null} WHERE law_id = ${id}`
    return success({ ok: true })
  } catch (e) { return handleError('law-reword PATCH', e) }
}
