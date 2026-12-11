import sql from '@/lib/db'
import { dayKey } from '@/lib/dailyChecksShared'
import { outstandingDailyItems } from '@/lib/countRules'
import { clearMyDayCache } from '@/lib/myDay'
import { getSetting } from '@/lib/shopSettings'
import { openKeysAll } from '@/lib/flagLaws'

// A scheduled task whose "How staff prove it" is "The app checks it: the Daily items are all counted" has nobody to tick it: the app marks it done the moment every item whose Count every is
// Daily has been counted today. The tick on its tile is refused while items are left. Exemptions are settings: an item's own Count every (or "not counted"), the task's days, and who it is for.
export const DAILY_COUNTS_PROOF = 'daily_counts'

export async function dailyCountTileIds(): Promise<number[]> {
  const rows = await sql`SELECT t.id FROM page_laws l JOIN daily_check_tiles t ON t.id = l.tile_id WHERE l.proof = ${DAILY_COUNTS_PROOF} AND l.status = 'live' AND t.active` as unknown as { id: number }[]
  return rows.map(r => Number(r.id))
}
// Mark today's tile done by "the app" when nothing is left to count. Cheap when no such task exists.
export async function syncDailyCountTiles(): Promise<{ left: string[]; tiles: number[] }> {
  const tiles = await dailyCountTileIds().catch(() => [] as number[])
  if (!tiles.length) return { left: [], tiles }
  const left = (await outstandingDailyItems().catch(() => [])).map((i: { item_name?: unknown }) => String(i.item_name))
  if (left.length === 0) {
    const day = dayKey()
    for (const id of tiles) {
      const [have] = await sql`SELECT 1 FROM daily_check_events WHERE tile_id = ${id} AND day = ${day} AND value = 'Done' LIMIT 1`
      if (!have) { await sql`INSERT INTO daily_check_events (tile_id, day, value, note, extra, recorded_by) VALUES (${id}, ${day}, 'Done', ${'All the Daily items were counted'}, ${JSON.stringify({ auto: true })}::jsonb, 'the app')`; clearMyDayCache() }
    }
  }
  return { left, tiles }
}

// A scheduled task can be tied to the rows of a fix task (setting task_activity: { "<lawId>": { key, done: 'cleared' | 'n', n } }). Tapping the task opens those rows; the app marks the task done when
// every row is cleared ('cleared'), or when at least n rows were cleared today ('n'). The rows open at the first look of the day are kept (flag_law_snap, the same tables the fix-task daily number uses).
export type Activity = { key: string; done: 'cleared' | 'n'; n?: number }
export const activitySettings = async () => getSetting<Record<string, Activity>>('task_activity', {})
export async function syncActivityTiles(): Promise<number[]> {
  const acts = await activitySettings(), ids = Object.keys(acts).map(Number).filter(Number.isInteger)
  if (!ids.length) return []
  const rows = await sql`SELECT l.id, t.id AS tile_id FROM page_laws l JOIN daily_check_tiles t ON t.id = l.tile_id WHERE l.id = ANY(${ids}) AND l.status = 'live' AND t.active` as unknown as { id: number; tile_id: number }[]
  if (!rows.length) return []
  await sql`CREATE TABLE IF NOT EXISTS flag_law_quota (day TEXT NOT NULL, law_id INTEGER NOT NULL, start_n INTEGER NOT NULL, fixed INTEGER, assessed_at TIMESTAMPTZ, PRIMARY KEY (day, law_id))`.catch(() => {})
  await sql`CREATE TABLE IF NOT EXISTS flag_law_snap (day TEXT NOT NULL, law_id INTEGER NOT NULL, key TEXT NOT NULL, PRIMARY KEY (day, law_id, key))`.catch(() => {})
  const day = dayKey(), open = await openKeysAll().catch(() => null)
  const tiles: number[] = []
  for (const r of rows) {
    tiles.push(r.tile_id)
    const a = acts[String(r.id)]
    if (!open || !open.ok.has(a.key)) continue
    const list = open.keys[a.key] ?? [], now = new Set(list)
    let [q] = await sql`SELECT start_n FROM flag_law_quota WHERE day = ${day} AND law_id = ${r.id}`.catch(() => [undefined as unknown as { start_n: number }])
    if (!q) {
      await sql`INSERT INTO flag_law_quota (day, law_id, start_n) VALUES (${day}, ${r.id}, ${list.length}) ON CONFLICT DO NOTHING`.catch(() => {})
      for (const k of list) await sql`INSERT INTO flag_law_snap (day, law_id, key) VALUES (${day}, ${r.id}, ${k}) ON CONFLICT DO NOTHING`.catch(() => {})
      q = { start_n: list.length }
    }
    const snap = (await sql`SELECT key FROM flag_law_snap WHERE day = ${day} AND law_id = ${r.id}`.catch(() => [])) as unknown as { key: unknown }[]
    const before = snap.map(x => String(x.key))
    const fixed = before.filter(k => !now.has(k)).length
    const done = a.done === 'n' ? fixed >= Math.min(Number(a.n) || 1, Number(q.start_n)) : list.length === 0
    if (done) {
      const [have] = await sql`SELECT 1 FROM daily_check_events WHERE tile_id = ${r.tile_id} AND day = ${day} AND value = 'Done' LIMIT 1`
      if (!have) { await sql`INSERT INTO daily_check_events (tile_id, day, value, note, extra, recorded_by) VALUES (${r.tile_id}, ${day}, 'Done', ${a.done === 'n' ? `${fixed} rows cleared today` : 'Every row is cleared'}, ${JSON.stringify({ auto: true })}::jsonb, 'the app')`; clearMyDayCache() }
    }
  }
  return tiles
}
