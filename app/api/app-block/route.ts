import { requireAuth, success, handleError } from '@/lib/api'
import { actorKey } from '@/lib/clockState'
import { blockedFor } from '@/lib/appBlock'

// The tasks that cover the app for me right now (lib/appBlock): [] when nothing does.
export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  try { return success({ blocked: await blockedFor(actorKey(session?.user as never)) }) } catch (e) { return handleError('app-block GET', e) }
}
