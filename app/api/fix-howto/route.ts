import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { NextRequest } from 'next/server'

// "How to fix it" text for each fix task ("<listKey>|<chipKey>" -> text), written by the owner. Everyone reads it in the To do list.
// GET -> { howto: { key: text } }.  PATCH { key, text } saves one (empty text removes it). Owner only.
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try { return success({ howto: await getSetting<Record<string, string>>('fix_howto', {}) }) } catch (e) { return handleError('fix-howto GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner writes how a fix task is solved.')
  try {
    const b = await req.json() as { key?: string; text?: string }
    const key = String(b.key ?? '').slice(0, 120)
    if (!key) return badRequest('Which fix task?')
    const all = await getSetting<Record<string, string>>('fix_howto', {})
    const t = String(b.text ?? '').trim().slice(0, 1500)
    if (t) all[key] = t; else delete all[key]
    await setSetting('fix_howto', all, actorKey(session.user as never))
    return success({ ok: true })
  } catch (e) { return handleError('fix-howto PATCH', e) }
}
