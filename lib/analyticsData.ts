import sql from '@/lib/db'

// Detailed analytics for each page, built from what the data says, with trends: every series has its periods, and every KPI and table row says how it moved against the period before.
// Shape (shared with components/PageAnalytics): KPIs, trend series (bars or a line), ranked tables, and plain notes ("what the data says").
export type Kpi = { label: string; value: string; sub?: string; delta?: number | null; good?: 'up' | 'down' }   // delta: % change against the period before
export type Series = { key: string; title: string; unit: '₵' | '#' | '%' | 'h'; kind: 'bar' | 'line'; points: { x: string; y: number }[]; note?: string }
export type Table = { title: string; columns: string[]; rows: string[][]; note?: string }
export type Analytics = { page: string; updated: string; kpis: Kpi[]; series: Series[]; tables: Table[]; notes: string[] }

const DAY = 86400000
const iso = (d: Date) => d.toISOString().slice(0, 10)
const today = () => iso(new Date())
const addDays = (s: string, n: number) => iso(new Date(new Date(`${s}T00:00:00Z`).getTime() + n * DAY))
const mondayOf = (s: string) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return iso(d) }
const monthOf = (s: string) => s.slice(0, 7)
const money = (n: number) => `₵${Math.round(n).toLocaleString('en-GB')}`
const num = (n: number, d = 0) => n.toLocaleString('en-GB', { maximumFractionDigits: d })
const pct = (cur: number, prev: number): number | null => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null)
const sgn = (p: number | null) => (p == null ? '—' : `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p)}%`)
const cap = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const monLabel = (m: string) => `${MON[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`
const wkLabel = (s: string) => `${Number(s.slice(8))} ${MON[Number(s.slice(5, 7)) - 1]}`
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const last = <T,>(xs: T[], n: number) => xs.slice(Math.max(0, xs.length - n))

// Fill every week / month between two dates so a quiet period shows as 0, not a missing bar.
function weeks(n: number): string[] { const m = mondayOf(today()); return Array.from({ length: n }, (_, i) => addDays(m, -7 * (n - 1 - i))) }
function months(n: number): string[] { const out: string[] = []; const d = new Date(); d.setUTCDate(1); for (let i = n - 1; i >= 0; i--) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)); out.push(iso(x).slice(0, 7)) } return out }
function days(n: number): string[] { return Array.from({ length: n }, (_, i) => addDays(today(), -(n - 1 - i))) }
function bucket<T>(rows: T[], keys: string[], keyOf: (r: T) => string, valOf: (r: T) => number): { x: string; y: number }[] {
  const m = new Map<string, number>(); for (const r of rows) { const k = keyOf(r); m.set(k, (m.get(k) ?? 0) + valOf(r)) }
  return keys.map(k => ({ x: k, y: Math.round((m.get(k) ?? 0) * 100) / 100 }))
}
const rowsOf = async <T,>(q: Promise<unknown>): Promise<T[]> => (await q.catch(() => [])) as unknown as T[]
// Change of the last period against the one before it, and of the last 4 against the 4 before (a steadier trend).
const lastVsPrev = (pts: { y: number }[]) => pct(pts[pts.length - 1]?.y ?? 0, pts[pts.length - 2]?.y ?? 0)
const last4 = (pts: { y: number }[]) => pct(sum(last(pts, 4).map(p => p.y)), sum(pts.slice(-8, -4).map(p => p.y)))
const trendWord = (p: number | null, what: string) => (p == null ? '' : Math.abs(p) < 3 ? `${what} is steady (${sgn(p)}).` : p > 0 ? `${what} is up ${p}%.` : `${what} is down ${Math.abs(p)}%.`)
// Linear slope of a series as % of its mean per period: is it really climbing or sliding?
function slope(pts: { y: number }[]): number | null {
  const n = pts.length; if (n < 4) return null
  const mean = sum(pts.map(p => p.y)) / n; if (mean <= 0) return null
  const xm = (n - 1) / 2; let num_ = 0, den = 0
  pts.forEach((p, i) => { num_ += (i - xm) * (p.y - mean); den += (i - xm) ** 2 })
  return den ? Math.round(((num_ / den) / mean) * 1000) / 10 : null
}
const slopeNote = (pts: { y: number }[], what: string, per: string) => { const s = slope(pts); return s == null ? '' : Math.abs(s) < 0.5 ? `${what} has been flat over the period.` : `${what} has moved ${s > 0 ? 'up' : 'down'} about ${Math.abs(s)}% a ${per} on average over the period.` }

