import { NextRequest } from 'next/server'
import { requireAuth, success, badRequest, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getCountCriteria, saveCountCriteria, cleanCriteria, DEFAULT_COUNT_CRITERIA } from '@/lib/countCriteria'
import { invalidateCache } from '@/lib/cacheStore'
import { clearItemsCache } from '@/lib/itemsCache'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { parseViolations } from '@/lib/lawViolations'
import { clearMyDayCache } from '@/lib/myDay'
import sql from '@/lib/db'

// The To count task (list "live", chip "due"): who it belongs to (positions) and the points when the weekly count is missed, kept on the law linked to it.
const KEY = 'live|due', POSITIONS = ['ceo', 'manager', 'opener', 'closer', 'staff']
async function fixInfo() {
  const links = await getSetting<Record<string, number>>('flag_law_links', {}), lawId = Number(links[KEY] ?? 0) || null
  const shares = await getSetting<Record<string, string[]>>('flag_shares', {}), owners = await getSetting<Record<string, string>>('flag_owners', {})
  const who = shares[KEY]?.length ? shares[KEY] : owners[KEY] ? [owners[KEY]] : []
  let points: number | null = null, target: number | null = null
  if (lawId) { const [l] = await sql`SELECT violations, points, target_n FROM page_laws WHERE id = ${lawId}` as unknown as { violations: unknown; points: number | null; target_n: string | number | null }[]; target = l?.target_n == null ? null : Number(l.target_n); const v = parseViolations(l?.violations); points = v.length ? v.reduce((m, x) => Math.max(m, x.points), 0) : (l?.points ?? null) }
  return { lawId, who, points, target }
}

// The criteria behind "Automatic" for Count every. Anyone signed in can read them; only the owner and Joe change them.
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try { return success({ criteria: await getCountCriteria(), defaults: DEFAULT_COUNT_CRITERIA, fix: await fixInfo() }) } catch (e) { return handleError('count-criteria GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe change these.')
  try {
    const b = await req.json().catch(() => ({}))
    const by = actorKey(session.user as never)
    if (Array.isArray(b.fixWho)) {
      const list = b.fixWho.map(String).filter((x: string) => POSITIONS.includes(x)), shares = await getSetting<Record<string, string[]>>('flag_shares', {}), owners = await getSetting<Record<string, string>>('flag_owners', {})
      if (list.length === 1 && list[0] !== 'staff') { owners[KEY] = list[0]; delete shares[KEY] } else if (list.length) { shares[KEY] = list; delete owners[KEY] } else { delete shares[KEY]; delete owners[KEY] }
      await setSetting('flag_shares', shares, by); await setSetting('flag_owners', owners, by)
    }
    if (b.fixPoints != null) {
      const pts = Math.min(20, Math.max(0, Math.round(Number(b.fixPoints) || 0))), { lawId } = await fixInfo()
      if (lawId) {
        const [l] = await sql`SELECT violations FROM page_laws WHERE id = ${lawId}` as unknown as { violations: unknown }[]
        const vs = parseViolations(l?.violations); if (vs.length) vs[0] = { ...vs[0], points: pts }
        await sql`UPDATE page_laws SET points = ${pts}, violations = ${JSON.stringify(vs)} WHERE id = ${lawId}`
      }
    }
    if (b.fixTarget != null) {
      const n = Math.min(10000, Math.max(1, Math.round(Number(b.fixTarget) || 0))), { lawId } = await fixInfo()
      if (lawId && n) await sql`UPDATE page_laws SET target_n = ${n} WHERE id = ${lawId}`
    }
    clearMyDayCache()
    if (b.fixWho !== undefined && b.criteria === undefined && !b.reset) return success({ fix: await fixInfo() })
    const v = cleanCriteria(b.reset ? {} : (b.criteria ?? {}))
    await saveCountCriteria(v, by)
    invalidateCache('items:count-intervals'); clearItemsCache()
    return success({ criteria: v })
  } catch (e) { return handleError('count-criteria PATCH', e) }
}
