import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { rotaRolesFor } from '@/lib/rota'
import { MANAGERS } from '@/lib/signers'
import { NextRequest } from 'next/server'

// Who is responsible for a flag, shown on its line in the page's To do / Flags list. The owner names one manager for each flag (a shop setting); tasks of the opener and the closer take today's name from the rota.
// GET -> { owners: { "<listKey>|<chipKey>": "joe" }, onDuty: { opener, closer }, managers: string[] }.  PATCH { listKey, chipKey, owner | null }.
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try {
    const owners = await getSetting<Record<string, string>>('flag_owners', {})
    const today = new Date().toISOString().slice(0, 10)
    const roles = await rotaRolesFor(today)
    return success({ owners, onDuty: { opener: roles?.opener ?? null, closer: roles?.closer ?? null }, managers: MANAGERS })
  } catch (e) { return handleError('flag-owners GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner names who is responsible for a flag.')
  try {
    const b = await req.json().catch(() => ({}))
    const k = `${String(b.listKey ?? '').slice(0, 80)}|${String(b.chipKey ?? '').slice(0, 80)}`
    if (k === '|') return badRequest('Missing flag.')
    const owner = b.owner == null ? null : String(b.owner).toLowerCase()
    if (owner && !MANAGERS.includes(owner)) return badRequest('Choose one of the managers.')
    const all = await getSetting<Record<string, string>>('flag_owners', {})
    if (owner) all[k] = owner; else delete all[k]
    await setSetting('flag_owners', all, actorKey(session.user as never))
    return success({ owners: all })
  } catch (e) { return handleError('flag-owners PATCH', e) }
}
