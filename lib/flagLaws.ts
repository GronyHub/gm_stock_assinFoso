import sql from '@/lib/db'
import { FLAGS, ITEM_FIXES } from '@/lib/flagRegistry'
import { parseViolations } from '@/lib/lawViolations'
import { addPoint, ensurePenalties } from '@/lib/penalties'
import { keyOf, managerWorked, FLAG_MANAGER } from '@/lib/flagQuota'
import { getSetting, setSetting } from '@/lib/shopSettings'

// THE OPEN ITEMS BEHIND EVERY FLAG, as stable keys (an item id, a receipt, a day...). `ok` lists the flags whose source could be read this time:
// some sources need a signed-in request, so in a background job they are left out (never counted as "nothing open").
function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length, dp: number[] = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) { let prev = dp[0]; dp[0] = i; for (let j = 1; j <= n; j++) { const t = dp[j]; dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]); prev = t } }
  return dp[n]
}
export type OpenKeys = { keys: Record<string, string[]>; ok: Set<string> }
let cache: { at: number; data: OpenKeys } | null = null
const asArr = async (res: Response) => { if (!res.ok) throw new Error(`status ${res.status}`); const j = await res.json(); return Array.isArray(j) ? j : [] }

export async function openKeysAll(): Promise<OpenKeys> {
  if (cache && Date.now() - cache.at < 2 * 60 * 1000) return cache.data
  const keys: Record<string, string[]> = {}, ok = new Set<string>()
  const put = (k: string, list: string[]) => { keys[k] = list; ok.add(k) }
  try { put('neg_soh', (await sql`SELECT s.item_id AS id FROM item_stock_summary s JOIN active_items i ON i.id = s.item_id WHERE s.calculated_soh < 0 AND COALESCE(i.product_type, 'goods') <> 'service'`).map(r => `neg:${r.id}`)) } catch { /* left out */ }
  try { put('no_sp', (await sql`SELECT id FROM active_items WHERE COALESCE(selling_rate, 0) = 0`).map(r => `sp:${r.id}`)) } catch { /* left out */ }
  try { put('no_cp', (await sql`SELECT id FROM active_items WHERE COALESCE(product_type, 'goods') <> 'service' AND COALESCE(purchase_rate, 0) = 0`).map(r => `cp:${r.id}`)) } catch { /* left out */ }
  try {
    const lists = await (await (await import('@/app/api/flags/route')).GET()).json() as Record<string, unknown>
    for (const f of FLAGS) if (f.list.startsWith('flags:')) { const name = f.list.slice(6), v = lists[name]; if (Array.isArray(v)) put(f.key, v.map(e => keyOf(name, e))) }
  } catch (e) { console.error('flag lists failed:', e instanceof Error ? e.message : String(e)) }
  try {
    const d = await asArr(await (await import('@/app/api/stock/daily/route')).GET()), o = await asArr(await (await import('@/app/api/stock/overdue/route')).GET())
    put('to_count', [...d, ...o].map(e => keyOf('count', e)))
  } catch { /* left out */ }
  // The ones read from routes that need a signed-in request.
  const route = async (load: () => Promise<{ GET: () => Promise<Response> }>, key: string, pick?: (rows: unknown[]) => unknown[]) => {
    try { const rows = await asArr(await (await load()).GET()); put(key, (pick ? pick(rows) : rows).map(e => keyOf(key, e))) } catch { /* left out */ }
  }
  const pending = (rows: unknown[]) => rows.filter(r => !(r as { confirmed?: boolean }).confirmed)
  await route(() => import('@/app/api/aliases/unresolved/route'), 'alias_prezoho_sales', pending)
  await route(() => import('@/app/api/aliases/unresolved-bills/route'), 'alias_prezoho_bills', pending)
  await route(() => import('@/app/api/aliases/unresolved-receipts/route'), 'alias_prezoho_receipts', pending)
  await route(() => import('@/app/api/aliases/audit/route'), 'alias_flagged')
  await route(() => import('@/app/api/aliases/ambiguous/route'), 'alias_ambiguous')
  await route(() => import('@/app/api/aliases/leaks/route'), 'alias_name_conflicts')
  // The loss summary (one row per item) gives three flags: service violations, empty rows and net gains (net losses are information, not a flag law).
  try {
    type L = { item_id?: number; product_type?: string; cnt?: number; gmc?: number; bl?: number; lgAmt?: number; emptyRowCount?: number }
    const rows = await asArr(await (await import('@/app/api/losses/summary/route')).GET()) as L[]
    const ids = (f: (r: L) => boolean, p: string) => rows.filter(f).map(r => `${p}:${r.item_id}`)
    put('service_violation', ids(r => r.product_type === 'service' && (Number(r.cnt) !== 0 || Number(r.gmc) !== 0 || Number(r.bl) !== 0), 'svc'))
    put('empty_row', ids(r => Number(r.emptyRowCount ?? 0) > 0, 'er'))
    put('net_gain', ids(r => Number(r.lgAmt ?? 0) < -0.005, 'ng'))
  } catch { /* left out */ }
  // Expenses: the same five checks the Expenses tab makes.
  try {
    const { NextRequest } = await import('next/server')
    type E = { id?: number; expense_account: string; description: string | null; vendor_name: string | null; is_property?: boolean; availability?: string; location?: string | null; is_related_expense?: boolean }
    const ex = await asArr(await (await import('@/app/api/expenses/route')).GET(new NextRequest('http://localhost/api/expenses'))) as E[]
    const accts = Array.from(new Set(ex.map(e => e.expense_account).filter(Boolean))), similar = new Set<string>()
    for (let i = 0; i < accts.length; i++) for (let j = i + 1; j < accts.length; j++) {
      const a = accts[i].toLowerCase(), b = accts[j].toLowerCase()
      if (a !== b && levenshtein(a, b) <= 2) { similar.add(accts[i]); similar.add(accts[j]) }
    }
    const ek = (f: (e: E) => boolean, p: string) => ex.filter(f).map(e => `${p}:${e.id}`)
    put('exp_similar', ek(e => similar.has(e.expense_account), 'xs'))
    put('exp_bundled', ek(e => !!e.description && /[,&]|\band\b|\betc\b/i.test(e.description), 'xb'))
    put('exp_no_vendor', ek(e => !e.vendor_name, 'xv'))
    put('exp_property_no_location', ek(e => !!e.is_property && e.availability === 'available' && !e.location, 'xp'))
    put('exp_delivery_unresolved', ek(e => (/delivery/i.test(e.expense_account) || /delivery/i.test(e.description ?? '')) && !e.is_related_expense, 'xd'))
  } catch { /* left out */ }
  try {
    type C = { id?: number; location?: string | null; phone?: string | null; email?: string | null; whatsapp_group_added?: boolean }
    const cs = await asArr(await (await import('@/app/api/customers/route')).GET()) as C[], out: string[] = []
    for (const c of cs) { if (!c.location) out.push(`cl:${c.id}`); if (!c.phone) out.push(`cp:${c.id}`); if (!c.email) out.push(`ce:${c.id}`); if (!c.whatsapp_group_added) out.push(`cw:${c.id}`) }
    put('cust_missing', out)
  } catch { /* left out */ }
  try {
    const vs = await asArr(await (await import('@/app/api/vendors/route')).GET()) as { id?: number; phone?: string | null; location?: string | null }[]
    put('vend_missing', vs.filter(v => !v.phone || !v.location).map(v => `v:${v.id}`))
  } catch { /* left out */ }
  try { put('nophoto', (await sql`SELECT id FROM active_items WHERE COALESCE(image_url, '') = ''`).map(r => `ph:${r.id}`)) } catch { /* left out */ }
  try { put('needs_review', (await sql`SELECT id FROM active_items WHERE needs_review IS TRUE`).map(r => `nr:${r.id}`)) } catch { /* left out */ }
  const data = { keys, ok }
  if (ok.size >= FLAGS.length) cache = { at: Date.now(), data }   // a partial read is not kept
  return data
}

