import { NextRequest } from 'next/server'
import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { actorKey } from '@/lib/clockState'
import { isOwnerLevel } from '@/lib/roles'
import { isManagerName } from '@/lib/signers'
import { invalidateCache } from '@/lib/cacheStore'
import { clearMyDayCache } from '@/lib/myDay'
import { getSetting } from '@/lib/shopSettings'
import { DEFAULT_LEAVE_OUT, isLeftOut } from '@/lib/propertyLeaveOut'
import { ensurePropertyTaskCols, finishPropertyTask, propertyEvent } from '@/lib/propertyTasks'

type T = { id: number; title: string; property_id: number; assigned_to: string | null; created_by: string | null; done: boolean; due: string | null; due_time: string | null; notes: string | null; remind_min: number | null; vendor: string | null; after_done: string | null; back_on: string | null }
const cap = (n: string) => n.charAt(0).toUpperCase() + n.slice(1)
const dayOk = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)
const timeOk = (v: unknown) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null)
const people = async () => (await sql`SELECT LOWER(username) AS u FROM app_users WHERE active IS NOT FALSE AND role <> 'children_manager' ORDER BY 1`).map(r => String(r.u))
const saved = () => { invalidateCache('tasks:all'); clearMyDayCache() }

// GET ?property=ID: its open tasks (without an id: every property's, for the To do table), and the choices for the form (the active logins, and the vendors' names).
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensurePropertyTaskCols()
    const id = Number(req.nextUrl.searchParams.get('property')) || 0, me = actorKey(session.user as never), mgr = isOwnerLevel(session.user as never) || isManagerName(me)
    const rows = await sql`SELECT c.id, c.property_id, COALESCE(NULLIF(TRIM(e.description), ''), p.name) AS prop, c.title, c.notes, LOWER(c.assigned_to) AS assigned_to, LOWER(c.created_by) AS created_by, substr(c.due_date::text, 1, 10) AS due, c.due_time, c.remind_min, c.vendor, c.after_done, substr(c.back_on::text, 1, 10) AS back_on
      FROM custom_tasks c JOIN properties p ON p.id = c.property_id LEFT JOIN expenses e ON e.id = p.expense_id WHERE (${id} = 0 OR c.property_id = ${id}) AND NOT COALESCE(c.done, false) ORDER BY c.due_date NULLS LAST, c.due_time NULLS LAST, c.id`
    const vendors = (await sql`SELECT DISTINCT display_name AS n FROM vendors WHERE display_name IS NOT NULL ORDER BY 1`).map(r => String(r.n))
    const lo = await getSetting('property_leave_out', DEFAULT_LEAVE_OUT)
    return success({ tasks: rows.map(r => ({ ...r, canEdit: mgr || r.created_by === me, canTick: mgr || r.assigned_to === me })), staff: await people(), vendors,
      ...(id ? {} : { properties: (await sql`SELECT p.id, COALESCE(NULLIF(TRIM(e.description), ''), p.name) AS name, p.stock_use, p.keep_in_list, COALESCE(gi.cf_group, gn.cf_group) AS item_group FROM properties p LEFT JOIN expenses e ON e.id = p.expense_id
      LEFT JOIN items gi ON gi.id = p.item_id
      LEFT JOIN LATERAL (SELECT cf_group FROM items WHERE p.item_id IS NULL AND cf_group IS NOT NULL AND LOWER(TRIM(canonical_name)) = LOWER(TRIM(COALESCE(NULLIF(TRIM(e.description), ''), p.name))) LIMIT 1) gn ON true ORDER BY 2`).filter(r => !isLeftOut(r as never, lo)).map(r => ({ id: r.id, name: r.name })) }) })
  } catch (e) { return handleError('property-tasks GET', e) }
}

