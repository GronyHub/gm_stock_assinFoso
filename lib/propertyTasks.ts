import sql from '@/lib/db'
import { ensurePropertyChecks } from '@/lib/propertyChecks'

// A one-off task for one property (23 Dec 2026), for example "Call Dela to fix the large format, Friday 2pm". It is a row of custom_tasks with property_id (and due_time).
// Setting it and finishing it are both written to the property's history, so the history shows what was arranged and what was done.
const dayWords = (d: string | null, t: string | null) => `${d ? String(d).slice(0, 10) : 'no date'}${t ? ` ${t}` : ''}`

export async function recordTaskSet(propertyId: number, title: string, who: string | null, due: string | null, time: string | null, by: string) {
  try {
    await ensurePropertyChecks()
    await sql`INSERT INTO property_events (property_id, kind, note, by) VALUES (${propertyId}, 'task', ${`Task set${who ? ` for ${who}` : ''}, due ${dayWords(due, time)}: ${title}`.slice(0, 1000)}, ${by})`
  } catch { /* the task itself is saved; the history line is a bonus */ }
}

export async function recordTaskDone(taskId: number, by: string) {
  try {
    const [t] = await sql`SELECT title, property_id FROM custom_tasks WHERE id = ${taskId}` as unknown as { title: string; property_id: number | null }[]
    if (!t?.property_id) return
    await ensurePropertyChecks()
    await sql`INSERT INTO property_events (property_id, kind, note, by) VALUES (${t.property_id}, 'task_done', ${`Task done: ${t.title}`.slice(0, 1000)}, ${by})`
  } catch { /* leave out */ }
}
