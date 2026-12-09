import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { NextRequest } from 'next/server'

// While tasks and rules move from the old laws page to their own pages, the owner ticks each one once it has been checked on its new page. GET -> { verified: number[] }. PATCH (owner) { lawId, ok }.
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try { return success({ verified: await getSetting<number[]>('transfer_verified', []) }) } catch (e) { return handleError('transfer-check GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner checks the move.')
  try {
    const b = await req.json().catch(() => ({})), id = Number(b.lawId)
    if (!Number.isInteger(id)) return badRequest('Missing task or rule.')
    const cur = await getSetting<number[]>('transfer_verified', [])
    const next = b.ok ? Array.from(new Set([...cur, id])) : cur.filter(x => x !== id)
    await setSetting('transfer_verified', next, actorKey(session.user as never))
    return success({ verified: next })
  } catch (e) { return handleError('transfer-check PATCH', e) }
}
