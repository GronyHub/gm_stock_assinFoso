import { requireAuth, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isOwnerLevel } from '@/lib/roles'

// The Rules group as one list: how many of each there are (laws, drafts, question groups) so a row says something before it is opened. Owner and Joe only.
export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  const me = String((session.user as { username?: string }).username ?? '').toLowerCase()
  if (!isOwnerLevel(session.user as never) && me !== 'joe') return success({})
  try {
    const one = async (q: Promise<unknown[]>) => Number(((await q.catch(() => [])) as { n: number }[])[0]?.n ?? 0)
    const [staffLaws, allLaws, drafts, groups] = await Promise.all([
      one(sql`SELECT COUNT(*)::int AS n FROM page_laws WHERE status = 'live' AND category = 'Staff management'`),
      one(sql`SELECT COUNT(*)::int AS n FROM page_laws WHERE status = 'live'`),
      one(sql`SELECT COUNT(*)::int AS n FROM page_laws WHERE status = 'draft'`),
      one(sql`SELECT COUNT(*)::int AS n FROM question_groups WHERE active`),
    ])
    return success({ staffLaws, allLaws, drafts, groups })
  } catch (e) { return handleError('rules-list GET', e) }
}
