import sql from '@/lib/db'
import { once } from '@/lib/once'
import { openKeysAll } from '@/lib/flagLaws'
import { getSetting } from '@/lib/shopSettings'
import { rotaRolesFor } from '@/lib/rota'
import { parseViolations } from '@/lib/lawViolations'
import { addPoint, ensurePenalties } from '@/lib/penalties'
import { staffNames } from '@/lib/targets'

// THE SHARE-EACH TARGET. The owner splits a flag's open rows between positions (CEO, Manager, Opener, Closer: the "Share the rows" setting on the flag's card).
// Each Monday morning the open rows of every shared flag are written down. The next Monday, each position's share of those rows (the rows, in the order of their numbers, go to each position in turn)
// is checked: a person holding the position, with any of their share still open, gets the points of the flag's law. The Opener and the Closer are the people the rota named on the Sunday.
// This works for the flags the app reads by their own key (the list's flag key is the law's flag key); the rows are told apart by their number, so it matches what "Mine" shows.
const ensure = once(async () => {
  await ensurePenalties()
  await sql`CREATE TABLE IF NOT EXISTS flag_share_week (week TEXT NOT NULL, flag_key TEXT NOT NULL, row_key TEXT NOT NULL, PRIMARY KEY (week, flag_key, row_key))`.catch(() => {})
  await sql`CREATE TABLE IF NOT EXISTS flag_share_done (week TEXT NOT NULL, flag_key TEXT NOT NULL, PRIMARY KEY (week, flag_key))`.catch(() => {})
})
// "All staff" is every staff member except the CEO and the Managers: each person is their own share ('staff:<name>'). The other positions are one share each.
export async function allStaff(): Promise<string[]> {
  const h = await getSetting<{ ceo: string[]; manager: string[] }>('position_holders', { ceo: ['grony'], manager: ['joe'] })
  return (await staffNames()).filter(n => !(h.ceo ?? []).includes(n) && !(h.manager ?? []).includes(n)).sort()
}
export const slotsOf = (positions: string[], staff: string[]): string[] => positions.flatMap(p => (p === 'staff' ? staff.map(n => `staff:${n}`) : [p]))
export const rowNumber = (k: string): number => { const m = String(k).match(/(\d+)(?!.*\d)/); return m ? Number(m[1]) : NaN }
export const orderRows = (keys: string[]): string[] => [...keys].sort((a, b) => { const x = rowNumber(a), y = rowNumber(b); return Number.isNaN(x) || Number.isNaN(y) ? a.localeCompare(b) : x - y })
const sharedFlags = async (): Promise<{ flagKey: string; positions: string[] }[]> => {
  const shares = await getSetting<Record<string, string[]>>('flag_shares', {}), out = new Map<string, string[]>()
  for (const [k, v] of Object.entries(shares)) { const flagKey = k.split('|')[1]; if (flagKey && (v.length > 1 || v[0] === 'staff')) out.set(flagKey, v) }
  return Array.from(out, ([flagKey, positions]) => ({ flagKey, positions }))
}
const addDays = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }

export async function snapshotFlagShares(day: string) {
  if (new Date(day + 'T12:00:00Z').getUTCDay() !== 1) return
  await ensure()
  const list = await sharedFlags(); if (!list.length) return
  const { keys, ok } = await openKeysAll()
  for (const f of list) {
    if (!ok.has(f.flagKey)) continue
    for (const k of keys[f.flagKey] ?? []) await sql`INSERT INTO flag_share_week (week, flag_key, row_key) VALUES (${day}, ${f.flagKey}, ${k}) ON CONFLICT DO NOTHING`
  }
}
export async function assessFlagShares(day: string) {
  if (new Date(day + 'T12:00:00Z').getUTCDay() !== 1) return
  await ensure()
  const list = await sharedFlags(); if (!list.length) return
  const week = addDays(day, -7), { keys, ok } = await openKeysAll()
  const holders = await getSetting<{ ceo: string[]; manager: string[] }>('position_holders', { ceo: ['grony'], manager: ['joe'] })
  const roles = await rotaRolesFor(addDays(day, -1))
  const staff = await allStaff()
  for (const f of list) {
    if (!ok.has(f.flagKey)) continue
    const [done] = await sql`SELECT 1 FROM flag_share_done WHERE week = ${week} AND flag_key = ${f.flagKey}`; if (done) continue
    const snap = orderRows((await sql`SELECT row_key FROM flag_share_week WHERE week = ${week} AND flag_key = ${f.flagKey}` as unknown as { row_key: string }[]).map(r => r.row_key))
    await sql`INSERT INTO flag_share_done (week, flag_key) VALUES (${week}, ${f.flagKey}) ON CONFLICT DO NOTHING`
    if (!snap.length) continue
    const stillOpen = new Set(keys[f.flagKey] ?? [])
    const [law] = await sql`SELECT id, violations, points, flag_per_week FROM page_laws WHERE law_type = 'flag' AND flag_key = ${f.flagKey} AND status = 'live' LIMIT 1` as unknown as { id: number; violations: string | null; points: number | null; flag_per_week: string | number | null }[]
    if (!law) continue
    if (Number(law.flag_per_week) > 0) continue   // this fix has its own weekly number (flagLaws.assessFlagLawsWeek): not the all-or-nothing share check as well
    const pts = parseViolations(law.violations)[0]?.points ?? law.points ?? 1
    const left: Record<string, number> = {}
    const slots = slotsOf(f.positions, staff); if (!slots.length) continue
    snap.forEach((k, i) => { if (stillOpen.has(k)) { const pos = slots[i % slots.length]; left[pos] = (left[pos] ?? 0) + 1 } })
    for (const pos of slots) {
      const n = left[pos] ?? 0; if (!n) continue
      const who = pos.startsWith('staff:') ? [pos.slice(6)] : pos === 'opener' ? [roles?.opener] : pos === 'closer' ? [roles?.closer] : holders[pos as 'ceo' | 'manager'] ?? []
      for (const staff of who) {
        if (!staff) continue
        await addPoint({ staff, points: pts, lawId: law.id, reason: `${f.flagKey}: ${n} of ${Math.ceil(snap.length / slots.length)} rows of ${pos.startsWith('staff:') ? 'their' : 'the ' + pos + "'s"} share still open for the week of ${week}`, source: 'flaglaw', ref: `flagshare:${law.id}:${week}:${pos}:${staff}`, day, by: 'system' })
      }
    }
  }
}
