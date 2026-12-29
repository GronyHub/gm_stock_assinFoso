import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { ensureDbInitialized } from '@/lib/api/dbInitCache'
import { once } from '@/lib/once'
import { getCached, invalidateCache } from '@/lib/cacheStore'
import { NextRequest } from 'next/server'
import { recordTaskSet, recordTaskDone } from '@/lib/propertyTasks'

// Ten DDL statements, previously re-run on every request to this route --
// one CREATE plus nine ALTER ... IF NOT EXISTS, each its own round trip to
// re-confirm migrations that have long since been applied.
const ensureCustomTasksTable = once(async () => {
  await sql`
    CREATE TABLE IF NOT EXISTS custom_tasks (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      notes TEXT,
      due_date DATE,
      submenu TEXT,
      view TEXT,
      done BOOLEAN NOT NULL DEFAULT false,
      created_by TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      completed_at TIMESTAMPTZ
    )
  `.catch(() => {})
  await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS submenu TEXT`.catch(() => {})
  await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS view TEXT`.catch(() => {})
  await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS law_id INTEGER`.catch(() => {})
  await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS flag_key TEXT`.catch(() => {})
  await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS assigned_to TEXT`.catch(() => {})
  await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS completed_by TEXT`.catch(() => {})
  await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS task_type TEXT DEFAULT 'General task'`.catch(() => {})
  await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS recurrence_type TEXT`.catch(() => {})
  await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS recurrence_days JSONB`.catch(() => {})
  await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS property_id INTEGER`.catch(() => {})
  await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS due_time TEXT`.catch(() => {})
})

export async function GET(req: NextRequest) {
  await ensureDbInitialized()
  await ensureCustomTasksTable()
  try {
    const lawId = req.nextUrl.searchParams.get('lawId')
    const flagKey = req.nextUrl.searchParams.get('flagKey')
    const submenu = req.nextUrl.searchParams.get('submenu')
    const lawIds = req.nextUrl.searchParams.get('lawIds')
    const flagKeys = req.nextUrl.searchParams.get('flagKeys')
    const assignedTo = req.nextUrl.searchParams.get('assigned_to')

    if (assignedTo) {
      // A staff member's own "My Tasks" -- this was never actually wired up
      // server-side (the param was silently ignored and fell through to the
      // unfiltered "all tasks" branch below), so every staff member's page
      // showed the exact same full task list regardless of who it was
      // assigned to.
      const rows = await sql`
        SELECT id, title, notes, due_date, submenu, view, law_id, flag_key, task_type, recurrence_type, recurrence_days, done, created_by, created_at, completed_at, assigned_to, completed_by
        FROM custom_tasks
        WHERE LOWER(assigned_to) = LOWER(${assignedTo})
        ORDER BY done ASC, due_date NULLS LAST, created_at DESC
      `
      return success(rows)
    } else if (lawIds || flagKeys) {
      // Batched form for PageLawsList, which otherwise fires one request per
      // law/flag on every mount (34 mount sites x dozens of laws each was a
      // meaningful chunk of Vercel's Observability Events volume).
      const lawIdList = lawIds ? lawIds.split(',').map(s => parseInt(s, 10)).filter(n => !isNaN(n)) : []
      const flagKeyList = flagKeys ? flagKeys.split(',').filter(Boolean) : []
      const rows = await sql`
        SELECT id, title, notes, due_date, submenu, view, law_id, flag_key, task_type, recurrence_type, recurrence_days, done, created_by, created_at, completed_at, assigned_to, completed_by
        FROM custom_tasks
        WHERE (law_id = ANY(${lawIdList}::int[]) OR flag_key = ANY(${flagKeyList}::text[]))
        ORDER BY done ASC, created_at DESC
      `
      return success(rows)
    } else if (lawId) {
      const rows = await sql`
        SELECT id, title, notes, due_date, submenu, view, law_id, flag_key, task_type, recurrence_type, recurrence_days, done, created_by, created_at, completed_at, assigned_to, completed_by
        FROM custom_tasks
        WHERE law_id = ${parseInt(lawId)}
        ORDER BY done ASC, created_at DESC
      `
      return success(rows)
    } else if (flagKey) {
      const rows = await sql`
        SELECT id, title, notes, due_date, submenu, view, law_id, flag_key, task_type, recurrence_type, recurrence_days, done, created_by, created_at, completed_at, assigned_to, completed_by
        FROM custom_tasks
        WHERE flag_key = ${flagKey}
        ORDER BY done ASC, created_at DESC
      `
      return success(rows)
    } else if (submenu) {
      const rows = await sql`
        SELECT id, title, notes, due_date, submenu, view, law_id, flag_key, task_type, recurrence_type, recurrence_days, done, created_by, created_at, completed_at, assigned_to, completed_by
        FROM custom_tasks
        WHERE submenu = ${submenu} AND law_id IS NULL AND flag_key IS NULL
        ORDER BY done ASC, due_date NULLS LAST, created_at DESC
      `
      return success(rows)
    } else {
      // Unfiltered "all tasks" is what the per-page green task-count badges
      // fetch every 10 minutes from every open Item hub tab, regardless of
      // which sub-tab is showing -- a short cache absorbs that background
      // traffic. Cleared on every write below so a staff member who just
      // added/completed/edited a task always sees it immediately.
      const rows = await getCached('tasks:all', 120, () => sql`
        SELECT id, title, notes, due_date, submenu, view, law_id, flag_key, task_type, recurrence_type, recurrence_days, done, created_by, created_at, completed_at, assigned_to, completed_by
        FROM custom_tasks
        ORDER BY done ASC, due_date NULLS LAST, created_at DESC
      `)
      return success(rows)
    }
  } catch (e) {
    console.error('tasks GET error:', e)
    return success([], 500)  // real failure status; [] body keeps callers that skip res.ok working
  }
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  await ensureDbInitialized()
  await ensureCustomTasksTable()

  const { title, notes, due_date, submenu, view, law_id, flag_key, assigned_to, task_type, recurrence_type, recurrence_days, property_id, due_time } = await req.json()
  const text = typeof title === 'string' ? title.trim() : ''
  const submenuText = typeof submenu === 'string' ? submenu.trim() : ''
  const viewText = typeof view === 'string' ? view.trim() : ''
  const assignedToText = typeof assigned_to === 'string' ? assigned_to.trim() : null
  if (!text) return badRequest('Title is required')
  if (!submenuText) return badRequest('Submenu is required')

  const actor = (session.user as any)?.username || session.user?.name || 'Unknown'

  try {
    const [row] = await sql`
      INSERT INTO custom_tasks (title, notes, due_date, submenu, view, law_id, flag_key, assigned_to, task_type, recurrence_type, recurrence_days, created_by, property_id, due_time)
      VALUES (${text}, ${typeof notes === 'string' && notes.trim() ? notes.trim() : null}, ${due_date || null}, ${submenuText}, ${viewText || null}, ${law_id || null}, ${flag_key || null}, ${assignedToText}, ${task_type || 'General +'}, ${recurrence_type || null}, ${recurrence_days ? JSON.stringify(recurrence_days) : null}, ${actor}, ${Number(property_id) || null}, ${typeof due_time === 'string' && /^\d{2}:\d{2}$/.test(due_time) ? due_time : null})
      RETURNING id, title, notes, due_date, submenu, view, law_id, flag_key, task_type, recurrence_type, recurrence_days, assigned_to, done, created_by, created_at, completed_at, completed_by
    `
    if (Number(property_id)) await recordTaskSet(Number(property_id), text, assignedToText, due_date || null, typeof due_time === 'string' ? due_time : null, actor)
    invalidateCache('tasks:all')
    return success(row)
  } catch (e) {
    return handleError('tasks POST', e)
  }
}

export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  await ensureDbInitialized()
  await ensureCustomTasksTable()

  const { id, done } = await req.json()
  if (!id) return badRequest('Task ID is required')

  const actor = (session.user as any)?.username || session.user?.name || 'Unknown'

  try {
    const [row] = await sql`
      UPDATE custom_tasks
      SET done = ${done}, completed_at = CASE WHEN ${done}::boolean THEN now() ELSE NULL END, completed_by = CASE WHEN ${done}::boolean THEN ${actor}::text ELSE NULL END
      WHERE id = ${id}
      RETURNING id, title, notes, due_date, submenu, view, law_id, flag_key, task_type, recurrence_type, recurrence_days, assigned_to, done, created_by, created_at, completed_at, completed_by
    `
    if (done) await recordTaskDone(Number(id), actor)
    invalidateCache('tasks:all')
    return success(row)
  } catch (e) {
    return handleError('tasks PATCH', e)
  }
}

// PUT/DELETE for a single task live in ./[id]/route.ts -- Next.js always
// routes /api/tasks/<id> to that dynamic segment, never here, so a same-
// named handler in this file would be unreachable dead code.
