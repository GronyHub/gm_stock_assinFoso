import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { actorKey } from '@/lib/clockState'
import { dailyInclude } from '@/lib/dailyInclude'
import { NextRequest } from 'next/server'

// The Daily Count's Includes (21 Dec 2026): GET -> { include }; PATCH { include } (owner and manager) saves it. See lib/dailyInclude.ts.
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try { return success({ include: await dailyInclude() }) } catch (e) { return handleError('daily-count GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session?.user as never)) return badRequest('Only the owner and manager can change the daily count.')
  try {
    const b = await req.json().catch(() => ({})) as { include?: Record<string, unknown> }
    const e = b.include ?? {}
    const strs = (x: unknown) => (Array.isArray(x) ? x.map(v => String(v).slice(0, 80)).slice(0, 200) : [])
    const stock = e.stock && typeof e.stock === 'object' && ['lt', 'lte', 'eq', 'gte', 'gt'].includes(String((e.stock as { op?: unknown }).op)) && Number.isFinite(Number((e.stock as { n?: unknown }).n)) ? { op: String((e.stock as { op: string }).op), n: Number((e.stock as { n: unknown }).n) } : null
    const clean = { types: strs(e.types), gmc: strs(e.gmc), groups: strs(e.groups), items: (Array.isArray(e.items) ? e.items : []).map(Number).filter(Number.isInteger).slice(0, 2000), stock }
    await setSetting('daily_count_include', clean, actorKey(session?.user as never))
    return success({ include: clean })
  } catch (e) { return handleError('daily-count PATCH', e) }
}
