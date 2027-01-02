import { assignmentList } from '@/lib/assignment'
import sql from '@/lib/db'
import { getSetting } from '@/lib/shopSettings'
import { dayKey } from '@/lib/dailyChecksShared'
import { isManagerName } from '@/lib/signers'
import { getClockState } from '@/lib/clockState'

// A task that must be done within N hours of the person clocking in (setting task_within, chosen in the task's Deadline sheet): { "<lawId>": { hours, block } }.
// With block on, once clock-in + N hours has passed and today's tick is missing, the app is covered for that person until it is done (components/AppBlock.tsx).
// The phone cover only: the server does not refuse anything else yet. The CEO and the Managers are never blocked.
export type Blocked = { lawId: number; tileId: number; label: string; kind: string; dueMin: number; hours: number }
const DOW = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
export async function blockedFor(who0: string): Promise<Blocked[]> {
  const who = who0.toLowerCase()
  if (!who || isManagerName(who)) return []
  const all = await getSetting<Record<string, { hours: number; block: boolean }>>('task_within', {})
  const ids = Object.entries(all).filter(([, v]) => v.block && v.hours > 0).map(([k]) => Number(k)).filter(Number.isInteger)
  if (!ids.length) return []
  const today = dayKey(), clock = await getClockState(today), cin = clock.ins[who]
  if (cin == null) return []   // not clocked in today: nothing to count from
  const now = new Date(), nowMin = now.getUTCHours() * 60 + now.getUTCMinutes(), dow = DOW[now.getUTCDay()]
  const laws = await sql`SELECT l.id, COALESCE(NULLIF(l.title, ''), l.text) AS label, l.tile_id, l.assignment, l.days, l.frequency, t.kind
    FROM page_laws l JOIN daily_check_tiles t ON t.id = l.tile_id
    WHERE l.id = ANY(${ids}) AND l.status = 'live' AND l.law_type = 'recurring'` as unknown as { id: number; label: string; tile_id: number; assignment: string | null; days: string | null; frequency: string | null; kind: string }[]
  const out: Blocked[] = []
  for (const l of laws) {
    if (l.frequency === 'monthly') continue
    if (l.days && !l.days.split(',').includes(dow)) continue
    const a = l.assignment ?? ''
    const mine = assignmentList(a).some(x => x.startsWith('person:') ? x.slice(7).toLowerCase() === who : x === 'opener' ? clock.opener === who : x === 'staff' || x === 'everyone')
    if (!mine) continue
    const hours = all[String(l.id)].hours, due = cin + Math.round(hours * 60)
    if (nowMin <= due) continue
    const [done] = await sql`SELECT 1 FROM daily_check_events WHERE tile_id = ${l.tile_id} AND day = ${today} AND value = 'Done' LIMIT 1`
    if (done) continue
    out.push({ lawId: l.id, tileId: l.tile_id, label: String(l.label).slice(0, 120), kind: l.kind, dueMin: due, hours })
  }
  return out
}