// ---------- Sales ----------
async function sales(): Promise<Analytics> {
  const [taps, rec] = await Promise.all([
    rowsOf<{ ts: string; amt: number; qty: number; staff: string; item_id: number; item_name: string; cust: string | null; gmc: boolean | null; grp: string | null; ptype: string | null; cp: number | null; wa: boolean }>(sql`
      SELECT t.tapped_at::text AS ts, (t.price*COALESCE(t.quantity,1))::float8 AS amt, COALESCE(t.quantity,1)::float8 AS qty, LOWER(t.staff_name) AS staff, t.item_id, t.item_name, t.customer_id_code AS cust,
             (rc.customer_name='Grony Multimedia as Customer') AS gmc, i.cf_group AS grp, i.product_type AS ptype, i.adjusted_cost_price::float8 AS cp, (COALESCE(inv.wa_sent_at,b.wa_sent_at) IS NOT NULL) AS wa
      FROM live_sale_taps t LEFT JOIN sales_receipts rc ON rc.id=t.receipt_id LEFT JOIN items i ON i.id=t.item_id LEFT JOIN sale_buyers b ON b.tap_id=t.id LEFT JOIN invoices inv ON inv.id=t.invoice_id
      WHERE NOT COALESCE(t.undone,false) AND t.tapped_at >= now() - interval '400 days'`),
    rowsOf<{ d: string; wic: number; gmc: number; cc: number | null }>(sql`
      SELECT receipt_date::text AS d, COALESCE(SUM(total) FILTER (WHERE customer_name IS DISTINCT FROM 'Grony Multimedia as Customer'),0)::float8 AS wic,
             COALESCE(SUM(total) FILTER (WHERE customer_name = 'Grony Multimedia as Customer'),0)::float8 AS gmc, SUM(cash_counted)::float8 AS cc
      FROM sales_receipts WHERE receipt_date >= (now() - interval '1100 days')::date GROUP BY 1`),
  ])
  const wic = taps.filter(t => !t.gmc)
  const dayOf = (ts: string) => ts.slice(0, 10)
  const wk = weeks(26), mo = months(24)
  const weekly = bucket(rec, wk, r => mondayOf(r.d), r => r.wic), monthly = bucket(rec, mo, r => monthOf(r.d), r => r.wic)
  const gmcMonthly = bucket(rec, mo, r => monthOf(r.d), r => r.gmc)
  const daily30 = bucket(rec, days(30), r => r.d, r => r.wic)
  const t = today(), thisMon = mondayOf(t), lastMon = addDays(thisMon, -7)
  const wkNow = weekly[weekly.length - 1].y, wkPrev = weekly[weekly.length - 2].y
  const moNow = monthly[monthly.length - 1].y, moPrev = monthly[monthly.length - 2].y
  const d90 = sum(bucket(rec, days(90), r => r.d, r => r.wic).map(p => p.y)), d90prev = sum(rec.filter(r => r.d >= addDays(t, -180) && r.d < addDays(t, -90)).map(r => r.wic))
  // The month so far against the same stretch of the month before (fair, unlike a part month against a whole one).
  const dom = Number(t.slice(8)), mPrev = monthOf(addDays(t.slice(0, 8) + '01', -1))
  const soFar = sum(rec.filter(r => monthOf(r.d) === monthOf(t) && Number(r.d.slice(8)) <= dom).map(r => r.wic)), soFarPrev = sum(rec.filter(r => monthOf(r.d) === mPrev && Number(r.d.slice(8)) <= dom).map(r => r.wic))
  // Weekday and hour patterns (last 90 days of taps).
  const t90 = wic.filter(x => dayOf(x.ts) >= addDays(t, -90))
  const wdNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  const byWd = wdNames.map((w, i) => ({ x: w, y: Math.round(sum(t90.filter(x => (new Date(x.ts).getUTCDay() + 6) % 7 === i).map(x => x.amt))) }))
  const byHour = Array.from({ length: 14 }, (_, k) => k + 7).map(h => ({ x: `${h}h`, y: Math.round(sum(t90.filter(x => new Date(x.ts).getUTCHours() === h).map(x => x.amt))) }))
  // Items, groups, staff, customers: last 90 days against the 90 before.
  const cur = wic.filter(x => dayOf(x.ts) >= addDays(t, -90)), prev = wic.filter(x => dayOf(x.ts) < addDays(t, -90) && dayOf(x.ts) >= addDays(t, -180))
  const rank = (a: typeof wic, key: (x: typeof wic[number]) => string) => { const m = new Map<string, { amt: number; qty: number; n: number }>(); for (const x of a) { const k = key(x); const v = m.get(k) ?? { amt: 0, qty: 0, n: 0 }; v.amt += x.amt; v.qty += x.qty; v.n++; m.set(k, v) } return m }
  const topTable = (title: string, key: (x: typeof wic[number]) => string, n: number, withCost = false): Table => {
    const c = rank(cur, key), p = rank(prev, key), tot = sum(Array.from(c.values()).map(v => v.amt))
    const rows = Array.from(c.entries()).sort((a, b) => b[1].amt - a[1].amt).slice(0, n).map(([k, v]) => {
      const cost = withCost ? sum(cur.filter(x => key(x) === k && x.cp != null && x.ptype !== 'service').map(x => (x.cp ?? 0) * x.qty)) : 0
      const goodsRev = withCost ? sum(cur.filter(x => key(x) === k && x.cp != null && x.ptype !== 'service').map(x => x.amt)) : 0
      return [k || '—', money(v.amt), `${Math.round((v.amt / (tot || 1)) * 1000) / 10}%`, num(v.qty), num(v.n), sgn(pct(v.amt, p.get(k)?.amt ?? 0)), ...(withCost ? [goodsRev > 0 ? `${Math.round(((goodsRev - cost) / goodsRev) * 100)}%` : '—'] : [])]
    })
    return { title, columns: [title.split(' by ')[0] === 'Top items' ? 'Item' : 'Name', '₵ 90d', 'Share', 'Qty', 'Sales', 'vs prior 90d', ...(withCost ? ['Margin'] : [])], rows }
  }
  const staffRows = Array.from(rank(cur, x => x.staff).entries()).sort((a, b) => b[1].amt - a[1].amt).map(([who, v]) => {
    const mine = cur.filter(x => x.staff === who), goods = mine.filter(x => x.ptype !== 'service' && !x.gmc)
    const wa = goods.length ? Math.round((goods.filter(x => x.wa).length / goods.length) * 100) : 0
    const p = rank(prev, x => x.staff).get(who)
    return [cap(who), money(v.amt), num(v.n), money(v.amt / Math.max(1, v.n)), `${wa}%`, sgn(pct(v.amt, p?.amt ?? 0))]
  })
  const custAmt = new Map<string, number>(); for (const x of cur) if (x.cust) custAmt.set(x.cust, (custAmt.get(x.cust) ?? 0) + x.amt)
  const custPrev = new Map<string, number>(); for (const x of prev) if (x.cust) custPrev.set(x.cust, (custPrev.get(x.cust) ?? 0) + x.amt)
  const namesRows = await rowsOf<{ customer_id_code: string; display_name: string }>(sql`SELECT customer_id_code, display_name FROM customers WHERE customer_id_code IS NOT NULL`)
  const nameOf = new Map(namesRows.map(r => [r.customer_id_code, r.display_name]))
  const custRows = Array.from(custAmt.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([c, v]) => [nameOf.get(c) ?? c, money(v), sgn(pct(v, custPrev.get(c) ?? 0))])
  const goodsShare = (() => { const g = sum(cur.filter(x => x.ptype !== 'service').map(x => x.amt)); const a = sum(cur.map(x => x.amt)); return a ? Math.round((g / a) * 100) : 0 })()
  const waWeek = (() => { const g = wic.filter(x => dayOf(x.ts) >= thisMon && x.ptype !== 'service'); return g.length ? Math.round((g.filter(x => x.wa).length / g.length) * 100) : null })()
  const avgDay = d90 / 90, bestDay = [...rec].sort((a, b) => b.wic - a.wic)[0], bestMonth = [...monthly].sort((a, b) => b.y - a.y)[0]
  const recCount = rec.filter(r => r.d >= addDays(t, -90) && r.wic > 0).length
  const tapsDay = bucket(wic, days(30), x => dayOf(x.ts), () => 1)
  const tapCount = new Map<string, number>(); for (const x of t90) tapCount.set(x.item_name, (tapCount.get(x.item_name) ?? 0) + 1)
  const tapPrev = new Map<string, number>(); for (const x of prev) tapPrev.set(x.item_name, (tapPrev.get(x.item_name) ?? 0) + 1)
  const mostTapped = Array.from(tapCount.entries()).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, n]) => [k, num(n), sgn(pct(n, tapPrev.get(k) ?? 0))])
  const notes = [
    trendWord(last4(weekly), 'Customer sales over the last 4 weeks'), slopeNote(weekly, 'Weekly sales', 'week'),
    trendWord(pct(soFar, soFarPrev), `The month so far (${soFar ? money(soFar) : '₵0'}) against the same days last month`),
    bestDay ? `Best day on record in the period: ${bestDay.d} at ${money(bestDay.wic)}.` : '', bestMonth ? `Best month: ${monLabel(bestMonth.x)} at ${money(bestMonth.y)}.` : '',
    byWd.length ? `Busiest weekday (90 days): ${[...byWd].sort((a, b) => b.y - a.y)[0].x}; quietest: ${[...byWd].sort((a, b) => a.y - b.y)[0].x}.` : '',
    byHour.length ? `Busiest hour: ${[...byHour].sort((a, b) => b.y - a.y)[0].x}.` : '',
    `Goods are ${goodsShare}% of customer sales in the last 90 days; services are the rest.`,
    waWeek != null ? `WhatsApp receipts sent on ${waWeek}% of this week's goods sales (the law needs 50% from each person).` : '',
  ].filter(Boolean)
  return {
    page: 'sales', updated: new Date().toISOString(), notes,
    kpis: [
      { label: 'This week', value: money(wkNow), sub: `last week ${money(wkPrev)}`, delta: pct(wkNow, wkPrev), good: 'up' },
      { label: 'This month so far', value: money(soFar), sub: `same days last month ${money(soFarPrev)}`, delta: pct(soFar, soFarPrev), good: 'up' },
      { label: 'Last month', value: money(moPrev), sub: `this month ${money(moNow)} so far`, delta: pct(moPrev, monthly[monthly.length - 3]?.y ?? 0), good: 'up' },
      { label: 'Last 90 days', value: money(d90), sub: `${money(avgDay)} a day`, delta: pct(d90, d90prev), good: 'up' },
      { label: 'Days with sales (90d)', value: num(recCount), sub: `of 90` },
      { label: 'Shop use (GMC), 90 days', value: money(sum(bucket(rec, days(90), r => r.d, r => r.gmc).map(p => p.y))) },
    ],
    series: [
      { key: 'wk', title: 'Customer sales by week (last 26)', unit: '₵', kind: 'bar', points: weekly.map(p => ({ x: wkLabel(p.x), y: p.y })), note: slopeNote(weekly, 'Weekly sales', 'week') },
      { key: 'mo', title: 'Customer sales by month (last 24)', unit: '₵', kind: 'bar', points: monthly.map(p => ({ x: monLabel(p.x), y: p.y })), note: slopeNote(monthly, 'Monthly sales', 'month') },
      { key: 'd30', title: 'Customer sales by day (last 30)', unit: '₵', kind: 'line', points: daily30.map(p => ({ x: p.x.slice(5), y: p.y })) },
      { key: 'tapd', title: 'Sales tapped by day (how many, last 30)', unit: '#', kind: 'line', points: tapsDay.map(p => ({ x: p.x.slice(5), y: p.y })) },
      { key: 'gmc', title: 'Shop use (GMC) by month', unit: '₵', kind: 'bar', points: gmcMonthly.map(p => ({ x: monLabel(p.x), y: p.y })) },
      { key: 'wd', title: 'Sales by weekday (90 days)', unit: '₵', kind: 'bar', points: byWd },
      { key: 'hr', title: 'Sales by hour of day (90 days)', unit: '₵', kind: 'bar', points: byHour },
    ],
    tables: [
      topTable('Top items by sales', x => x.item_name, 20, true),
      topTable('Groups by sales', x => x.grp ?? '', 15),
      { title: 'Most tapped items (by number of sales, 90 days)', columns: ['Item', 'Sales', 'vs prior 90d'], rows: mostTapped },
      { title: 'Staff', columns: ['Person', '₵ 90d', 'Sales', 'Avg sale', 'WhatsApp (goods)', 'vs prior 90d'], rows: staffRows },
      { title: 'Customers by spend (named sales)', columns: ['Customer', '₵ 90d', 'vs prior 90d'], rows: custRows, note: 'Only sales that name a customer.' },
    ],
  }
}

