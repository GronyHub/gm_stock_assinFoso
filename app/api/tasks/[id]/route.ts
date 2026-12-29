import { requireAuth, notFound, success } from '@/lib/api'
import { getIdParam } from '@/lib/api/params'
import sql from '@/lib/db'
import { invalidateCache } from '@/lib/cacheStore'
import { NextRequest } from 'next/server'
import { recordTaskDone } from '@/lib/propertyTasks'

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth()
  if (error) return error

  const taskId = await getIdParam(params)
  const body = await req.json()
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k)

  const [current] = await sql`SELECT title, notes, due_date, submenu, view, done, task_type, assigned_to, recurrence_type, recurrence_days FROM custom_tasks WHERE id = ${taskId}`
  if (!current) return notFound()

  const title             = has('title') ? body.title : current.title
  const notes             = has('notes') ? body.notes : current.notes
  const due_date          = has('due_date') ? body.due_date : current.due_date
  const submenu           = has('submenu') ? body.submenu : current.submenu
  const view              = has('view') ? body.view : current.view
  const done              = has('done') ? !!body.done : current.done
  const task_type         = has('task_type') ? body.task_type : current.task_type
  const assigned_to       = has('assigned_to') ? body.assigned_to : current.assigned_to
  const recurrence_type   = has('recurrence_type') ? body.recurrence_type : current.recurrence_type
  const recurrence_days   = has('recurrence_days') ? body.recurrence_days : current.recurrence_days

  const [row] = await sql`
    UPDATE custom_tasks SET
      title = ${title}, notes = ${notes || null}, due_date = ${due_date || null}, submenu = ${submenu || null},
      view = ${view || null}, done = ${done}, completed_at = ${done ? new Date().toISOString() : null},
      task_type = ${task_type || 'General +'}, assigned_to = ${assigned_to || null},
      recurrence_type = ${recurrence_type || null}, recurrence_days = ${recurrence_days ? JSON.stringify(recurrence_days) : null}
    WHERE id = ${taskId}
    RETURNING id, title, notes, due_date, submenu, view, done, created_by, created_at, completed_at, law_id, flag_key, task_type, recurrence_type, recurrence_days, assigned_to, completed_by
  `
  if (done && !current.done) await recordTaskDone(taskId, String((session?.user as { username?: string } | undefined)?.username ?? session?.user?.name ?? 'Unknown'))
  invalidateCache('tasks:all')
  return success(row)
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await requireAuth()
  if (error) return error

  const taskId = await getIdParam(params)
  await sql`DELETE FROM custom_tasks WHERE id = ${taskId}`
  invalidateCache('tasks:all')
  return success({ ok: true })
}
