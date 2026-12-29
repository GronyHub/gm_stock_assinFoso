import sql from '@/lib/db'
import { once } from '@/lib/once'
import { ensurePropertyChecks } from '@/lib/propertyChecks'

// One-off tasks for one property (24 Dec 2026), for example "Call Dela to fix the large format, Friday 2pm" or "Take the amplifier to the repairer".
// Each is a row of custom_tasks with property_id. Setting, changing, finishing and removing one is written to the property's history.
//  - remind_min: minutes before due_time that the "It's time for ..." card shows (null or 0 = at the time, -1 = no reminder)
//  - vendor: who it is with (a vendor or a repairer)
//  - after_done: 'away' = finishing it means the property has left the shop: it is marked Away and a task to bring it back is made (for back_on, or 7 days later);
//                'back' = finishing it means the property is back: it is marked Available again.
export const ensurePropertyTaskCols = once(async () => {
  await sql`ALTER TABLE custom_tasks ADD COLUMN IF NOT EXISTS property_id INTEGER, ADD COLUMN IF NOT EXISTS due_time TEXT, ADD COLUMN IF NOT EXISTS remind_min INTEGER,
    ADD COLUMN IF NOT EXISTS vendor TEXT, ADD COLUMN IF NOT EXISTS after_done TEXT, ADD COLUMN IF NOT EXISTS back_on DATE`.catch(() => {})
})
const BACK_DAYS = 7
export const plusDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)

export async function propertyEvent(propertyId: number, kind: string, note: string, by: string) {
  try { await ensurePropertyChecks(); await sql`INSERT INTO property_events (property_id, kind, note, by) VALUES (${propertyId}, ${kind}, ${note.slice(0, 1000)}, ${by})` }
  catch (e) { console.error('property history write failed', e) }
}

// Called once, when a task goes from open to done (from any screen). Does nothing for a task that is not about a property.
export async function finishPropertyTask(taskId: number, by: string) {
  await ensurePropertyTaskCols()
  const [t] = await sql`SELECT title, property_id, vendor, after_done, substr(back_on::text, 1, 10) AS back_on, assigned_to FROM custom_tasks WHERE id = ${taskId}` as unknown as { title: string; property_id: number | null; vendor: string | null; after_done: string | null; back_on: string | null; assigned_to: string | null }[]
  if (!t?.property_id) return
  const pid = t.property_id, withWho = t.vendor ? ` (${t.vendor})` : ''
  await propertyEvent(pid, 'task_done', `${t.title}${withWho}`, by)
  if (t.after_done === 'away') {
    await sql`UPDATE properties SET availability = 'not_available', property_status = 'not_at_shop', not_available_reason = ${t.vendor ? `With ${t.vendor}` : 'Taken out, to come back'}, avail_checked_at = now(), updated_at = now() WHERE id = ${pid}`
    await propertyEvent(pid, 'change', `Away: ${t.vendor ? `with ${t.vendor}` : 'taken out, to come back'}`, by)
    const [open] = await sql`SELECT 1 FROM custom_tasks WHERE property_id = ${pid} AND after_done = 'back' AND NOT COALESCE(done, false) LIMIT 1`
    if (!open) {
      const due = t.back_on ?? plusDays(BACK_DAYS), title = t.vendor ? `Bring it back from ${t.vendor}` : 'Bring it back to the shop'
      await sql`INSERT INTO custom_tasks (title, due_date, submenu, assigned_to, task_type, created_by, property_id, vendor, after_done) VALUES (${title}, ${due}, 'Properties', ${t.assigned_to}, 'Property task', ${by}, ${pid}, ${t.vendor}, 'back')`
      await propertyEvent(pid, 'task', `${title}, due ${due}`, by)
    }
  } else if (t.after_done === 'back') {
    await sql`UPDATE properties SET availability = 'available', property_status = 'at_shop', not_available_reason = NULL, avail_checked_at = now(), updated_at = now() WHERE id = ${pid}`
    await propertyEvent(pid, 'change', 'Back at the shop: Available', by)
  }
}
