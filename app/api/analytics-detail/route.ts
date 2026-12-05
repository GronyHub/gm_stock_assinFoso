import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { analyticsFor } from '@/lib/analyticsData'
import { NextRequest } from 'next/server'

// GET ?page=sales|count|bills|orders|expenses|cash|profit|customers|vendors|team -- the page's detailed analytics with trends. Owner and Joe only (the money and the people).
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  const me = String((session.user as { username?: string }).username ?? '').toLowerCase()
  if (!isOwnerLevel(session.user as never) && me !== 'joe') return success({ page: '', kpis: [], series: [], tables: [], notes: ['Analytics are for the owner and Joe.'], updated: '' })
  try {
    const page = String(req.nextUrl.searchParams.get('page') ?? '')
    const data = await analyticsFor(page)
    if (!data) return badRequest('Unknown page')
    return success(data)
  } catch (e) { return handleError('analytics-detail GET', e) }
}