// ---------- Counts ----------
async function counts(): Promise<Analytics> {
  const c = await rowsOf<{ d: string; who: string | null; item_id: number; name: string; qty: number; notes: string | null }>(sql`
    SELECT count_date::text AS d, LOWER(counted_by) AS who, item_id, item_name AS name, quantity_counted::float8 AS qty, notes FROM stock_counts WHERE count_date >= (now() - interval '400 days')::date`)
  const itemsTotal = (await rowsOf<{ n: number }>(sql`SELECT COUNT(*)::int AS n FROM items WHERE COALESCE(status,'') <> 'inactive' AND COALESCE(product_type,'') <> 'service' AND COALESCE(count_excluded,false) = false`))[0]?.n ?? 0
  const t = today(), wk = weeks(26), mo = months(12)
  const lossQty = (n: string | null) => { const m = (n ?? '').match(/\[LOSS -([\d.]+)\]/); return m ? Number(m[1]) : 0 }
  const gainQty = (n: string | null) => { const m = (n ?? '').match(/\[GAIN \+([\d.]+)\]/); return m ? Number(m[1]) : 0 }
  const perWeek = bucket(c, wk, r => mondayOf(r.d), () => 1)
  const distinctWeek = wk.map(w => ({ x: wkLabel(w), y: new Set(c.filter(r => mondayOf(r.d) === w).map(r => r.item_id)).size }))
  const perMonth = bucket(c, mo, r => monthOf(r.d), () => 1)
  const lossMonth = bucket(c.filter(r => lossQty(r.notes) > 0), mo, r => monthOf(r.d), () => 1)
  const gainMonth = bucket(c.filter(r => gainQty(r.notes) > 0), mo, r => monthOf(r.d), () => 1)
  const daily30 = bucket(c, days(30), r => r.d, () => 1)
  const people = Array.from(new Set(c.map(r => r.who ?? '—')))
  const recent = wk.slice(-8)
  const staffTrend = people.map(p => ({ p, pts: recent.map(w => new Set(c.filter(r => (r.who ?? '—') === p && mondayOf(r.d) === w).map(r => r.item_id)).size) })).filter(x => sum(x.pts) > 0)
  const lastCounted = new Map<number, string>(); for (const r of c) if ((lastCounted.get(r.item_id) ?? '') < r.d) lastCounted.set(r.item_id, r.d)
  const cover30 = Array.from(lastCounted.values()).filter(d => d >= addDays(t, -30)).length, cover90 = Array.from(lastCounted.values()).filter(d => d >= addDays(t, -90)).length
  const neverRows = (await rowsOf<{ n: number }>(sql`SELECT COUNT(*)::int AS n FROM items i WHERE COALESCE(i.status,'') <> 'inactive' AND COALESCE(i.product_type,'') <> 'service' AND COALESCE(i.count_excluded,false) = false AND NOT EXISTS (SELECT 1 FROM stock_counts s WHERE s.item_id = i.id)`))[0]?.n ?? 0
  const itemCnt = new Map<string, { n: number; loss: number; gain: number }>(); for (const r of c.filter(r => r.d >= addDays(t, -90))) { const v = itemCnt.get(r.name) ?? { n: 0, loss: 0, gain: 0 }; v.n++; v.loss += lossQty(r.notes); v.gain += gainQty(r.notes); itemCnt.set(r.name, v) }
  const lossItems = Array.from(itemCnt.entries()).filter(([, v]) => v.loss > 0).sort((a, b) => b[1].loss - a[1].loss).slice(0, 15).map(([k, v]) => [k, num(v.loss, 1), num(v.n)])
  const gainItems = Array.from(itemCnt.entries()).filter(([, v]) => v.gain > 0).sort((a, b) => b[1].gain - a[1].gain).slice(0, 15).map(([k, v]) => [k, num(v.gain, 1), num(v.n)])
  const mostCounted = Array.from(itemCnt.entries()).sort((a, b) => b[1].n - a[1].n).slice(0, 15).map(([k, v]) => [k, num(v.n)])
  const wkNow = distinctWeek[distinctWeek.length - 1].y, wkPrev = distinctWeek[distinctWeek.length - 2].y
  return {
    page: 'count', updated: new Date().toISOString(),
    notes: [
      trendWord(last4(distinctWeek), 'Different items counted over the last 4 weeks'), slopeNote(distinctWeek, 'Items counted a week', 'week'),
      `${cover30} of ${itemsTotal} countable items were counted in the last 30 days (${itemsTotal ? Math.round((cover30 / itemsTotal) * 100) : 0}%), ${cover90} in 90 days. ${neverRows} have never been counted.`,
      `Losses were found in ${sum(lossMonth.map(p => p.y))} counts over the last 12 months and gains in ${sum(gainMonth.map(p => p.y))}.`,
      staffTrend.length ? `Most active counter, last 8 weeks: ${cap([...staffTrend].sort((a, b) => sum(b.pts) - sum(a.pts))[0].p)}.` : '',
    ].filter(Boolean),
    kpis: [
      { label: 'Items counted this week', value: num(wkNow), sub: `last week ${num(wkPrev)}`, delta: pct(wkNow, wkPrev), good: 'up' },
      { label: 'Counts this week', value: num(perWeek[perWeek.length - 1].y), sub: `last week ${num(perWeek[perWeek.length - 2].y)}`, delta: pct(perWeek[perWeek.length - 1].y, perWeek[perWeek.length - 2].y), good: 'up' },
      { label: 'Counted in 30 days', value: `${cover30}/${itemsTotal}`, sub: `${itemsTotal ? Math.round((cover30 / itemsTotal) * 100) : 0}% of countable items` },
      { label: 'Never counted', value: num(neverRows), sub: 'countable items', good: 'down' },
      { label: 'Losses found (30d)', value: num(sum(c.filter(r => r.d >= addDays(t, -30) && lossQty(r.notes) > 0).map(() => 1))), good: 'down' },
      { label: 'Gains found (30d)', value: num(sum(c.filter(r => r.d >= addDays(t, -30) && gainQty(r.notes) > 0).map(() => 1))) },
    ],
    series: [
      { key: 'dw', title: 'Different items counted by week (last 26)', unit: '#', kind: 'bar', points: distinctWeek, note: slopeNote(distinctWeek, 'Items counted a week', 'week') },
      { key: 'cw', title: 'Counts saved by week', unit: '#', kind: 'bar', points: perWeek.map(p => ({ x: wkLabel(p.x), y: p.y })) },
      { key: 'cd', title: 'Counts by day (last 30)', unit: '#', kind: 'line', points: daily30.map(p => ({ x: p.x.slice(5), y: p.y })) },
      { key: 'cm', title: 'Counts by month', unit: '#', kind: 'bar', points: perMonth.map(p => ({ x: monLabel(p.x), y: p.y })) },
      { key: 'lm', title: 'Counts that found a loss, by month', unit: '#', kind: 'bar', points: lossMonth.map(p => ({ x: monLabel(p.x), y: p.y })) },
      { key: 'gm', title: 'Counts that found a gain, by month', unit: '#', kind: 'bar', points: gainMonth.map(p => ({ x: monLabel(p.x), y: p.y })) },
    ],
    tables: [
      { title: 'Different items counted by person, last 8 weeks', columns: ['Person', ...recent.map(wkLabel), 'Total'], rows: staffTrend.sort((a, b) => sum(b.pts) - sum(a.pts)).map(s => [cap(s.p), ...s.pts.map(String), String(sum(s.pts))]) },
      { title: 'Most frequently counted items (90 days)', columns: ['Item', 'Counts'], rows: mostCounted },
      { title: 'Most loss found (units, 90 days)', columns: ['Item', 'Units lost', 'Counts'], rows: lossItems },
      { title: 'Most gain found (units, 90 days)', columns: ['Item', 'Units gained', 'Counts'], rows: gainItems },
    ],
  }
}