// FIX N A DAY. A flag law with a daily number (flag_per_day): in the morning the app writes down what is open on that flag; each one no longer open counts as fixed.
let ready = false
async function ensure() {
  if (ready) return
  await ensurePenalties()
  await sql`CREATE TABLE IF NOT EXISTS flag_law_quota (day TEXT NOT NULL, law_id INTEGER NOT NULL, start_n INTEGER NOT NULL, fixed INTEGER, assessed_at TIMESTAMPTZ, PRIMARY KEY (day, law_id))`
  await sql`CREATE TABLE IF NOT EXISTS flag_law_snap (day TEXT NOT NULL, law_id INTEGER NOT NULL, key TEXT NOT NULL, PRIMARY KEY (day, law_id, key))`
  ready = true
}
type FlagLaw = { id: number; flag_key: string; flag_per_day: string | number | null; flag_per_week: string | number | null; flag_week_mode: string | null; flag_week_from: string | null; label: string; violations: string | null; points: number | null }
// Every live flag law that has a daily or a weekly number (the morning list is written for both, so a week can be counted from its first list).
// A changed weekly number applies from the week of the change, never to the weeks before (21 Dec 2026): setting flag_week_history { "<lawId>": [{ from: "<Monday>", n }] },
// kept up to date whenever the laws are read, whoever changed the number.
type WHist = Record<string, { from: string; n: number }[]>
async function syncWeekHistory(laws: FlagLaw[]): Promise<WHist> {
  const h = await getSetting<WHist>('flag_week_history', {}); let changed = false
  for (const l of laws) {
    const n = Number(l.flag_per_week); if (!(n > 0)) continue
    const list = h[String(l.id)] ?? []
    if (!list.length) { h[String(l.id)] = [{ from: '0000-00-00', n }]; changed = true }
    else if (list[list.length - 1].n !== n) { list.push({ from: weekStartK(new Date().toISOString().slice(0, 10)), n }); h[String(l.id)] = list; changed = true }
  }
  if (changed) await setSetting('flag_week_history', h, 'system').catch(() => {})
  return h
}
const weekNumberFor = (h: WHist, l: FlagLaw, ws: string) => { let n = Number(l.flag_per_week); for (const e of h[String(l.id)] ?? []) if (e.from <= ws) n = e.n; return n }
const dailyLaws = async (): Promise<FlagLaw[]> => { const rows = await dailyLawsRaw(); await syncWeekHistory(rows).catch(() => {}); return rows }
const dailyLawsRaw = async (): Promise<FlagLaw[]> => (await sql`SELECT id, flag_key, flag_per_day, flag_per_week, flag_week_mode, flag_week_from, COALESCE(NULLIF(title, ''), text) AS label, violations, points FROM page_laws WHERE law_type = 'flag' AND status = 'live' AND flag_key IS NOT NULL AND ((flag_per_day IS NOT NULL AND flag_per_day > 0) OR (flag_per_week IS NOT NULL AND flag_per_week > 0))`) as unknown as FlagLaw[]

