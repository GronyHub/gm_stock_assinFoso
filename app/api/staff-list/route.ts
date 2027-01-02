import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { ACTIVE_STAFF, FORMER_STAFF } from '@/lib/staffList'
import { ensureStaff, saveStaffList } from '@/lib/staffLive'
import { recordActivity } from '@/lib/logger'
import { NextRequest } from 'next/server'

// GET -- the active staff (in the order they show) and those who have left. Everyone signed in can read it.
// PATCH { active, former } -- the owner only: who is active and in what order, and who has left.
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try {
    await ensureStaff()
    return success({ active: [...ACTIVE_STAFF], former: [...FORMER_STAFF] })
  } catch (e) { return handleError('staff-list GET', e) }
}

export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner changes the staff list.')
  try {
    const b = await req.json().catch(() => ({})) as { active?: unknown; former?: unknown }
    const by = String((session.user as any)?.username ?? session.user?.name ?? 'owner')
    const problem = await saveStaffList(b, by)
    if (problem) return badRequest(problem)
    await recordActivity(by, 'changed the staff list', ACTIVE_STAFF.join(', '))
    return success({ ok: true, active: [...ACTIVE_STAFF], former: [...FORMER_STAFF] })
  } catch (e) { return handleError('staff-list PATCH', e) }
}
