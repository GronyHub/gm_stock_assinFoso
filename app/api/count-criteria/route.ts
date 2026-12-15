import { NextRequest } from 'next/server'
import { requireAuth, success, badRequest, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getCountCriteria, saveCountCriteria, cleanCriteria, DEFAULT_COUNT_CRITERIA } from '@/lib/countCriteria'
import { invalidateCache } from '@/lib/cacheStore'
import { clearItemsCache } from '@/lib/itemsCache'

// The criteria behind "Automatic" for Count every. Anyone signed in can read them; only the owner and Joe change them.
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try { return success({ criteria: await getCountCriteria(), defaults: DEFAULT_COUNT_CRITERIA }) } catch (e) { return handleError('count-criteria GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe change these.')
  try {
    const b = await req.json().catch(() => ({}))
    const v = cleanCriteria(b.reset ? {} : (b.criteria ?? {}))
    await saveCountCriteria(v, actorKey(session.user as never))
    invalidateCache('items:count-intervals'); clearItemsCache()
    return success({ criteria: v })
  } catch (e) { return handleError('count-criteria PATCH', e) }
}
