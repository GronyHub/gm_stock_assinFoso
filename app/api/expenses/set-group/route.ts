import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isConfidentialExpense } from '@/lib/roles'
import { hasFeature, getUserPermissionsMap } from '@/lib/permissions'
import { logActivity } from '@/lib/logger'
import { NextRequest } from 'next/server'

// Sets the related group on many related expenses at once (for example the older related expenses that had no group yet).
// Only expenses that are already related to a property are changed; anything else in the list is skipped and counted.
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error

  try {
    const body = await req.json() as { ids?: unknown; group?: unknown }
    const group = String(body.group ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
    if (!group) return badRequest('Type or choose the group (for example Dampers).')
    const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter(n => Number.isInteger(n) && n > 0) : []
    if (!ids.length) return badRequest('Tick at least one expense.')
    if (ids.length > 500) return badRequest('Too many expenses at once (500 at most).')

    const rows = await sql`
      SELECT id, expense_account FROM expenses
      WHERE id = ANY(${ids}::int[]) AND is_related_expense = true AND related_to_property_id IS NOT NULL`
    if (!hasFeature(session.user as any, 'confidential_expenses', await getUserPermissionsMap()) && rows.some(r => isConfidentialExpense(r.expense_account))) {
      return badRequest('You do not have access to edit a Salaries expense')
    }
    const targetIds = rows.map(r => Number(r.id))
    if (!targetIds.length) return success({ updated: 0, skipped: ids.length })

    const updated = await sql`
      UPDATE expenses SET related_group = ${group}
      WHERE id = ANY(${targetIds}::int[]) RETURNING id`

    const actor = session.user?.name || (session.user as any)?.username || 'Unknown'
    await logActivity(actor, 'set related group', `${updated.length} expense${updated.length === 1 ? '' : 's'} · ${group}`, 600)

    return success({ updated: updated.length, skipped: ids.length - updated.length })
  } catch (e) {
    return handleError('set related group', e)
  }
}