// ---------- Bills ----------
async function bills(): Promise<Analytics> {
  const lines = await rowsOf<{ name: string | null; d: string; amt: number; q: number }>(sql`SELECT COALESCE(l.resolved_name, l.raw_item_name) AS name, b.bill_date::text AS d, l.item_total::float8 AS amt, COALESCE(l.quantity,0)::float8 AS q FROM bill_lines l JOIN bills b ON b.id = l.bill_id WHERE b.bill_date >= (now() - interval '200 days')::date`)
  const [b, po] = await Promise.all([
    rowsOf<{ d: string; vendor: string | null; total: number; balance: number | null; status: string | null }>(sql`SELECT bill_date::text AS d, vendor_name AS vendor, total::float8 AS total, balance::float8 AS balance, status FROM bills WHERE bill_date >= (now() - interval '1100 days')::date`),
    rowsOf<{ d: string; vendor: string | null; status: string | null; exp: string | null }>(sql`SELECT order_date::text AS d, vendor_name AS vendor, status, expected_date::text AS exp FROM purchase_orders WHERE order_date >= (now() - interval '1100 days')::date`),
  ])
  const t = today(), mo = months(24), wk = weeks(26)
  const monthly = bucket(b, mo, r => monthOf(r.d), r => r.total), weekly = bucket(b, wk, r => mondayOf(r.d), r => r.total), count = bucket(b, mo, r => monthOf(r.d), () => 1)
  const cur = b.filter(r => r.d >= addDays(t, -90)), prev = b.filter(r => r.d < addDays(t, -90) && r.d >= addDays(t, -180))
  const agg = (a: typeof b) => { const m = new Map<string, { amt: number; n: number }>(); for (const r of a) { const k = r.vendor ?? '(no vendor)'; const v = m.get(k) ?? { amt: 0, n: 0 }; v.amt += r.total; v.n++; m.set(k, v) } return m }
  const c = agg(cur), p = agg(prev), tot = sum(Array.from(c.values()).map(v => v.amt))
  const vendorRows = Array.from(c.entries()).sort((a, b2) => b2[1].amt - a[1].amt).slice(0, 15).map(([k, v]) => [k, money(v.amt), `${Math.round((v.amt / (tot || 1)) * 1000) / 10}%`, num(v.n), money(v.amt / v.n), sgn(pct(v.amt, p.get(k)?.amt ?? 0))])
  const top5 = sum(Array.from(c.values()).map(v => v.amt).sort((a, b2) => b2 - a).slice(0, 5))
  const owed = b.filter(r => (r.balance ?? 0) > 0.5)
  const owedBy = new Map<string, number>(); for (const r of owed) owedBy.set(r.vendor ?? '(no vendor)', (owedBy.get(r.vendor ?? '(no vendor)') ?? 0) + (r.balance ?? 0))
  const statusCount = new Map<string, number>(); for (const r of cur) { const k = cap((r.status ?? '—').toLowerCase()); statusCount.set(k, (statusCount.get(k) ?? 0) + 1) }
  const itemAgg = (a: typeof lines) => { const m = new Map<string, { amt: number; q: number }>(); for (const l of a) { const k = l.name ?? '(unnamed)'; const v = m.get(k) ?? { amt: 0, q: 0 }; v.amt += l.amt; v.q += l.q; m.set(k, v) } return m }
  const li = itemAgg(lines.filter(l => l.d >= addDays(t, -90))), lp = itemAgg(lines.filter(l => l.d < addDays(t, -90) && l.d >= addDays(t, -180)))
  const itemRows = Array.from(li.entries()).sort((a, b2) => b2[1].amt - a[1].amt).slice(0, 15).map(([k, v]) => [k, money(v.amt), num(v.q), sgn(pct(v.amt, lp.get(k)?.amt ?? 0))])
  const poMonth = bucket(po, mo, r => monthOf(r.d), () => 1)
  const poStatus = new Map<string, number>(); for (const r of po.filter(r => r.d >= addDays(t, -180))) poStatus.set(r.status ?? '—', (poStatus.get(r.status ?? '—') ?? 0) + 1)
  const d90 = sum(cur.map(r => r.total)), d90p = sum(prev.map(r => r.total))
  return {
    page: 'bills', updated: new Date().toISOString(),
    notes: [
      trendWord(last4(weekly), 'Bills over the last 4 weeks'), slopeNote(monthly, 'Monthly bills', 'month'),
      `The top 5 vendors are ${tot ? Math.round((top5 / tot) * 100) : 0}% of the last 90 days' bills${tot && top5 / tot > 0.6 ? ': buying is concentrated in a few vendors.' : '.'}`,
      owed.length ? `${owed.length} bills still have a balance, ${money(sum(owed.map(r => r.balance ?? 0)))} in all.` : 'No bill has a balance left.',
    ].filter(Boolean),
    kpis: [
      { label: 'Last 90 days', value: money(d90), sub: `${cur.length} bills`, delta: pct(d90, d90p) },
      { label: 'This month so far', value: money(monthly[monthly.length - 1].y), sub: `last month ${money(monthly[monthly.length - 2].y)}`, delta: pct(monthly[monthly.length - 1].y, monthly[monthly.length - 2].y) },
      { label: 'Average bill (90d)', value: money(cur.length ? d90 / cur.length : 0), delta: pct(cur.length ? d90 / cur.length : 0, prev.length ? d90p / prev.length : 0) },
      { label: 'Vendors (90d)', value: num(c.size), sub: `${num(p.size)} in the 90 days before` },
      { label: 'Unpaid balance', value: money(sum(owed.map(r => r.balance ?? 0))), sub: `${owed.length} bills`, good: 'down' },
    ],
    series: [
      { key: 'bm', title: 'Bills by month (₵, last 24)', unit: '₵', kind: 'bar', points: monthly.map(p2 => ({ x: monLabel(p2.x), y: p2.y })), note: slopeNote(monthly, 'Monthly bills', 'month') },
      { key: 'bw', title: 'Bills by week (₵, last 26)', unit: '₵', kind: 'bar', points: weekly.map(p2 => ({ x: wkLabel(p2.x), y: p2.y })) },
      { key: 'bc', title: 'Number of bills by month', unit: '#', kind: 'bar', points: count.map(p2 => ({ x: monLabel(p2.x), y: p2.y })) },
      { key: 'po', title: 'Orders placed by month', unit: '#', kind: 'bar', points: poMonth.map(p2 => ({ x: monLabel(p2.x), y: p2.y })) },
    ],
    tables: [
      { title: 'Vendors by spend (90 days)', columns: ['Vendor', '₵ 90d', 'Share', 'Bills', 'Avg bill', 'vs prior 90d'], rows: vendorRows },
      { title: 'Top items by bill spend (90 days)', columns: ['Item', '₵ 90d', 'Qty', 'vs prior 90d'], rows: itemRows },
      { title: 'Balances still owed, by vendor', columns: ['Vendor', 'Owed'], rows: Array.from(owedBy.entries()).sort((a, b2) => b2[1] - a[1]).slice(0, 15).map(([k, v]) => [k, money(v)]) },
      { title: 'Bill statuses (90 days)', columns: ['Status', 'Bills'], rows: Array.from(statusCount.entries()).sort((a, b2) => b2[1] - a[1]).map(([k, v]) => [k, String(v)]) },
      { title: 'Order statuses (180 days)', columns: ['Status', 'Orders'], rows: Array.from(poStatus.entries()).sort((a, b2) => b2[1] - a[1]).map(([k, v]) => [k, String(v)]) },
    ],
  }
}

