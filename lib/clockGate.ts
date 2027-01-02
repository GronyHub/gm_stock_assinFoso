import { assignmentList } from '@/lib/assignment'
import sql from '@/lib/db'
import { getSetting } from '@/lib/shopSettings'
import { appliesOn, addDays, dayKey } from '@/lib/dailyChecksShared'
import { isManagerName } from '@/lib/signers'

// A SCHEDULED TASK THAT HOLDS BACK THE CLOCK-IN. The owner sets it on the task ("If it is not done"): setting clock_gate, { "<lawId>": "missed" | "before" }.
//   before   the task must be ticked today before the person can clock in (the Opener's morning task, for example);
//   missed   if the task's last working day was missed, the person cannot clock in until it is ticked today.
// A person held back by a task may tick that task without being clocked in (otherwise nobody could ever clear it). The Managers and the owner are never held back.
export type GateMode = 'missed' | 'before'
export type Gated = { lawId: number; tileId: number; label: string; mode: GateMode }
export const gateSettings = async () => getSetting<Record<string, GateMode>>('clock_gate', {})

export async function pendingGates(who0: string, isFirst: boolean): Promise<Gated[]> {
  const who = who0.toLowerCase()
  if (!who || isManagerName(who)) return []
  const gates = await gateSettings(), ids = Object.keys(gates).map(Number).filter(Number.isInteger)
  if (!ids.length) return []
  const rows = await sql`SELECT l.id, COALESCE(NULLIF(l.title, ''), l.text) AS label, t.id AS tile_id, t.days, t.frequency, t.assignment
    FROM page_laws l JOIN daily_check_tiles t ON t.id = l.tile_id WHERE l.id = ANY(${ids}) AND l.status = 'live' AND t.active` as unknown as { id: number; label: string; tile_id: number; days: string | null; frequency: string; assignment: string }[]
  if (!rows.length) return []
  const today = dayKey()
  { const at = await import('@/lib/autoTiles'); await at.syncDailyCountTiles().catch(() => null); await at.syncActivityTiles().catch(() => null) }
  const ev = await sql`SELECT tile_id, day::text AS day, LOWER(recorded_by) AS who FROM daily_check_events WHERE tile_id = ANY(${rows.map(r => r.tile_id)}) AND value = 'Done' AND day >= ${addDays(today, -14)}` as unknown as { tile_id: number; day: string; who: string | null }[]
  const done = new Set(ev.map(e => `${e.tile_id}|${e.day.slice(0, 10)}`))
  // (2 Jan 2027) a task with several people or roles is done for this person only by their own tick
  const doneBy = new Set(ev.map(e => `${e.tile_id}|${e.day.slice(0, 10)}|${String(e.who ?? '')}`))
  const doneFor = (tile: number, day: string, multi: boolean) => (multi ? doneBy.has(`${tile}|${day}|${who}`) : done.has(`${tile}|${day}`))
  const out: Gated[] = []
  for (const r of rows) {
    if (r.frequency !== 'daily' || ['managers', 'all', 'ceo', 'closer'].includes(r.assignment)) continue
    if (assignmentList(r.assignment).every(x => x === 'opener') && !isFirst) continue
    const tokens = assignmentList(r.assignment), multi = tokens.length > 1
    if (multi && !tokens.some(x => x === 'staff' || x === 'everyone' || (x.startsWith('person:') && x.slice(7) === who) || (x === 'opener' && isFirst))) continue
    if (!multi && r.assignment.startsWith('person:') && r.assignment.slice(7) !== who) continue
    if (!appliesOn(r, today) || doneFor(r.tile_id, today, multi)) continue
    const mode = gates[String(r.id)]
    if (mode === 'missed') {
      let prev: string | null = null
      for (let i = 1; i <= 7 && !prev; i++) { const d = addDays(today, -i); if (new Date(d + 'T12:00:00Z').getUTCDay() !== 0 && appliesOn(r, d)) prev = d }
      if (!prev || doneFor(r.tile_id, prev, multi)) continue
    }
    out.push({ lawId: r.id, tileId: r.tile_id, label: String(r.label).slice(0, 90), mode })
  }
  return out
}
export async function clockGateMessage(who: string, isFirst: boolean): Promise<string | null> {
  const g = await pendingGates(who, isFirst); if (!g.length) return null
  return `Do ${g.length === 1 ? 'this' : 'these'} first, then clock in: ${g.map(x => `"${x.label}"`).join('; ')}. Open Me and tick ${g.length === 1 ? 'it' : 'them'}.`
}
// May this person tick this tile without being clocked in? Only a task that is holding their clock-in back.
export async function canTickBeforeClockIn(who: string, tileId: number): Promise<boolean> {
  if (!tileId) return false
  const first = (await sql`SELECT 1 FROM staff_times WHERE work_date = ${dayKey()} AND actual_in IS NOT NULL AND staff_name <> '__shop_open__' LIMIT 1`).length === 0
  return (await pendingGates(who, first)).some(g => g.tileId === tileId)
}