export type FlagProgress = { fixed: number; needed: number; start: number }
// Where each daily flag law stands today (the morning list is written the first time it is asked for, once the flag could be read).
export async function flagLawProgress(day: string): Promise<Record<number, FlagProgress>> {
  const laws = await dailyLaws(), out: Record<number, FlagProgress> = {}
  if (!laws.length) return out
  await ensure()
  const open = await openKeysAll()
  for (const l of laws) {
    let [q] = await sql`SELECT start_n FROM flag_law_quota WHERE day = ${day} AND law_id = ${l.id}`
    if (!q) {
      if (!open.ok.has(l.flag_key)) continue
      const list = open.keys[l.flag_key] ?? []
      const [ins] = await sql`INSERT INTO flag_law_quota (day, law_id, start_n) VALUES (${day}, ${l.id}, ${list.length}) ON CONFLICT DO NOTHING RETURNING start_n`
      if (ins) for (const k of list) await sql`INSERT INTO flag_law_snap (day, law_id, key) VALUES (${day}, ${l.id}, ${k}) ON CONFLICT DO NOTHING`
      q = { start_n: list.length }
    }
    if (!open.ok.has(l.flag_key)) continue
    const now = new Set(open.keys[l.flag_key] ?? [])
    const before = (await sql`SELECT key FROM flag_law_snap WHERE day = ${day} AND law_id = ${l.id}`).map(r => String(r.key))
    if (!(Number(l.flag_per_day) > 0)) continue   // a weekly-only law has its morning list written above but no daily number to meet
    out[l.id] = { fixed: before.filter(k => !now.has(k)).length, needed: Math.min(Number(l.flag_per_day), Number(q.start_n)), start: Number(q.start_n) }
  }
  return out
}
export async function snapshotFlagLaws(day: string) { await flagLawProgress(day) }