// ---------- Expenses ----------
async function expenses(): Promise<Analytics> {
  const e = await rowsOf<{ d: string; acc: string | null; vendor: string | null; amt: number; grp: string | null; prop: boolean | null }>(sql`SELECT expense_date::text AS d, expense_account AS acc, vendor_name AS vendor, amount::float8 AS amt, expense_group AS grp, is_property AS prop FROM expenses WHERE expense_date >= (now() - interval '1100 days')::date`)
  const t = today(), mo = months(24), wk = weeks(26)
  const monthly = bucket(e, mo, r => monthOf(r.d), r => r.amt), weekly = bucket(e, wk, r => mondayOf(r.d), r => r.amt), count = bucket(e, mo, r => monthOf(r.d), () => 1)
  const cur = e.filter(r => r.d >= addDays(t, -90)), prev = e.filter(r => r.d < addDays(t, -90) && r.d >= addDays(t, -180))
  const rank = (a: typeof e, key: (r: typeof e[number]) => string) => { const m = new Map<string, { amt: number; n: number }>(); for (const r of a) { const k = key(r) || '—'; const v = m.get(k) ?? { amt: 0, n: 0 }; v.amt += r.amt; v.n++; m.set(k, v) } return m }
  const tableOf = (title: string, key: (r: typeof e[number]) => string, n = 15): Table => { const c = rank(cur, key), p = rank(prev, key), tot = sum(Array.from(c.values()).map(v => v.amt)); return { title, columns: ['Name', '₵ 90d', 'Share', 'Entries', 'vs prior 90d'], rows: Array.from(c.entries()).sort((a, b) => b[1].amt - a[1].amt).slice(0, n).map(([k, v]) => [k, money(v.amt), `${Math.round((v.amt / (tot || 1)) * 1000) / 10}%`, num(v.n), sgn(pct(v.amt, p.get(k)?.amt ?? 0))]) } }
  const risers = (() => { const c = rank(cur, r => r.acc ?? ''), p = rank(prev, r => r.acc ?? ''); return Array.from(c.entries()).filter(([k, v]) => v.amt > 200 && (p.get(k)?.amt ?? 0) > 0).map(([k, v]) => ({ k, d: pct(v.amt, p.get(k)?.amt ?? 0) ?? 0, v: v.amt })).sort((a, b) => b.d - a.d).slice(0, 3) })()
  const d90 = sum(cur.map(r => r.amt)), d90p = sum(prev.map(r => r.amt))
  return {
    page: 'expenses', updated: new Date().toISOString(),
    notes: [
      trendWord(last4(weekly), 'Spending over the last 4 weeks'), slopeNote(monthly, 'Monthly expenses', 'month'),
      risers.length ? `Fastest-rising accounts (90 days against the 90 before): ${risers.map(r => `${r.k} ${sgn(r.d)}`).join(', ')}.` : '',
      `${cur.filter(r => !r.vendor).length} of ${cur.length} expenses in the last 90 days have no vendor recorded.`,
    ].filter(Boolean),
    kpis: [
      { label: 'Last 90 days', value: money(d90), sub: `${cur.length} entries`, delta: pct(d90, d90p), good: 'down' },
      { label: 'This month so far', value: money(monthly[monthly.length - 1].y), sub: `last month ${money(monthly[monthly.length - 2].y)}`, delta: pct(monthly[monthly.length - 1].y, monthly[monthly.length - 2].y), good: 'down' },
      { label: 'Average entry (90d)', value: money(cur.length ? d90 / cur.length : 0), delta: pct(cur.length ? d90 / cur.length : 0, prev.length ? d90p / prev.length : 0) },
      { label: 'Accounts used (90d)', value: num(rank(cur, r => r.acc ?? '').size) },
      { label: 'Property spending (90d)', value: money(sum(cur.filter(r => r.prop).map(r => r.amt))) },
    ],
    series: [
      { key: 'em', title: 'Expenses by month (₵, last 24)', unit: '₵', kind: 'bar', points: monthly.map(p => ({ x: monLabel(p.x), y: p.y })), note: slopeNote(monthly, 'Monthly expenses', 'month') },
      { key: 'ew', title: 'Expenses by week (₵, last 26)', unit: '₵', kind: 'bar', points: weekly.map(p => ({ x: wkLabel(p.x), y: p.y })) },
      { key: 'ec', title: 'Number of entries by month', unit: '#', kind: 'bar', points: count.map(p => ({ x: monLabel(p.x), y: p.y })) },
    ],
    tables: [tableOf('Accounts by spend (90 days)', r => r.acc ?? ''), tableOf('Vendors by spend (90 days)', r => r.vendor ?? ''), tableOf('Groups by spend (90 days)', r => r.grp ?? '', 10)],
  }
}

// ---------- Cash ----------
async function cash(): Promise<Analytics> {
  const [r, b, e] = await Promise.all([
    rowsOf<{ d: string; wic: number; cc: number | null }>(sql`SELECT receipt_date::text AS d, COALESCE(SUM(total) FILTER (WHERE customer_name IS DISTINCT FROM 'Grony Multimedia as Customer'),0)::float8 AS wic, SUM(cash_counted)::float8 AS cc FROM sales_receipts WHERE receipt_date >= (now() - interval '900 days')::date GROUP BY 1`),
    rowsOf<{ d: string; total: number }>(sql`SELECT bill_date::text AS d, total::float8 AS total FROM bills WHERE bill_date >= (now() - interval '900 days')::date`),
    rowsOf<{ d: string; amt: number }>(sql`SELECT expense_date::text AS d, amount::float8 AS amt FROM expenses WHERE expense_date >= (now() - interval '900 days')::date`),
  ])
  const t = today(), wk = weeks(26), mo = months(18)
  const counted = r.filter(x => x.cc != null)
  const ccW = bucket(counted, wk, x => mondayOf(x.d), x => x.cc ?? 0), wicW = bucket(counted, wk, x => mondayOf(x.d), x => x.wic)
  const wnwW = ccW.map((p, i) => ({ x: wkLabel(p.x), y: Math.round((p.y - wicW[i].y) * 100) / 100 }))
  const billW = bucket(b, wk, x => mondayOf(x.d), x => x.total), expW = bucket(e, wk, x => mondayOf(x.d), x => x.amt)
  const leftW = ccW.map((p, i) => ({ x: wkLabel(p.x), y: Math.round((p.y - billW[i].y - expW[i].y) * 100) / 100 }))
  const ccM = bucket(counted, mo, x => monthOf(x.d), x => x.cc ?? 0), wicM = bucket(counted, mo, x => monthOf(x.d), x => x.wic)
  const wnwM = ccM.map((p, i) => ({ x: monLabel(p.x), y: Math.round((p.y - wicM[i].y) * 100) / 100 }))
  const billM = bucket(b, mo, x => monthOf(x.d), x => x.total), expM = bucket(e, mo, x => monthOf(x.d), x => x.amt)
  const leftM = ccM.map((p, i) => ({ x: monLabel(p.x), y: Math.round((p.y - billM[i].y - expM[i].y) * 100) / 100 }))
  const noCash = r.filter(x => x.cc == null && x.wic > 0 && x.d >= addDays(t, -90)).length
  const short = counted.filter(x => x.d >= addDays(t, -90) && (x.cc ?? 0) - x.wic < -0.5)
  const shortSum = sum(short.map(x => (x.cc ?? 0) - x.wic))
  const worst = [...counted].filter(x => x.d >= addDays(t, -90)).map(x => ({ d: x.d, g: (x.cc ?? 0) - x.wic })).sort((a, b2) => a.g - b2.g).slice(0, 10)
  const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w, i) => ({ x: w, y: Math.round(sum(counted.filter(x => x.d >= addDays(t, -180) && (new Date(`${x.d}T12:00:00Z`).getUTCDay() + 6) % 7 === i).map(x => (x.cc ?? 0) - x.wic))) }))
  return {
    page: 'cash', updated: new Date().toISOString(),
    notes: [
      trendWord(last4(leftW), 'Cash left (counted less bills and expenses) over the last 4 weeks'),
      `${short.length} days in the last 90 were short against sales, ${money(shortSum)} in all; ${noCash} days with sales have no cash counted.`,
      slopeNote(wnwM, 'The monthly cash gap (cash counted less customer sales)', 'month'),
    ].filter(Boolean),
    kpis: [
      { label: 'Cash left, last 4 weeks', value: money(sum(last(leftW, 4).map(p => p.y))), delta: pct(sum(last(leftW, 4).map(p => p.y)), sum(leftW.slice(-8, -4).map(p => p.y))), good: 'up' },
      { label: 'Cash counted, last 4 weeks', value: money(sum(last(ccW, 4).map(p => p.y))), delta: pct(sum(last(ccW, 4).map(p => p.y)), sum(ccW.slice(-8, -4).map(p => p.y))), good: 'up' },
      { label: 'Gap to sales, last 4 weeks', value: money(sum(last(wnwW, 4).map(p => p.y))), sub: 'cash counted less customer sales' },
      { label: 'Days short (90d)', value: num(short.length), sub: money(shortSum), good: 'down' },
      { label: 'Days with no cash counted (90d)', value: num(noCash), good: 'down' },
    ],
    series: [
      { key: 'lw', title: 'Cash left by week (counted − bills − expenses)', unit: '₵', kind: 'bar', points: leftW, note: slopeNote(leftW, 'Cash left', 'week') },
      { key: 'cw', title: 'Cash counted by week', unit: '₵', kind: 'bar', points: ccW.map(p => ({ x: wkLabel(p.x), y: p.y })) },
      { key: 'ww', title: 'Gap: cash counted − customer sales, by week', unit: '₵', kind: 'bar', points: wnwW },
      { key: 'lm', title: 'Cash left by month', unit: '₵', kind: 'bar', points: leftM },
      { key: 'wm', title: 'Gap to sales by month', unit: '₵', kind: 'bar', points: wnwM },
      { key: 'wd', title: 'Gap by weekday (180 days)', unit: '₵', kind: 'bar', points: wd },
    ],
    tables: [{ title: 'Shortest days (90 days)', columns: ['Day', 'Gap'], rows: worst.filter(x => x.g < 0).map(x => [x.d, money(x.g)]) }],
  }
}