// What the form sends, checked. Returns a message when something is wrong.
async function clean(b: Record<string, unknown>) {
  const title = String(b.title ?? '').trim().slice(0, 200), who = String(b.who ?? '').toLowerCase()
  if (title.length < 3) return 'Write what to do.'
  if (!(await people()).includes(who)) return 'Choose who does it.'
  const day = dayOk(b.day), time = timeOk(b.time), rem = Number(b.remind)
  if (!day) return 'Choose the day.'
  const after = b.after === 'away' || b.after === 'back' ? b.after : null
  return { title, who, day, time, remind: [-1, 0, 15, 30, 60, 120].includes(rem) ? rem : 0, notes: String(b.notes ?? '').trim().slice(0, 1000) || null, vendor: String(b.vendor ?? '').trim().slice(0, 120) || null, after, back: after === 'away' ? dayOk(b.back) : null }
}
const words = (c: { title: string; who: string; day: string; time: string | null; vendor: string | null }) => `${c.title}${c.vendor ? ` (${c.vendor})` : ''}, for ${cap(c.who)}, due ${c.day}${c.time ? ` at ${c.time}` : ''}`
// The person given the task is told on their phone (someone did it, so it is a push, not a reminder). Never about your own.
async function tell(who: string, me: string, prop: string, c: { title: string; day: string; time: string | null }) {
  if (who === me) return
  void (await import('@/lib/checklistAlerts')).pushToUsers([who], 'A task for you', `${cap(me)}: ${prop}: ${c.title}, ${c.day}${c.time ? ` at ${c.time}` : ''}.`)
}
const propName = async (id: number) => { const [p] = await sql`SELECT COALESCE(NULLIF(TRIM(e.description), ''), p.name) AS name FROM properties p LEFT JOIN expenses e ON e.id = p.expense_id WHERE p.id = ${id}`; return p ? String(p.name) : null }

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensurePropertyTaskCols()
    const b = await req.json().catch(() => ({})), me = actorKey(session.user as never), pid = Number(b.property)
    const name = pid ? await propName(pid) : null
    if (!name) return badRequest('That property was not found.')
    const c = await clean(b)
    if (typeof c === 'string') return badRequest(c)
    const [row] = await sql`INSERT INTO custom_tasks (title, notes, due_date, due_time, remind_min, submenu, assigned_to, task_type, created_by, property_id, vendor, after_done, back_on)
      VALUES (${c.title}, ${c.notes}, ${c.day}, ${c.time}, ${c.remind}, 'Properties', ${c.who}, 'Property task', ${me}, ${pid}, ${c.vendor}, ${c.after}, ${c.back}) RETURNING id`
    await propertyEvent(pid, 'task', words(c), me)
    await tell(c.who, me, name, c)
    saved()
    return success({ id: row.id })
  } catch (e) { return handleError('property-tasks POST', e) }
}

const find = async (id: number) => (await sql`SELECT id, title, property_id, LOWER(assigned_to) AS assigned_to, LOWER(created_by) AS created_by, COALESCE(done, false) AS done, substr(due_date::text, 1, 10) AS due, due_time, notes, remind_min, vendor, after_done, substr(back_on::text, 1, 10) AS back_on FROM custom_tasks WHERE id = ${id} AND property_id IS NOT NULL` as unknown as T[])[0]

// PATCH { id, done: true } ticks it (the person it is for, or a manager). PATCH { id, ...the fields to change } changes it (whoever made it, or a manager).
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensurePropertyTaskCols()
    const b = await req.json().catch(() => ({})), me = actorKey(session.user as never), mgr = isOwnerLevel(session.user as never) || isManagerName(me)
    const t = await find(Number(b.id))
    if (!t) return badRequest('That task was not found.')
    if (b.done === true) {
      if (!mgr && t.assigned_to !== me) return badRequest('Only the person it is for, or a manager, can tick it.')
      const r = await sql`UPDATE custom_tasks SET done = true, completed_at = now(), completed_by = ${me} WHERE id = ${t.id} AND NOT COALESCE(done, false) RETURNING id`
      if (r.length) await finishPropertyTask(t.id, me)
    } else {
      if (!mgr && t.created_by !== me) return badRequest('Only the person who made it, or a manager, can change it.')
      // Only what was sent changes: a cell of the To do table sends one field.
      const c = await clean({ title: t.title, who: t.assigned_to, day: t.due, time: t.due_time, remind: t.remind_min ?? 0, vendor: t.vendor, after: t.after_done, back: t.back_on, notes: t.notes, ...b })
      if (typeof c === 'string') return badRequest(c)
      await sql`UPDATE custom_tasks SET title = ${c.title}, notes = ${c.notes}, due_date = ${c.day}, due_time = ${c.time}, remind_min = ${c.remind}, assigned_to = ${c.who}, vendor = ${c.vendor}, after_done = ${c.after}, back_on = ${c.back} WHERE id = ${t.id}`
      await propertyEvent(t.property_id, 'task', `Changed: ${words(c)}`, me)
      if (c.who !== t.assigned_to || c.day !== t.due || c.time !== t.due_time) await tell(c.who, me, (await propName(t.property_id)) ?? 'Property', c)
    }
    saved()
    return success({ ok: true })
  } catch (e) { return handleError('property-tasks PATCH', e) }
}

export async function DELETE(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensurePropertyTaskCols()
    const me = actorKey(session.user as never), t = await find(Number(req.nextUrl.searchParams.get('id')))
    if (!t) return badRequest('That task was not found.')
    if (!(isOwnerLevel(session.user as never) || isManagerName(me)) && t.created_by !== me) return badRequest('Only the person who made it, or a manager, can delete it.')
    await sql`DELETE FROM custom_tasks WHERE id = ${t.id}`
    await propertyEvent(t.property_id, 'task', `Removed: ${t.title}`, me)
    saved()
    return success({ ok: true })
  } catch (e) { return handleError('property-tasks DELETE', e) }
}
