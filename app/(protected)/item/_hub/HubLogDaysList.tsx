'use client'
import { useMemo } from 'react'
import { useDayMoney } from '../_components/DayMoney'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import type { Tap } from './hubShared'
import type { HubCtx } from './useHubState'

// The Sales Log's days as a list: one row per day, swipe pages that each answer a question, flag and information chips. The same engine as Live.
type Row = {
  date: string; sales: number; gprofit: number; margin: number | null; cash: number | null; gap: number | null; rcpt: number
  bills: number | null; exp: number | null; loss: number | null; net: number | null
  bankConfirmed: boolean; bankPending: boolean; bankEst: number | null
  noCash: boolean; wnw: boolean; dup: boolean
}
const c0 = (v: number) => `₵${Math.round(v).toLocaleString('en-GH')}`
const dash = <span className="text-gray-300">—</span>
const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const sgn = (v: number) => (v > 0 ? `+${c0(v)}` : v < 0 ? `-${c0(Math.abs(v))}` : '₵0')

const COLS: Record<string, EngineCol<Row>> = {
  sales: { label: 'Sales', w: 70, tip: 'Everything sold that day', render: r => <span className="font-semibold text-blue-700">{c0(r.sales)}</span>, sort: r => r.sales },
  cash: { label: 'Cash', w: 66, tip: 'Cash counted on the walk-in receipt', render: r => (r.cash != null ? <span className="text-gray-800">{c0(r.cash)}</span> : r.noCash ? <span className="font-bold text-red-600">none</span> : dash), sort: r => r.cash },
  gap: { label: 'Gap', w: 62, tip: 'Cash counted minus the walk-in receipt total (negative: cash is short)', render: r => (r.gap == null ? dash : <span className={r.gap < -0.5 ? 'font-bold text-red-600' : r.gap > 0.5 ? 'text-green-600' : 'text-gray-500'}>{sgn(r.gap)}</span>), sort: r => r.gap },
  rcpt: { label: 'Sales #', w: 54, tip: 'Number of sale lines', render: r => <span className="text-gray-700">{r.rcpt}</span>, sort: r => r.rcpt },
  bills: { label: 'Bills', w: 62, tip: 'Bills paid for goods that day', render: r => (r.bills ? <span className="text-gray-800">{c0(r.bills)}</span> : dash), sort: r => r.bills },
  exp: { label: 'Expenses', w: 66, tip: 'Expenses paid that day', render: r => (r.exp ? <span className="text-gray-800">{c0(r.exp)}</span> : dash), sort: r => r.exp },
  loss: { label: 'Loss', w: 58, tip: 'Stock lost that day (from counts)', render: r => (r.loss ? <span className="font-bold text-red-600">{c0(r.loss)}</span> : dash), sort: r => r.loss },
  gprofit: { label: 'Goods profit', w: 78, tip: 'Sales minus the cost of what was sold', render: r => <span className={r.gprofit < 0 ? 'font-bold text-red-600' : 'text-green-700'}>{c0(r.gprofit)}</span>, sort: r => r.gprofit },
  margin: { label: 'Margin', w: 56, tip: 'Goods profit as a share of sales', render: r => (r.margin == null ? dash : <span className={r.margin <= 0 ? 'font-bold text-red-600' : r.margin < 20 ? 'text-amber-600' : 'text-gray-700'}>{r.margin}%</span>), sort: r => r.margin },
  net: { label: 'Net', w: 66, tip: 'Cash counted, minus bills and expenses, minus the loss', render: r => (r.net == null ? dash : <span className={r.net < 0 ? 'font-bold text-red-600' : 'text-green-700'}>{sgn(r.net)}</span>), sort: r => r.net },
  nocash: { label: 'Cash', w: 50, tip: 'Flag: no cash counted that day', render: r => (r.noCash ? <span className="font-bold text-red-600">⚠</span> : dash) },
  wnw: { label: 'Walk-in', w: 56, tip: 'Flag: too many sales to the walk-in customer', render: r => (r.wnw ? <span className="font-bold text-orange-600">⚠</span> : dash) },
  dup: { label: 'Dupes', w: 52, tip: 'Flag: a receipt recorded twice', render: r => (r.dup ? <span className="font-bold text-orange-600">⚠</span> : dash) },
  bank: { label: 'Bank', w: 78, tip: 'Bank: ✓ when confirmed, an amber estimate while it is still to confirm', render: r => (r.bankConfirmed ? <span className="font-bold text-green-700">✓</span> : r.bankPending ? <span className="font-semibold text-amber-600">{r.bankEst != null ? c0(r.bankEst) : 'to confirm'}</span> : dash), sort: r => (r.bankConfirmed ? 2 : r.bankPending ? 1 : 0) },
}
const page = (title: string, line: string, keys: string[], how: { what: string; text: string }[]): EnginePage => ({ title, line, keys, how })
const PAGES: EnginePage[] = [
  page('What came in?', 'Sales and the cash counted for each day. Tap a day to open it.', ['sales', 'cash', 'gap', 'rcpt'], [
    { what: 'Sales', text: 'Everything sold that day.' }, { what: 'Cash', text: 'The cash counted. Red "none" means nobody entered it: tap the day and enter it.' },
    { what: 'Gap', text: 'Cash counted minus the walk-in receipt. Red means cash is short.' }, { what: 'Sales #', text: 'How many sale lines the day has.' }]),
  page('What went out?', 'Bills, expenses and stock lost, day by day.', ['bills', 'exp', 'loss'], [
    { what: 'Bills', text: 'Goods paid for that day.' }, { what: 'Expenses', text: 'Expenses paid that day.' }, { what: 'Loss', text: 'Stock lost, found at counts.' }]),
  page('Did we make money?', 'Goods profit is sales minus cost. Net is what is left after bills, expenses and loss.', ['gprofit', 'margin', 'net'], [
    { what: 'Goods profit', text: 'Sales minus the cost of what was sold.' }, { what: 'Margin', text: 'Goods profit as a share of sales. Amber under 20%.' }, { what: 'Net', text: 'Cash counted, minus bills and expenses, minus the loss. Red means the day lost money.' }]),
  page("What's wrong?", 'Tap a day with a ⚠ to open it and fix it.', ['nocash', 'wnw', 'dup', 'bank'], [
    { what: 'Cash', text: 'No cash was counted for that day.' }, { what: 'Walk-in', text: 'Too many sales were recorded to the walk-in customer, not to a named customer.' },
    { what: 'Dupes', text: 'A receipt was recorded twice.' }, { what: 'Bank', text: 'Whether the bank was confirmed for that day.' }]),
]
const fix = (title: string, line: string, keys: string[], how: { what: string; text: string }[] = []): EnginePage => ({ title, line, keys, how })
const CHIPS: EngineChip<Row>[] = [
  { key: 'nocash', kind: 'flag', label: 'No cash recorded', test: r => r.noCash, sort: { key: 'sales', dir: -1 }, fix: fix('Days with no cash counted', 'Tap a day and enter the cash counted. The biggest days first.', ['sales', 'cash', 'rcpt']) },
  { key: 'bank', kind: 'flag', label: 'Bank to confirm', test: r => r.bankPending, fix: fix('Bank to confirm', 'Tap a day and confirm the bank for it.', ['sales', 'cash', 'bank']) },
  { key: 'wnw', kind: 'flag', label: 'High walk-in share', test: r => r.wnw, sort: { key: 'sales', dir: -1 }, fix: fix('Too many walk-in sales', 'Tap the day and name the customers who bought.', ['sales', 'cash', 'gap']) },
  { key: 'dup', kind: 'flag', label: 'Duplicate receipts', test: r => r.dup, fix: fix('Duplicate receipts', 'Tap the day and remove the receipt that was recorded twice.', ['sales', 'rcpt']) },
  { key: 'loss', kind: 'info', label: 'With loss', test: r => (r.loss ?? 0) > 0, sort: { key: 'loss', dir: -1 }, fix: fix('Days with stock loss', 'Biggest losses first. Tap a day to see where it came from.', ['loss', 'sales', 'net']) },
  { key: 'losing', kind: 'info', label: 'Losing days', test: r => (r.net ?? 0) < 0, sort: { key: 'net', dir: 1 }, fix: fix('Days that lost money', 'Net below zero, worst first.', ['net', 'sales', 'bills', 'exp']) },
  { key: 'confirmed', kind: 'info', label: 'Bank confirmed', test: r => r.bankConfirmed, fix: fix('Bank confirmed days', 'Days whose bank was confirmed.', ['bank', 'cash']) },
]

