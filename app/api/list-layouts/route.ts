import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { NextRequest } from 'next/server'

// "Customise this page": which swipe pages and columns each list shows, and in what order. One shop-wide setting everyone's lists follow; the owner changes it.
// GET -> { layouts: { [listKey]: { order?: string[]; hiddenPages?: string[]; hiddenCols?: string[] } } }.  PATCH { key, layout | null } (null puts the list back to its default).
type Layout = { order?: string[]; hiddenPages?: string[]; hiddenCols?: string[]; sortHidden?: string[]; sortDefault?: string; todoAll?: boolean; colOrder?: Record<string, string[]>; flat?: boolean; flatOrder?: string[] }
const strs = (x: unknown) => (Array.isArray(x) ? x.map(v => String(v).slice(0, 80)).slice(0, 80) : [])
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try { return success({ layouts: await getSetting<Record<string, Layout>>('list_layouts', {}) }) } catch (e) { return handleError('list-layouts GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner changes how the lists look.')
  try {
    const b = await req.json().catch(() => ({}))
    const key = String(b.key ?? '').slice(0, 80)
    if (!key) return badRequest('Missing list.')
    const all = await getSetting<Record<string, Layout>>('list_layouts', {})
    if (b.layout == null) delete all[key]
    else all[key] = { order: strs(b.layout.order), hiddenPages: strs(b.layout.hiddenPages), hiddenCols: strs(b.layout.hiddenCols), sortHidden: strs(b.layout.sortHidden), sortDefault: String(b.layout.sortDefault ?? '').slice(0, 40), todoAll: b.layout.todoAll === false ? false : true, flat: b.layout.flat === true, flatOrder: strs(b.layout.flatOrder).slice(0, 200), colOrder: Object.fromEntries(Object.entries((b.layout.colOrder && typeof b.layout.colOrder === 'object' ? b.layout.colOrder : {}) as Record<string, unknown>).slice(0, 40).map(([t, ks]) => [String(t).slice(0, 80), strs(ks)]).filter(([, ks]) => (ks as string[]).length)) }
    await setSetting('list_layouts', all, actorKey(session.user as never))
    return success({ layouts: all })
  } catch (e) { return handleError('list-layouts PATCH', e) }
}
