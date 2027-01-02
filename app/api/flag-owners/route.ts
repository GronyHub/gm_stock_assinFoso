import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { rotaRolesFor } from '@/lib/rota'
import { ACTIVE_STAFF } from '@/lib/staffList'
import { allStaff } from '@/lib/flagShares'
import { ensureManagers } from '@/lib/managersLive'
import { NextRequest } from 'next/server'

// Flags and tasks belong to POSITIONS, not to names: CEO, Manager, Opener, Closer. This holds the three settings behind that:
//  - who holds the CEO and Manager positions (the Opener and the Closer are today's names from the rota),
//  - which position each flag belongs to ("<listKey>|<chipKey>" -> position),
//  - how a flag's open rows are split between positions ("<listKey>|<chipKey>" -> positions): the "share each" target.
// GET -> { owners, shares, holders: { ceo, manager }, onDuty: { opener, closer }, me: positions I hold today, managers: names to choose from }.
export const POSITIONS = ['ceo', 'manager', 'opener', 'closer', 'staff'] as const   // 'staff' = all staff except the CEO and the Managers, each person their own share
type Holders = { ceo: string[]; manager: string[] }
const DEFAULT_HOLDERS: Holders = { ceo: ['grony'], manager: ['joe'] }
export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const owners = await getSetting<Record<string, string>>('flag_owners', {})
    const shares = await getSetting<Record<string, string[]>>('flag_shares', {})
    const holders = await getSetting<Holders>('position_holders', DEFAULT_HOLDERS)
    const roles = await rotaRolesFor(new Date().toISOString().slice(0, 10))
    const me = String((session.user as { username?: string }).username ?? '').toLowerCase()
    const mine: string[] = []
    if ((holders.ceo ?? []).includes(me)) mine.push('ceo')
    if ((holders.manager ?? []).includes(me)) mine.push('manager')
    if (roles?.opener === me) mine.push('opener')
    if (roles?.closer === me) mine.push('closer')
    const staff = await allStaff()
    if (staff.includes(me)) mine.push(`staff:${me}`)
    return success({ owners, shares, holders, onDuty: { opener: roles?.opener ?? null, closer: roles?.closer ?? null }, me: mine, managers: [...ACTIVE_STAFF], staff })
  } catch (e) { return handleError('flag-owners GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner changes positions, who is responsible and how flags are shared.')
  try {
    const by = actorKey(session.user as never)
    const b = await req.json().catch(() => ({}))
    if (b.holders) {
      const clean = (x: unknown) => (Array.isArray(x) ? x.map(v => String(v).toLowerCase()).filter(v => ACTIVE_STAFF.includes(v)) : [])
      await setSetting('position_holders', { ceo: clean(b.holders.ceo), manager: clean(b.holders.manager) }, by)
      await ensureManagers(true)
      return success({ ok: true })
    }
    const k = `${String(b.listKey ?? '').slice(0, 80)}|${String(b.chipKey ?? '').slice(0, 80)}`
    if (k === '|') return badRequest('Missing flag.')
    if ('position' in b) {
      const all = await getSetting<Record<string, string>>('flag_owners', {})
      if (b.position && (POSITIONS as readonly string[]).includes(String(b.position))) all[k] = String(b.position); else delete all[k]
      await setSetting('flag_owners', all, by)
    }
    if ('share' in b) {
      const all = await getSetting<Record<string, string[]>>('flag_shares', {})
      const list = (Array.isArray(b.share) ? b.share : []).map(String).filter((x: string) => (POSITIONS as readonly string[]).includes(x))
      if (list.length > 1 || list[0] === 'staff') all[k] = list; else delete all[k]
      await setSetting('flag_shares', all, by)
    }
    return success({ ok: true })
  } catch (e) { return handleError('flag-owners PATCH', e) }
}
