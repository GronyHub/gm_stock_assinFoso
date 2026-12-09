import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { NextRequest } from 'next/server'

// Which law explains which flag in a page's Flags dropdown. A flag law whose flag key equals the filter's key is linked by itself; this setting links the rest (the owner picks the law on the flag's law card).
// GET -> { links: { "<listKey>|<chipKey>": lawId } }.  PATCH { listKey, chipKey, lawId | null }.
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try { return success({ links: await getSetting<Record<string, number>>('flag_law_links', {}), seen: await getSetting<number[]>('flag_law_seen', []) }) } catch (e) { return handleError('flag-task or rule-links GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner links a task or rule to a flag.')
  try {
    const b = await req.json().catch(() => ({}))
    if (Array.isArray(b.seen)) {   // laws that a page's flag already shows by itself (same key): kept so the Law book can tell which flag laws are still unlinked
      const cur = await getSetting<number[]>('flag_law_seen', [])
      await setSetting('flag_law_seen', Array.from(new Set([...cur, ...b.seen.map(Number).filter((n: number) => Number.isInteger(n))])), actorKey(session.user as never))
      return success({ ok: true })
    }
    const k = `${String(b.listKey ?? '').slice(0, 80)}|${String(b.chipKey ?? '').slice(0, 80)}`
    if (k === '|') return badRequest('Missing flag.')
    const all = await getSetting<Record<string, number>>('flag_law_links', {})
    if (b.lawId == null) delete all[k]; else all[k] = Number(b.lawId)
    await setSetting('flag_law_links', all, actorKey(session.user as never))
    return success({ links: all })
  } catch (e) { return handleError('flag-task or rule-links PATCH', e) }
}
