import { openKeysAll } from '@/lib/flagLaws'
import sql from '@/lib/db'
import { once } from '@/lib/once'

const ensure = once(async () => { await sql`CREATE TABLE IF NOT EXISTS flag_daily_open (day TEXT NOT NULL, flag_key TEXT NOT NULL, open_n INTEGER NOT NULL, PRIMARY KEY (day, flag_key))`.catch(() => {}) })

// How many items are open on each flag right now (a flag that could not be read this time is left out, never shown as zero).
// Each reading is also kept for the day (the last one wins), so a flag has a record of how many were open each day: the fixed-or-not trend on its law card.
export async function openFlagCounts(): Promise<Record<string, number>> {
  const { keys, ok } = await openKeysAll(), out: Record<string, number> = {}
  for (const k of ok) out[k] = keys[k]?.length ?? 0
  try {
    await ensure()
    const day = new Date().toISOString().slice(0, 10), ks = Object.keys(out)
    if (ks.length) await sql`INSERT INTO flag_daily_open (day, flag_key, open_n) SELECT ${day}, k, n FROM unnest(${ks}::text[], ${ks.map(k => out[k])}::int[]) AS t(k, n) ON CONFLICT (day, flag_key) DO UPDATE SET open_n = EXCLUDED.open_n`
  } catch { /* the record is a bonus; the counts are what matter */ }
  return out
}
