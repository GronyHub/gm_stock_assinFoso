import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { actorKey } from '@/lib/clockState'
import { NextRequest } from 'next/server'

// The open rows of the fix tasks that are only filters on a list (Dead, Low stock, No photo and so on). Only the list can work them out, so it reports them here
// (setting fix_rows_cache: { "<list>": { "<chip>": { label, ids, at } } }) and the Waiting pages are built from the last report. POST { list, chips: { chip: { label, ids } } }.
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const b = await req.json().catch(() => ({})) as { list?: string; chips?: Record<string, { label?: string; ids?: number[] }> }
    const list = String(b.list ?? '').slice(0, 40)
    if (!list || !b.chips || typeof b.chips !== 'object') return badRequest('Nothing to store.')
    const all = await getSetting<Record<string, Record<string, { label: string; ids: number[]; at: string }>>>('fix_rows_cache', {})
    const cur = all[list] ?? {}, now = new Date().toISOString()
    let changed = false
    for (const [k, v] of Object.entries(b.chips).slice(0, 60)) {
      const ids = (Array.isArray(v?.ids) ? v.ids : []).map(Number).filter(Number.isInteger).slice(0, 5000)
      const label = String(v?.label ?? k).slice(0, 60)
      const was = cur[k]
      if (!was || was.ids.length !== ids.length || was.ids.some((x, i) => x !== ids[i])) { cur[k] = { label, ids, at: now }; changed = true }
    }
    if (changed) { all[list] = cur; await setSetting('fix_rows_cache', all, actorKey(session.user as never)) }
    return success({ stored: changed })
  } catch (e) { return handleError('fix-counts POST', e) }
}
