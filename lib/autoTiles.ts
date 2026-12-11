import sql from '@/lib/db'
import { dayKey } from '@/lib/dailyChecksShared'
import { outstandingDailyItems } from '@/lib/countRules'
import { clearMyDayCache } from '@/lib/myDay'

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
