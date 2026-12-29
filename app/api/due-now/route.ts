import { requireAuth, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { actorKey } from '@/lib/clockState'
import { myDay } from '@/lib/myDay'
import { ensurePropertyTaskCols } from '@/lib/propertyTasks'

// My property tasks for today whose reminder time has come (due_time less remind_min; -1 is no reminder). Their ids are negative, so they never clash with a checklist tile's.
async function propertyDue(me: string) {
  try {
    await ensurePropertyTaskCols()
    const d = new Date(), now = d.getUTCHours() * 60 + d.getUTCMinutes()
    const rows = await sql`SELECT c.id, c.title, c.vendor, c.due_time, COALESCE(c.remind_min, 0) AS rem, COALESCE(NULLIF(TRIM(e.description), ''), p.name) AS prop FROM custom_tasks c JOIN properties p ON p.id = c.property_id LEFT JOIN expenses e ON e.id = p.expense_id
      WHERE LOWER(c.assigned_to) = ${me} AND NOT COALESCE(c.done, false) AND c.due_time IS NOT NULL AND substr(c.due_date::text, 1, 10) = ${d.toISOString().slice(0, 10)}` as unknown as { id: number; title: string; vendor: string | null; due_time: string; rem: number; prop: string }[]
    return rows.filter(r => r.rem >= 0 && now >= Number(r.due_time.slice(0, 2)) * 60 + Number(r.due_time.slice(3, 5)) - r.rem)
      .map(r => ({ id: -r.id, title: `${r.prop}: ${r.title}${r.vendor ? ` (${r.vendor})` : ''}`, time: r.due_time, kind: 'property' }))
  } catch { return [] }
}

// GET -- the signed-in person's checklist tasks that are due now or overdue (the same list as their Waiting for team view), with each tile's kind, for the "It's time for..." prompt.
export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const me = actorKey(session.user as never)
    const items = await myDay(me, session.user, {})
    const due = items.filter(i => /^task-\d+$/.test(i.key)).map(i => ({ id: Number(i.key.slice(5)), title: i.title, time: i.time ?? null }))
    const props = await propertyDue(me)
    if (!due.length) return success({ due: props })
    const kinds = await sql`SELECT id, kind FROM daily_check_tiles WHERE id = ANY(${due.map(d => d.id)})` as unknown as { id: number; kind: string }[]
    const k = new Map(kinds.map(r => [Number(r.id), String(r.kind)]))
    return success({ due: [...props, ...due.map(d => ({ ...d, kind: k.get(d.id) ?? 'tap' }))] })
  } catch (e) { return handleError('due now', e) }
}