// ---------- Customers ----------
async function customers(): Promise<Analytics> {
  const [cu, taps, inv] = await Promise.all([
    rowsOf<{ id: number; code: string | null; name: string | null; created: string; phone: string | null; loc: string | null; email: string | null; wa: boolean | null; visited: string | null }>(sql`SELECT id, customer_id_code AS code, display_name AS name, created_at::date::text AS created, phone, location AS loc, email, whatsapp_group_added AS wa, last_visited::date::text AS visited FROM customers WHERE COALESCE(is_internal,false) = false`),
    rowsOf<{ d: string; code: string; amt: number }>(sql`SELECT tapped_at::date::text AS d, customer_id_code AS code, (price*COALESCE(quantity,1))::float8 AS amt FROM live_sale_taps WHERE NOT COALESCE(undone,false) AND customer_id_code IS NOT NULL AND tapped_at >= now() - interval '400 days'`),
    rowsOf<{ name: string | null; bal: number }>(sql`SELECT customer_name AS name, balance::float8 AS bal FROM invoices WHERE balance > 0.5 AND LOWER(status) NOT IN ('void','draft')`),
  ])
  const t = today(), mo = months(12), wk = weeks(26)
  const newM = bucket(cu, mo, r => monthOf(r.created), () => 1), newW = bucket(cu, wk, r => mondayOf(r.created), () => 1)
  const active30 = new Set(taps.filter(x => x.d >= addDays(t, -30)).map(x => x.code)), active90 = new Set(taps.filter(x => x.d >= addDays(t, -90)).map(x => x.code))
  const activeM = mo.map(m => ({ x: monLabel(m), y: new Set(taps.filter(x => monthOf(x.d) === m).map(x => x.code)).size }))
  const spendM = bucket(taps, mo, r => monthOf(r.d), r => r.amt)
  const first = new Map<string, string>(); for (const x of taps) if ((first.get(x.code) ?? '9') > x.d) first.set(x.code, x.d)
  const buyers90 = new Map<string, { n: number; amt: number }>(); for (const x of taps.filter(x => x.d >= addDays(t, -90))) { const v = buyers90.get(x.code) ?? { n: 0, amt: 0 }; v.n++; v.amt += x.amt; buyers90.set(x.code, v) }
  const repeat = Array.from(buyers90.values()).filter(v => v.n > 1).length
  const names = new Map(cu.map(c => [c.code ?? '', c.name ?? c.code ?? '']))
  const top = Array.from(buyers90.entries()).sort((a, b) => b[1].amt - a[1].amt).slice(0, 15).map(([k, v]) => { const p = sum(taps.filter(x => x.code === k && x.d < addDays(t, -90) && x.d >= addDays(t, -180)).map(x => x.amt)); return [names.get(k) ?? k, money(v.amt), num(v.n), sgn(pct(v.amt, p))] })
  const quiet = cu.filter(c => c.code && !active90.has(c.code) && taps.some(x => x.code === c.code)).length
  const owed = new Map<string, number>(); for (const r of inv) owed.set(r.name ?? '—', (owed.get(r.name ?? '—') ?? 0) + r.bal)
  const miss = (f: (c: typeof cu[number]) => boolean) => cu.filter(f).length
  return {
    page: 'customers', updated: new Date().toISOString(),
    notes: [
      trendWord(pct(sum(last(newM, 3).map(p => p.y)), sum(newM.slice(-6, -3).map(p => p.y))), 'New registrations over the last 3 months'),
      `${active90.size} named customers bought in the last 90 days; ${repeat} of them more than once (${active90.size ? Math.round((repeat / active90.size) * 100) : 0}% repeat).`,
      `${quiet} customers who bought before have been quiet for over 90 days.`,
      `Profile gaps: ${miss(c => !c.phone)} with no phone, ${miss(c => !c.loc)} with no location, ${miss(c => !c.email)} with no email, ${miss(c => !c.wa)} not in the WhatsApp group.`,
    ],
    kpis: [
      { label: 'Customers', value: num(cu.length), sub: `${num(newW[newW.length - 1].y)} new this week` },
      { label: 'New this month', value: num(newM[newM.length - 1].y), sub: `last month ${num(newM[newM.length - 2].y)}`, delta: pct(newM[newM.length - 1].y, newM[newM.length - 2].y), good: 'up' },
      { label: 'Bought in 30 days', value: num(active30.size), sub: `${active90.size} in 90 days` },
      { label: 'Repeat buyers (90d)', value: `${active90.size ? Math.round((repeat / active90.size) * 100) : 0}%`, sub: `${repeat} of ${active90.size}`, good: 'up' },
      { label: 'Owed to us', value: money(sum(Array.from(owed.values()))), sub: `${owed.size} customers`, good: 'down' },
    ],
    series: [
      { key: 'nm', title: 'New customers by month', unit: '#', kind: 'bar', points: newM.map(p => ({ x: monLabel(p.x), y: p.y })), note: slopeNote(newM, 'New customers', 'month') },
      { key: 'nw', title: 'New customers by week (last 26)', unit: '#', kind: 'bar', points: newW.map(p => ({ x: wkLabel(p.x), y: p.y })) },
      { key: 'am', title: 'Named customers who bought, by month', unit: '#', kind: 'bar', points: activeM },
      { key: 'sm', title: 'Named-customer spending by month', unit: '₵', kind: 'bar', points: spendM.map(p => ({ x: monLabel(p.x), y: p.y })) },
    ],
    tables: [
      { title: 'Top customers (90 days)', columns: ['Customer', '₵ 90d', 'Sales', 'vs prior 90d'], rows: top },
      { title: 'Owed to us', columns: ['Customer', 'Balance'], rows: Array.from(owed.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => [k, money(v)]) },
    ],
  }
}