// Day end: the manager gets the law's points for each daily flag law where fewer than the number needed were fixed (only for a day he worked).
export async function assessFlagLaws(day: string) {
  const laws = await dailyLaws(); if (!laws.length) return
  await ensure()
  if (!(await managerWorked(day))) return
  const prog = await flagLawProgress(day)
  for (const l of laws) {
    if (!(Number(l.flag_per_day) > 0)) continue
    const p = prog[l.id]; if (!p) continue   // the flag could not be read: no point on a guess
    const [done] = await sql`SELECT assessed_at FROM flag_law_quota WHERE day = ${day} AND law_id = ${l.id}`
    if (done?.assessed_at) continue
    await sql`UPDATE flag_law_quota SET fixed = ${p.fixed}, assessed_at = now() WHERE day = ${day} AND law_id = ${l.id}`
    if (p.fixed >= p.needed) continue
    const pts = parseViolations(l.violations)[0]?.points ?? l.points ?? 1
    const f = FLAGS.find(x => x.key === l.flag_key)
    await addPoint({ staff: FLAG_MANAGER, points: pts, lawId: l.id, reason: `${f?.label ?? l.flag_key}: only ${p.fixed} of ${p.needed} fixed on ${day} (the task: fix at least ${Number(l.flag_per_day)} a day)`, source: 'flaglaw', ref: `flaglaw:${l.id}:${day}`, day, by: 'system' })
  }
}

