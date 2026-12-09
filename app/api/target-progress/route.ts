import { requireAuth, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { isManagerName } from '@/lib/signers'
import { targetProgress } from '@/lib/targets'

// Where each person stands this week on every weekly target. GET -> { mine: Progress[] } for the person asking; owners and managers also get { all } (everyone), to see who is behind.
export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const me = String((session.user as { username?: string }).username ?? '').toLowerCase()
    const all = await targetProgress()
    const body: Record<string, unknown> = { mine: all.filter(p => p.who === me) }
    if (isOwnerLevel(session.user as never) || isManagerName(me)) body.all = all
    return success(body)
  } catch (e) { return handleError('target-progress GET', e) }
}