// ---------- Vendors ----------
async function vendors(): Promise<Analytics> {
  const [v, b] = await Promise.all([
    rowsOf<{ name: string; created: string | null; phone: string | null; loc: string | null }>(sql`SELECT display_name AS name, imported_at::date::text AS created, phone, location AS loc FROM vendors WHERE COALESCE(is_internal,false) = false`),
    rowsOf<{ d: string; vendor: string | null; total: number; balance: number | null }>(sql`SELECT bill_date::text AS d, vendor_name AS vendor, total::float8 AS total, balance::float8 AS balance FROM bills WHERE bill_date >= (now() - interval '1100 days')::date`),
  ])
  const t = today(), mo = months(24)
  const active = mo.map(m => ({ x: monLabel(m), y: new Set(b.filter(r => monthOf(r.d) === m).map(r => r.vendor)).size }))
  const cur = b.filter(r => r.d >= addDays(t, -90)), prev = b.filter(r => r.d < addDays(t, -90) && r.d >= addDays(t, -180))
  const agg = (a: typeof b) => { const m = new Map<string, { amt: number; n: number; owed: number; last: string }>(); for (const r of a) { const k = r.vendor ?? '(no vendor)'; const x = m.get(k) ?? { amt: 0, n: 0, owed: 0, last: '' }; x.amt += r.total; x.n++; x.owed += Math.max(0, r.balance ?? 0); if (r.d > x.last) x.last = r.d; m.set(k, x) } return m }
  const c = agg(cur), p = agg(prev), all = agg(b.filter(r => r.d >= addDays(t, -365))), tot = sum(Array.from(c.values()).map(x => x.amt))
  const newV = Array.from(c.keys()).filter(k => !p.has(k) && !Array.from(agg(b.filter(r => r.d < addDays(t, -180))).keys()).includes(k)).length
  const dropped = Array.from(p.keys()).filter(k => !c.has(k)).length
  const shares = Array.from(c.values()).map(x => x.amt).sort((a, b2) => b2 - a)
  const hhi = tot ? Math.round(sum(shares.map(s => (s / tot) ** 2)) * 100) : 0
  return {
    page: 'vendors', updated: new Date().toISOString(),
    notes: [
      `${c.size} vendors were bought from in the last 90 days (${p.size} in the 90 before): ${newV} new, ${dropped} not used again.`,
      `The top vendor is ${tot ? Math.round((shares[0] / tot) * 100) : 0}% of spend; the top 3 are ${tot ? Math.round((sum(shares.slice(0, 3)) / tot) * 100) : 0}%. Concentration index ${hhi}/100 (higher means more reliance on few vendors).`,
      `${v.filter(x => !x.phone).length} vendors have no phone and ${v.filter(x => !x.loc).length} have no location recorded.`,
    ],
    kpis: [
      { label: 'Vendors in the book', value: num(v.length) },
      { label: 'Bought from (90d)', value: num(c.size), delta: pct(c.size, p.size) },
      { label: 'Spend (90d)', value: money(tot), delta: pct(tot, sum(Array.from(p.values()).map(x => x.amt))) },
      { label: 'Top 3 share', value: `${tot ? Math.round((sum(shares.slice(0, 3)) / tot) * 100) : 0}%`, sub: 'of 90-day spend' },
      { label: 'We owe', value: money(sum(b.map(r => Math.max(0, r.balance ?? 0)))), good: 'down' },
    ],
    series: [{ key: 'av', title: 'Vendors bought from, by month', unit: '#', kind: 'bar', points: active, note: slopeNote(active, 'Vendors used', 'month') }],
    tables: [
      { title: 'Vendors by spend (12 months)', columns: ['Vendor', '₵ 12m', 'Bills', 'Last bill', 'Owed', 'Last 90d vs prior'], rows: Array.from(all.entries()).sort((a, b2) => b2[1].amt - a[1].amt).slice(0, 20).map(([k, x]) => [k, money(x.amt), num(x.n), x.last, x.owed > 0.5 ? money(x.owed) : '—', sgn(pct(c.get(k)?.amt ?? 0, p.get(k)?.amt ?? 0))]) },
    ],
  }
}