// FIX N A WEEK (17 Dec 2026). A flag law with a weekly number (flag_per_week). It depends on who the fix is given to (the position or the split "share" set on the fix task): the first morning
// list of the week (the first day of the week with a list for the law) is shared out among them the way the share-each target does it, and each person must clear their own share of those rows
// (at most the weekly number; all of their share when it is smaller). Short of it, that person gets the law's points (the Pts the owner set) the next morning. Rows that appear and are fixed
// inside the same week are not counted (only what was open when the week began).
const addDaysK = (day: string, n: number) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const mondayOnOrAfter = (day: string) => (weekStartK(day) === day ? day : addDaysK(weekStartK(day), 7))
const weekStartK = (day: string) => { const d = new Date(day + 'T00:00:00Z'); return addDaysK(day, -((d.getUTCDay() + 6) % 7)) }
async function lawPositions(l: FlagLaw): Promise<string[]> {
  const { getSetting } = await import('@/lib/shopSettings'), { LAW_TO_CHIP } = await import('@/lib/flagChipMap')
  const owners = await getSetting<Record<string, string>>('flag_owners', {}), shares = await getSetting<Record<string, string[]>>('flag_shares', {}), links = await getSetting<Record<string, number>>('flag_law_links', {})
  const chip = LAW_TO_CHIP[l.flag_key] ?? l.flag_key
  const keys = new Set([...Object.entries(links).filter(([, id]) => id === l.id).map(([k]) => k), ...[...Object.keys(owners), ...Object.keys(shares)].filter(k => { const c = k.split('|')[1]; return c === chip || c === l.flag_key })])
  for (const k of keys) { const sh = shares[k]; if (sh && sh.length) return sh; if (owners[k]) return [owners[k]] }
  return []
}
export type WeekPerson = { who: string; slot: string; fixed: number; needed: number }
export type WeekProgress = { start: number; from: string; label: string; mode: 'share' | 'any'; people: WeekPerson[] }
export async function flagLawWeek(ws: string): Promise<Record<number, WeekProgress>> {
  const laws = (await dailyLaws()).filter(l => Number(l.flag_per_week) > 0), out: Record<number, WeekProgress> = {}, hist = await getSetting<WHist>('flag_week_history', {})
  if (!laws.length) return out
  await ensure()
  const open = await openKeysAll(), we = addDaysK(ws, 6)
  const fs = await import('@/lib/flagShares')
  const holders = await getSetting<{ ceo: string[]; manager: string[] }>('position_holders', { ceo: ['grony'], manager: ['joe'] })
  const roles = await (await import('@/lib/rota')).rotaRolesFor(we).catch(() => null), staff = await fs.allStaff()
  for (const l of laws) {
    if (!open.ok.has(l.flag_key)) continue
    if (l.flag_week_from && ws < mondayOnOrAfter(l.flag_week_from)) continue   // before the start the owner chose: no count, no point, no lock
    const [q] = await sql`SELECT day, start_n FROM flag_law_quota WHERE law_id = ${l.id} AND day >= ${ws} AND day <= ${we} ORDER BY day LIMIT 1`
    if (!q) continue
    const now = new Set(open.keys[l.flag_key] ?? [])
    const rows = fs.orderRows((await sql`SELECT key FROM flag_law_snap WHERE day = ${String(q.day)} AND law_id = ${l.id}`).map(r => String(r.key)))
    const positions = await lawPositions(l), slots = positions.length ? fs.slotsOf(positions, staff) : ['manager']
    const whoOf = (slot: string): string[] => (slot.startsWith('staff:') ? [slot.slice(6)] : slot === 'opener' ? [roles?.opener ?? ''] : slot === 'closer' ? [roles?.closer ?? ''] : (holders[slot as 'ceo' | 'manager'] ?? [])).filter(Boolean)
    const mode: 'share' | 'any' = l.flag_week_mode === 'any' && ITEM_FIXES.includes(l.flag_key) ? 'any' : 'share'
    const people: WeekPerson[] = []
    if (mode === 'any') {
      // Any of the rows: a row of the week's first list that is no longer open counts for each person who touched that item since the week began (the activity log names the item), at most the weekly number.
      const gone = rows.filter(k => !now.has(k)).map(k => Number((k.match(/(\d+)$/) ?? [])[1])).filter(Number.isInteger)
      for (const w of Array.from(new Set(slots.flatMap(whoOf)))) {
        const [c] = gone.length ? await sql`SELECT COUNT(DISTINCT i.id)::int AS n FROM items i WHERE i.id = ANY(${gone}) AND EXISTS (SELECT 1 FROM activity_logs a WHERE LOWER(a.staff_name) = ${w.toLowerCase()} AND a.created_at >= ${ws}::date AND strpos(LOWER(COALESCE(a.details, '')), LOWER(i.canonical_name)) > 0)` : [{ n: 0 }]
        people.push({ who: w, slot: 'any', fixed: Number(c?.n ?? 0), needed: Math.min(weekNumberFor(hist, l, ws), Number(q.start_n)) })
      }
    } else {
      slots.forEach((slot, si) => {
        const mine = rows.filter((_, i) => i % slots.length === si)
        for (const w of whoOf(slot)) people.push({ who: w, slot, fixed: mine.filter(k => !now.has(k)).length, needed: Math.min(weekNumberFor(hist, l, ws), mine.length) })
      })
    }
    out[l.id] = { start: Number(q.start_n), from: String(q.day), label: String(l.label).slice(0, 90), mode, people }
  }
  return out
}

// The first morning of a new week: last week's weekly flag laws are checked once for each person (the penalty's reference stops a second point for the same person and week).
export async function assessFlagLawsWeek(day: string) {
  const laws = (await dailyLaws()).filter(l => Number(l.flag_per_week) > 0); if (!laws.length) return
  const prev = addDaysK(weekStartK(day), -7), prog = await flagLawWeek(prev)
  for (const l of laws) {
    const p = prog[l.id]; if (!p) continue   // the flag could not be read, or no list was written that week: no point on a guess
    const pts = parseViolations(l.violations)[0]?.points ?? l.points ?? 1
    const f = FLAGS.find(x => x.key === l.flag_key)
    for (const x of p.people) {
      if (x.fixed >= x.needed) continue
      await addPoint({ staff: x.who, points: pts, lawId: l.id, reason: `${f?.label ?? l.flag_key}: only ${x.fixed} of ${x.needed} fixed in the week from ${prev} (the task: fix at least ${weekNumberFor(await getSetting<WHist>('flag_week_history', {}), l, prev)} a week)`, source: 'flaglaw', ref: `flaglaw-week:${l.id}:${prev}:${x.who}`, day, by: 'system' })
    }
  }
}