export default function HubLogDaysList({ h, onOpenDay }: { h: HubCtx; onOpenDay: (date: string) => void }) {
  const { days: money } = useDayMoney()
  const flags = h.globalFlags as Record<string, { receipt_date?: string }[] | undefined> | null
  const rows: Row[] = useMemo(() => {
    const dates = (k: string) => new Set((flags?.[k] ?? []).map(x => String(x.receipt_date ?? '').slice(0, 10)))
    const noCash = dates('noCash'), wnw = dates('highWnw'), dup = dates('dupReceipts')
    return h.logDays.map(([date, logDay]) => {
      const dateTaps = (logDay.taps || []).filter((t): t is Tap => t != null)
      const recTotal = logDay.lines.reduce((s, l) => s + Number(l.item_total ?? 0), 0)
      const recProfit = logDay.lines.reduce((s, l) => { const cp = l.item_id ? h.liveCostPriceByItemId.get(l.item_id) : undefined; return s + (cp !== undefined && l.quantity != null ? Number(l.item_total ?? 0) - cp * Number(l.quantity) : 0) }, 0)
      const live = dateTaps.filter(t => !t.undone)
      const sales = live.reduce((s, t) => s + Number(t.price) * t.quantity, 0) + recTotal + h.jobMoneyOn(date)
      const gprofit = live.reduce((s, t) => s + (Number(t.price) - (h.liveCostPriceByItemId.get(t.item_id) ?? 0)) * t.quantity, 0) + recProfit
      const wicRec = logDay.receipts.find(r => !r.is_gmc) ?? null
      const wic = dateTaps.filter(t => !t.is_gmc)
      const rid = wicRec?.id ?? wic.find(t => t.receipt_id)?.receipt_id ?? null
      const ccRaw = wicRec ? wicRec.cash_counted : wic.find(t => t.receipt_id === rid)?.receipt_cash_counted
      const cash = ccRaw === null || ccRaw === undefined || ccRaw === '' ? null : Number(ccRaw)
      const rtRaw = wicRec ? wicRec.total : wic.find(t => t.receipt_id === rid)?.receipt_total
      const wicTotal = rtRaw !== null && rtRaw !== undefined && rtRaw !== '' ? Number(rtRaw) : wic.filter(t => !t.undone).reduce((s, t) => s + Number(t.price) * t.quantity, 0)
      const m = money.get(date), pl = m?.pl ?? null, bank = m?.bank ?? null
      return {
        date, sales, gprofit, margin: sales > 0 ? Math.round((gprofit / sales) * 100) : null, cash, gap: cash != null ? cash - wicTotal : null, rcpt: live.length + logDay.lines.length,
        bills: pl ? pl.bills : null, exp: pl ? pl.expenses : null, loss: pl ? pl.loss : null, net: pl ? pl.profit : null,
        bankConfirmed: !!bank && bank.total != null, bankPending: !!bank && bank.total == null, bankEst: bank?.running ?? null,
        noCash: noCash.has(date), wnw: wnw.has(date), dup: dup.has(date),
      }
    })
  }, [h.logDays, h.liveCostPriceByItemId, h.jobMoneyOn, money, flags])

  return (
    <ListEngine<Row> rows={rows} rowKey={r => r.date} leftHeader="Day" leftWidth={110}
      leftCell={r => <span className="min-w-0 truncate pl-2 font-semibold text-blue-700">{dayLabel(r.date)}</span>}
      cols={COLS} pages={PAGES} chips={CHIPS} onRowClick={r => onOpenDay(r.date)}
      edgeClass={r => (r.noCash ? 'border-l-red-500' : r.dup || r.wnw ? 'border-l-orange-400' : r.bankPending ? 'border-l-amber-400' : 'border-l-transparent')}
      emptyText="No days match." />
  )
}