// ---------- Team ----------
async function team(): Promise<Analytics> {
  const [tm, pen, sl] = await Promise.all([
    rowsOf<{ who: string; d: string; a: string | null; o: string | null }>(sql`SELECT LOWER(staff_name) AS who, work_date::text AS d, actual_in AS a, actual_out AS o FROM staff_times WHERE work_date >= (now() - interval '200 days')::date AND actual_in IS NOT NULL`),
    rowsOf<{ who: string; d: string; pts: number; reason: string }>(sql`SELECT LOWER(staff) AS who, day::text AS d, points::float8 AS pts, reason FROM staff_penalties WHERE kind='violation' AND status IN ('active','pending') AND day >= (now() - interval '200 days')::date::text`),
    rowsOf<{ who: string; d: string; amt: number }>(sql`SELECT LOWER(staff_name) AS who, tapped_at::date::text AS d, (price*COALESCE(quantity,1))::float8 AS amt FROM live_sale_taps WHERE NOT COALESCE(undone,false) AND tapped_at >= now() - interval '200 days'`),
  ])
  const t = today(), wk = weeks(16)
  const mins = (a: string | null, o: string | null) => { const p = (s: string | null) => { const m = (s ?? '').match(/(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null }; const x = p(a), y = p(o); return x != null && y != null && y > x ? y - x : 0 }
  const hours = bucket(tm, wk, r => mondayOf(r.d), r => mins(r.a, r.o) / 60), ptsW = bucket(pen, wk, r => mondayOf(r.d), r => r.pts), salesW = bucket(sl, wk, r => mondayOf(r.d), r => r.amt)
  const people = Array.from(new Set(tm.map(r => r.who))).sort()
  const rows = people.map(p => {
    const h = sum(tm.filter(r => r.who === p && r.d >= addDays(t, -28)).map(r => mins(r.a, r.o) / 60)), hp = sum(tm.filter(r => r.who === p && r.d < addDays(t, -28) && r.d >= addDays(t, -56)).map(r => mins(r.a, r.o) / 60))
    const s = sum(sl.filter(r => r.who === p && r.d >= addDays(t, -28)).map(r => r.amt)), sp = sum(sl.filter(r => r.who === p && r.d < addDays(t, -28) && r.d >= addDays(t, -56)).map(r => r.amt))
    const pt = sum(pen.filter(r => r.who === p && r.d >= addDays(t, -28)).map(r => r.pts)), ptp = sum(pen.filter(r => r.who === p && r.d < addDays(t, -28) && r.d >= addDays(t, -56)).map(r => r.pts))
    const days28 = new Set(tm.filter(r => r.who === p && r.d >= addDays(t, -28)).map(r => r.d)).size
    return [cap(p), num(h, 1), sgn(pct(h, hp)), num(days28), money(s), money(h > 0 ? s / h : 0), sgn(pct(s, sp)), num(pt, 1), pt > ptp ? '▲' : pt < ptp ? '▼' : '—']
  })
  return {
    page: 'team', updated: new Date().toISOString(),
    notes: [
      trendWord(last4(hours), 'Hours worked by the team over the last 4 weeks'), trendWord(last4(ptsW), 'Penalty points over the last 4 weeks'),
      slopeNote(salesW, 'Sales per week tapped by staff', 'week'),
    ].filter(Boolean),
    kpis: [
      { label: 'Hours, last 28 days', value: num(sum(tm.filter(r => r.d >= addDays(t, -28)).map(r => mins(r.a, r.o) / 60)), 0), delta: pct(sum(tm.filter(r => r.d >= addDays(t, -28)).map(r => mins(r.a, r.o) / 60)), sum(tm.filter(r => r.d < addDays(t, -28) && r.d >= addDays(t, -56)).map(r => mins(r.a, r.o) / 60))) },
      { label: 'Penalty points, 28 days', value: num(sum(pen.filter(r => r.d >= addDays(t, -28)).map(r => r.pts)), 0), delta: pct(sum(pen.filter(r => r.d >= addDays(t, -28)).map(r => r.pts)), sum(pen.filter(r => r.d < addDays(t, -28) && r.d >= addDays(t, -56)).map(r => r.pts))), good: 'down' },
      { label: 'Staff sales, 28 days', value: money(sum(sl.filter(r => r.d >= addDays(t, -28)).map(r => r.amt))), delta: pct(sum(sl.filter(r => r.d >= addDays(t, -28)).map(r => r.amt)), sum(sl.filter(r => r.d < addDays(t, -28) && r.d >= addDays(t, -56)).map(r => r.amt))), good: 'up' },
      { label: 'People who clocked in', value: num(people.length) },
    ],
    series: [
      { key: 'h', title: 'Hours worked by week (team)', unit: 'h', kind: 'bar', points: hours.map(p => ({ x: wkLabel(p.x), y: Math.round(p.y) })) },
      { key: 'p', title: 'Penalty points by week', unit: '#', kind: 'bar', points: ptsW.map(p => ({ x: wkLabel(p.x), y: p.y })) },
      { key: 's', title: 'Sales tapped by week (team)', unit: '₵', kind: 'bar', points: salesW.map(p => ({ x: wkLabel(p.x), y: Math.round(p.y) })) },
    ],
    tables: [{ title: 'Each person, last 28 days against the 28 before', columns: ['Person', 'Hours', 'vs prior', 'Days', 'Sales', '₵ / hour', 'vs prior', 'Points', 'Trend'], rows }],
  }
}


// ---------- Stock (Live) ----------
async function stock(): Promise<Analytics> {
  const [items, sold, bought, sales90] = await Promise.all([
    rowsOf<{ id: number; name: string; grp: string | null; ptype: string | null; soh: number | null; cp: number | null }>(sql`SELECT id, canonical_name AS name, cf_group AS grp, product_type AS ptype, stock_on_hand::float8 AS soh, adjusted_cost_price::float8 AS cp FROM items WHERE LOWER(COALESCE(status,'')) <> 'inactive'`),
    rowsOf<{ item_id: number; last: string }>(sql`SELECT item_id, MAX(d)::text AS last FROM (SELECT item_id, tapped_at::date AS d FROM live_sale_taps WHERE NOT COALESCE(undone,false) UNION ALL SELECT l.item_id, r.receipt_date FROM sales_receipt_lines l JOIN sales_receipts r ON r.id = l.receipt_id) x WHERE item_id IS NOT NULL GROUP BY 1`),
    rowsOf<{ item_id: number; last: string }>(sql`SELECT l.item_id, MAX(b.bill_date)::text AS last FROM bill_lines l JOIN bills b ON b.id = l.bill_id WHERE l.item_id IS NOT NULL GROUP BY 1`),
    rowsOf<{ item_id: number; amt: number }>(sql`SELECT item_id, SUM(amt)::float8 AS amt FROM (SELECT item_id, price*COALESCE(quantity,1) AS amt FROM live_sale_taps WHERE NOT COALESCE(undone,false) AND tapped_at >= now() - interval '90 days' UNION ALL SELECT l.item_id, l.item_total FROM sales_receipt_lines l JOIN sales_receipts r ON r.id = l.receipt_id WHERE r.receipt_date >= (now() - interval '90 days')::date) x WHERE item_id IS NOT NULL GROUP BY 1`),
  ])
  const t = today()
  const lastSold = new Map(sold.map(r => [r.item_id, r.last])), lastBought = new Map(bought.map(r => [r.item_id, r.last])), rev = new Map(sales90.map(r => [r.item_id, r.amt]))
  const goods = items.filter(i => i.ptype !== 'service'), services = items.filter(i => i.ptype === 'service')
  const daysSince = (d: string | undefined) => (d ? Math.floor((new Date(`${t}T00:00:00Z`).getTime() - new Date(`${d}T00:00:00Z`).getTime()) / DAY) : null)
  const tied = (i: typeof items[number]) => Math.max(0, i.soh ?? 0) * (i.cp ?? 0)
  const inStock = goods.filter(i => (i.soh ?? 0) > 0)
  const slow = inStock.filter(i => { const d = daysSince(lastSold.get(i.id)); return d == null || d >= 60 }).sort((a, b) => tied(b) - tied(a))
  const neg = goods.filter(i => (i.soh ?? 0) <= 0 && lastSold.has(i.id)).sort((a, b) => (a.soh ?? 0) - (b.soh ?? 0))
  const byGroup = new Map<string, { n: number; units: number; val: number }>(); for (const i of inStock) { const k = i.grp ?? '(no group)'; const v = byGroup.get(k) ?? { n: 0, units: 0, val: 0 }; v.n++; v.units += i.soh ?? 0; v.val += tied(i); byGroup.set(k, v) }
  const totalVal = sum(Array.from(byGroup.values()).map(v => v.val))
  const groups = Array.from(byGroup.entries()).sort((a, b) => b[1].val - a[1].val)
  const leastOf = (list: typeof items, n = 15) => list.map(i => ({ i, r: rev.get(i.id) ?? 0 })).sort((a, b) => a.r - b.r).slice(0, n).map(x => [x.i.name, money(x.r), x.i.ptype === 'service' ? '—' : num(x.i.soh ?? 0), lastSold.get(x.i.id) ?? 'never'])
  const grpRev = new Map<string, number>(); for (const i of items) { const k = i.grp ?? '(no group)'; grpRev.set(k, (grpRev.get(k) ?? 0) + (rev.get(i.id) ?? 0)) }
  const unbought = goods.filter(i => lastSold.has(i.id) && (daysSince(lastSold.get(i.id)) ?? 999) <= 365).map(i => ({ i, d: daysSince(lastBought.get(i.id)) })).sort((a, b) => (b.d ?? 9999) - (a.d ?? 9999)).slice(0, 15).map(x => [x.i.name, lastBought.get(x.i.id) ?? 'never', x.d == null ? '—' : num(x.d), num(x.i.soh ?? 0)])
  const slowVal = sum(slow.map(tied))
  return {
    page: 'stock', updated: new Date().toISOString(),
    notes: [
      `Stock on the shelf is worth ${money(totalVal)} at cost across ${inStock.length} goods items. ${money(slowVal)} (${totalVal ? Math.round((slowVal / totalVal) * 100) : 0}%) of it has not sold in 60 days or more: ${slow.length} items.`,
      groups[0] ? `The largest holding is ${groups[0][0]} at ${money(groups[0][1].val)} (${totalVal ? Math.round((groups[0][1].val / totalVal) * 100) : 0}% of stock value).` : '',
      `${neg.length} goods items that have sold are at or below zero stock: count them and find the cause.`,
      'Stock value has no history kept, so this page shows today as it stands: trends for what sells are on the Sales Analytics page.',
    ].filter(Boolean),
    kpis: [
      { label: 'Stock value (at cost)', value: money(totalVal), sub: `${inStock.length} items in stock` },
      { label: 'Not sold in 60 days', value: money(slowVal), sub: `${slow.length} items`, good: 'down' },
      { label: 'At or below zero', value: num(neg.length), good: 'down' },
      { label: 'Goods items', value: num(goods.length), sub: `${num(services.length)} services` },
      { label: 'Goods sales, 90 days', value: money(sum(goods.map(i => rev.get(i.id) ?? 0))), sub: `services ${money(sum(services.map(i => rev.get(i.id) ?? 0)))}` },
    ],
    series: [
      { key: 'sv', title: 'Stock value by group (₵ at cost, top 14)', unit: '₵', kind: 'bar', points: groups.slice(0, 14).map(([k, v]) => ({ x: k.slice(0, 9), y: Math.round(v.val) })) },
      { key: 'gr', title: 'Sales by group, last 90 days (₵, top 14)', unit: '₵', kind: 'bar', points: Array.from(grpRev.entries()).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => ({ x: k.slice(0, 9), y: Math.round(v) })) },
    ],
    tables: [
      { title: 'Slow-moving stock (in stock, not sold for 60+ days)', columns: ['Item', 'Stock', 'Tied ₵', 'Last sold', 'Days'], rows: slow.slice(0, 25).map(i => [i.name, num(i.soh ?? 0), money(tied(i)), lastSold.get(i.id) ?? 'never', (daysSince(lastSold.get(i.id)) ?? '—').toString()]) },
      { title: 'Stock value by group', columns: ['Group', 'Items', 'Units', 'Value ₵', 'Share'], rows: groups.map(([k, v]) => [k, num(v.n), num(v.units), money(v.val), `${totalVal ? Math.round((v.val / totalVal) * 1000) / 10 : 0}%`]) },
      { title: 'At or below zero stock (goods that have sold)', columns: ['Item', 'Stock', 'Group'], rows: neg.slice(0, 40).map(i => [i.name, num(i.soh ?? 0, 1), i.grp ?? '—']) },
      { title: 'Services with the least sales (90 days)', columns: ['Service', '₵ 90d', 'Stock', 'Last sold'], rows: leastOf(services) },
      { title: 'Goods with the least sales (90 days)', columns: ['Item', '₵ 90d', 'Stock', 'Last sold'], rows: leastOf(inStock) },
      { title: 'Groups with the least sales (90 days)', columns: ['Group', '₵ 90d'], rows: Array.from(grpRev.entries()).sort((a, b) => a[1] - b[1]).slice(0, 12).map(([k, v]) => [k, money(v)]) },
      { title: 'Goods longest unbought (that sold in the last year)', columns: ['Item', 'Last bought', 'Days', 'Stock'], rows: unbought },
    ],
  }
}

const builders: Record<string, () => Promise<Analytics>> = { stock, sales, count: counts, bills, orders: bills, expenses, cash, profit: cash, customers, vendors, team }
const cache = new Map<string, { at: number; data: Analytics }>()
export async function analyticsFor(page: string): Promise<Analytics | null> {
  const fn = builders[page]; if (!fn) return null
  const hit = cache.get(page); if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.data
  const data = await fn(); cache.set(page, { at: Date.now(), data }); return data
}
export const ANALYTICS_PAGES = Object.keys(builders)
