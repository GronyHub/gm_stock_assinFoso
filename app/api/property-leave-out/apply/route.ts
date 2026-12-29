import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { applyLeaveOut } from '@/lib/propertyApply'

// POST: apply the owner's "what is not a property" choice to the expenses now (owner and Joe).
export async function POST() {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner or Joe can do this.')
  try { return success(await applyLeaveOut()) } catch (e) { return handleError('property-leave-out apply', e) }
}
