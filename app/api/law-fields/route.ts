import { NextRequest } from 'next/server'
import { requireAuth, success, badRequest, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isOwnerLevel } from '@/lib/roles'
import { parseViolations } from '@/lib/lawViolations'
import { clearMyDayCache } from '@/lib/myDay'
import { syncLawTile } from '@/lib/lawTiles'

// One field of a task or rule at a time, for the To do table (16 Dec 2026): PATCH { id, text?, title?, line?: { i, text?, points?, by?, dismissal? } }. Owner and Joe only.
// The task editor changes the whole form at once; this changes one cell, with the same rules (wording needed, 0 to 20 points).
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe change a task.')
  try {
    const b = await req.json().catch(() => ({})), id = Number(b.id)
    if (!id) return badRequest('Which task?')
    if (typeof b.text === 'string') {
      const t = b.text.trim().slice(0, 1500)
      if (!t) return badRequest('The task needs its wording.')
      await sql`UPDATE page_laws SET text = ${t} WHERE id = ${id}`
    }
    if (typeof b.title === 'string') await sql`UPDATE page_laws SET title = ${b.title.trim().slice(0, 120)} WHERE id = ${id}`
    if (b.line && typeof b.line === 'object') {
      const [l] = await sql`SELECT violations FROM page_laws WHERE id = ${id}` as unknown as { violations: unknown }[]
      if (!l) return badRequest('That task was not found.')
      const vs = parseViolations(l.violations), i = Number(b.line.i) || 0
      if (!vs[i]) return badRequest('That violation line does not exist.')
      const ln = b.line as { text?: unknown; points?: unknown; by?: unknown; dismissal?: unknown }
      if (typeof ln.text === 'string') { if (!ln.text.trim()) return badRequest('A violation line needs its wording.'); vs[i] = { ...vs[i], text: ln.text.trim().slice(0, 300) } }
      if (ln.points != null) vs[i] = { ...vs[i], points: Math.min(20, Math.max(0, Math.round(Number(ln.points) || 0))) }
      if (ln.by === 'app' || ln.by === 'manager') vs[i] = { ...vs[i], by: ln.by }
      if (typeof ln.dismissal === 'boolean') vs[i] = { ...vs[i], dismissal: ln.dismissal, ...(ln.dismissal ? { points: 50 } : {}) }
      const top = vs.reduce((m, v) => Math.max(m, v.points), 0)
      await sql`UPDATE page_laws SET violations = ${JSON.stringify(vs)}, points = ${top} WHERE id = ${id}`
    }
    await syncLawTile(id).catch(() => {})
    clearMyDayCache()
    return success({ ok: true })
  } catch (e) { return handleError('law-fields PATCH', e) }
}
