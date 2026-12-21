import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { NextRequest } from 'next/server'

// Fix tasks the owner has taken off a list (21 Dec 2026): "<listKey>|<chipKey>". A fix is built into the app, so it cannot be deleted; hiding it removes it from the
// list's chips and from its To do table until it is shown again (the To do table lists every hidden fix with a Show button).
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try { return success({ hidden: await getSetting<string[]>('hidden_fixes', []) }) } catch (e) { return handleError('hidden-fixes GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session?.user as never)) return badRequest('Only the owner and manager can hide a fix task.')
  try {
    const b = await req.json(), key = String(b.key ?? '').trim().slice(0, 120)
    if (!/^[^|]+\|[^|]+$/.test(key)) return badRequest('Missing the fix task.')
    const cur = await getSetting<string[]>('hidden_fixes', []), next = b.hidden ? Array.from(new Set([...cur, key])) : cur.filter(k => k !== key)
    await setSetting('hidden_fixes', next, String((session.user as { username?: string }).username ?? 'owner'))
    return success({ hidden: next })
  } catch (e) { return handleError('hidden-fixes PATCH', e) }
}
