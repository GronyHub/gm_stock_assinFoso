import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { once } from '@/lib/once'
import { NextRequest } from 'next/server'

// The app's own build list (tasks assigned to Grony with the type "App task"), shown in each page's To do table (20 Dec 2026).
// Only the owner sees or changes them: staff and Joe never do. A task's page is the name of a To do page (Live, Count...); none means it is general.
const ensure = once(async () => { await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS page TEXT`.catch(() => {}) })
const ownerOnly = (u: { role?: string | null } | undefined) => u?.role === 'owner'

export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!ownerOnly(session?.user as never)) return success([])
  await ensure()
  try {
    const page = req.nextUrl.searchParams.get('page')
    const rows = await sql`
      SELECT id, title, notes, done, page FROM custom_tasks
      WHERE LOWER(COALESCE(assigned_to, '')) = 'grony' AND task_type = 'App task'
        AND (${page}::text IS NULL OR page = ANY(string_to_array(${page}, '|')) OR page IS NULL)
      ORDER BY done ASC, id DESC`
    return success(rows)
  } catch (e) { return handleError('app-tasks GET', e) }
}

export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!ownerOnly(session?.user as never)) return badRequest('Only the owner can change the app tasks.')
  await ensure()
  try {
    const b = await req.json(), id = Number(b.id)
    if (!Number.isInteger(id)) return badRequest('Missing id')
    if (typeof b.done === 'boolean') await sql`UPDATE custom_tasks SET done = ${b.done}, completed_at = ${b.done ? new Date().toISOString() : null}, completed_by = ${b.done ? 'grony' : null} WHERE id = ${id} AND task_type = 'App task'`
    if ('page' in b) { const pg = String(b.page ?? '').trim().slice(0, 60) || null; await sql`UPDATE custom_tasks SET page = ${pg} WHERE id = ${id} AND task_type = 'App task'` }
    return success({ ok: true })
  } catch (e) { return handleError('app-tasks PATCH', e) }
}

export async function DELETE(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!ownerOnly(session?.user as never)) return badRequest('Only the owner can delete the app tasks.')
  try {
    const id = Number(req.nextUrl.searchParams.get('id'))
    if (!Number.isInteger(id)) return badRequest('Missing id')
    await sql`DELETE FROM custom_tasks WHERE id = ${id} AND task_type = 'App task' AND LOWER(COALESCE(assigned_to, '')) = 'grony'`
    return success({ ok: true })
  } catch (e) { return handleError('app-tasks DELETE', e) }
}
