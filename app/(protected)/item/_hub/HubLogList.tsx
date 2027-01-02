'use client'
import PageAnalytics from '@/components/PageAnalytics'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { fmtTime } from '@/lib/fmtDate'
import { usePersisted } from '@/lib/usePersisted'
import { useDayMoney, openBankConfirm, refreshDayMoney } from '../_components/DayMoney'
import dynamic from 'next/dynamic'
import { LogFlagLists, SalesDaysSection, LiveSaleAnalyticsSection } from './hubShared'
const MoneySummary = dynamic(() => import('../_components/MoneySummary'), { ssr: false })
const BiggestLosses = dynamic(() => import('../_components/BiggestLosses'), { ssr: false })
import { PartyLink } from './HubPartyLink'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { InfoSheet, ItemLink, InlineField } from './HubListKit'
import { uploadAttachment } from '../_components/attachmentsShared'
import type { Tap } from './hubShared'
import type { HubCtx } from './useHubState'

// The Sales Log as one list on the shared engine: a row per day, and each day expands in place to show its sales.
// A day row shows the day's money; a sale row shows the sale. Both read down the same five pages.
type Row = {
  kind: 'day' | 'sale'; key: string; date: string; isTotal?: boolean; noAtt?: boolean; files?: { url: string; name: string; type?: string }[]; missing?: boolean; waBy?: { who: string; sent: number; total: number }[]; waWeekStart?: string; nDays?: number; isPeriod?: boolean; label?: string; sub?: string
  // day
  wic?: number; gmcAmt?: number; sales?: number; gprofit?: number; margin?: number | null; cash?: number | null; gap?: number | null; rcpt?: number; bills?: number | null; exp?: number | null; loss?: number | null; net?: number | null
  rid?: number | null; bankConfirmed?: boolean; bankPending?: boolean; bankEst?: number | null; bankParts?: { bank: number; momo: number; physical: number } | null; noCash?: boolean; wnw?: boolean; dup?: boolean
  // sale
  rec?: boolean; ts?: string; item?: string; itemId?: number | null; qty?: number | null; price?: number | null; total?: number; cost?: number | null; profit?: number | null
  customer?: string | null; staff?: string; stock?: number | null; undone?: boolean; gmc?: boolean; tap?: Tap | null
  okIds?: number[]
  kids?: Row[]
}
const c0 = (v: number) => `₵${Math.round(v).toLocaleString('en-GH')}`
const c2 = (v: number) => `₵${v.toLocaleString('en-GH', { maximumFractionDigits: 2 })}`
const sgn = (v: number) => (v > 0 ? `+${c0(v)}` : v < 0 ? `-${c0(Math.abs(v))}` : '₵0')
const dash = <span className="text-gray-300">—</span>
const yy = (d: string) => `'${d.slice(2, 4)}`   // the year as two digits: '23
const dayLabel = (d: string) => `${new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })} ${yy(d)}`
const MON_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayShort = (d: string) => `${new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })} ${yy(d)}`
// Staff in a list are their initials (J would be two people, so Joe and James take two letters).
const initials = (n: string | null | undefined) => { const s = String(n ?? '').trim(); return !s ? '—' : /^j/i.test(s) ? s.slice(0, 2).charAt(0).toUpperCase() + s.slice(1, 2).toLowerCase() : s.charAt(0).toUpperCase() }
const nm = (n: string | null | undefined) => (n ? n.charAt(0).toUpperCase() + n.slice(1) : '')
const isDay = (r: Row) => r.kind === 'day'
const trueProfit = (r: Row): number | null => (r.gprofit == null ? null : r.gprofit - (r.exp ?? 0) - (r.loss ?? 0))
const cashLeft = (r: Row): number | null => (r.cash == null ? null : r.cash - (r.bills ?? 0) - (r.exp ?? 0))
const belowCost = (r: Row) => r.kind === 'sale' && !r.rec && !r.undone && r.profit != null && r.profit <= 0

// The WhatsApp law is a weekly one: at least half of the goods sales of a week (Monday to Sunday) are sent to the customer on WhatsApp. So only the OPEN week can still be fixed; older weeks are a result, not a flag.
const WA = { services: new Set<number>(), open: '' }
const mondayOfIso = (iso: string) => { const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10) }
const isWeekday = (_iso: string) => true   // the law counts the whole week, Monday to Sunday
const waGoods = (r: Row) => r.kind === 'sale' && !r.rec && !r.undone && !!r.tap && !r.gmc && !(r.itemId != null && WA.services.has(r.itemId)) && isWeekday(r.date)
const initialOf = (n: string) => (n.length <= 2 ? n : n.charAt(0).toUpperCase() + n.slice(1, 2))
const waLeft = (total: number, sent: number) => Math.max(0, Math.ceil(total / 2) - sent)
// Where each calculated column comes from (201, 2 Jan 2027): the owner holds the header to read it.
const ORIGIN_WIC = { made: 'Added up from the sales to customers that day, not counting GMC use in the shop.', links: [] as { label: string; go: () => void }[] }
const ORIGIN_GMC = { made: 'Added up from the GMC sales that day: goods taken for use in the shop.', links: [] as { label: string; go: () => void }[] }
const ORIGIN_WNW = { made: 'Cash counted that day minus Total WIC. Negative means the cash is short.', links: [] as { label: string; go: () => void }[] }
const ORIGIN_BILLS = { made: 'Goods bills paid that day, from Bills.', links: [] as { label: string; go: () => void }[] }
const ORIGIN_EXP = { made: 'Expenses paid that day, from Expenses.', links: [] as { label: string; go: () => void }[] }
const ORIGIN_LOSS = { made: 'Goods lost, found when items were counted (Counts).', links: [] as { label: string; go: () => void }[] }
const ORIGIN_PROFIT = { made: 'Sales minus the cost of what was sold. Customer sales only.', links: [] as { label: string; go: () => void }[] }
const ORIGIN_MARGIN = { made: 'Profit as a share of the total sold.', links: [] as { label: string; go: () => void }[] }
const ORIGIN_NET = { made: 'Cash counted minus bills, minus expenses, minus the loss.', links: [] as { label: string; go: () => void }[] }
const COLS: Record<string, EngineCol<Row>> = {
  type: { label: 'Type', w: 50, tip: 'WIC: sold to a customer. GMC: taken for use in the shop. REC: a line from the day receipt.', render: r => (r.kind !== 'sale' ? null : <span className={`rounded px-1 text-[10px] font-bold ${r.gmc ? 'bg-purple-100 text-purple-700' : r.rec ? 'bg-gray-200 text-gray-600' : 'bg-blue-100 text-blue-700'}`}>{r.gmc ? 'GMC' : r.rec ? 'REC' : 'WIC'}</span>), sort: r => (r.kind === 'sale' ? (r.gmc ? 'GMC' : r.rec ? 'REC' : 'WIC') : null) },
  total: { label: 'Total WIC', w: 58, origin: ORIGIN_WIC, tip: 'A day: what was sold to customers (WIC), not counting GMC use in the shop. A sale: price times quantity.', render: r => (isDay(r) ? <span className="font-semibold text-blue-700">{c0(r.wic ?? 0)}</span> : r.gmc ? dash : <span className={`${r.undone ? 'text-red-600 line-through' : 'text-blue-700'}`}>{c2(r.total ?? 0)}</span>), sort: r => (isDay(r) ? r.wic ?? 0 : r.gmc ? null : r.total ?? 0) },
  gmctotal: { label: 'Total GMC', w: 58, origin: ORIGIN_GMC, tip: 'A day: what was taken for use in the shop (GMC). A sale: the amount, when it is a GMC sale.', render: r => (isDay(r) ? (r.gmcAmt ? <span className="font-semibold text-purple-700">{c0(r.gmcAmt)}</span> : dash) : r.gmc ? <span className={`${r.undone ? 'text-red-600 line-through' : 'text-purple-700'}`}>{c2(r.total ?? 0)}</span> : dash), sort: r => (isDay(r) ? r.gmcAmt ?? 0 : r.gmc ? r.total ?? 0 : null) },
  cash: { label: 'CC', w: 62, tip: 'A day: the cash counted on the walk-in receipt', render: r => (!isDay(r) ? null : r.cash != null ? <span className="text-gray-800">{c0(r.cash)}</span> : r.noCash ? <span className="font-bold text-red-600">none</span> : dash), sort: r => (isDay(r) ? r.cash ?? null : null) },
  gap: { label: 'WNW', w: 58, origin: ORIGIN_WNW, tip: 'A day: cash counted minus Total WIC (negative: cash is short)', render: r => (!isDay(r) ? null : r.gap == null ? dash : <span className={r.gap < -0.5 ? 'font-bold text-red-600' : r.gap > 0.5 ? 'text-green-600' : 'text-gray-500'}>{sgn(r.gap)}</span>), sort: r => (isDay(r) ? r.gap ?? null : null) },
  count: { label: 'Qty', w: 32, tip: 'A sale: the quantity.', render: r => (isDay(r) ? null : r.qty != null ? <span className="text-gray-800">{r.qty}</span> : dash), sort: r => (isDay(r) ? r.rcpt ?? 0 : r.qty ?? null) },
  time: { label: 'Time', w: 60, tip: 'When the sale was tapped', render: r => (r.kind === 'sale' && !r.rec && r.ts ? <span className="text-gray-700">{fmtTime(r.ts)}</span> : null) },
  customer: { align: 'left', label: 'Customer', w: 140, tip: 'Who bought', render: r => (r.kind !== 'sale' ? null : r.customer ? <PartyLink kind="customer" name={r.customer} className="block text-green-800" /> : !r.rec && !r.undone ? <span className="text-gray-400">＋ walk-in</span> : dash) },
  staff: { label: 'Staff', w: 34, tip: 'Who tapped the sale', render: r => (r.kind === 'sale' ? <span className="text-gray-700" title={r.staff ?? ''}>{initials(r.staff)}</span> : null) },
  stock: { label: 'Stock', w: 36, tip: 'Stock left after the sale', render: r => (r.kind === 'sale' ? (r.stock != null ? <span className="text-gray-700">{Math.ceil(r.stock)}</span> : dash) : null) },
  bills: { label: 'Bills', w: 60, origin: ORIGIN_BILLS, tip: 'A day: goods bills paid', render: r => (isDay(r) ? (r.bills ? <span className="text-gray-800">{c0(r.bills)}</span> : dash) : null), sort: r => (isDay(r) ? r.bills ?? null : null) },
  exp: { label: 'Expenses', w: 66, origin: ORIGIN_EXP, tip: 'A day: expenses paid', render: r => (isDay(r) ? (r.exp ? <span className="text-gray-800">{c0(r.exp)}</span> : dash) : null), sort: r => (isDay(r) ? r.exp ?? null : null) },
  loss: { label: 'GDS LOSS', w: 72, origin: ORIGIN_LOSS, tip: 'A day: goods (stock) lost, found at counts', render: r => (isDay(r) ? (r.loss ? <span className="font-bold text-red-600">{c0(r.loss)}</span> : dash) : null), sort: r => (isDay(r) ? r.loss ?? null : null) },
  price: { label: 'SP', w: 46, tip: 'A sale: the Selling Price (SP)', render: r => (r.kind === 'sale' ? (r.price != null ? <span className="text-blue-700">{c2(r.price)}</span> : dash) : null) },
  cost: { label: 'Cost', w: 46, tip: 'A sale: what the item costs us', render: r => (r.kind === 'sale' ? (r.cost != null ? <span className="text-gray-700">{c2(r.cost)}</span> : dash) : null) },
  profit: { label: 'Profit', w: 50, origin: ORIGIN_PROFIT, tip: 'Profit on customer sales (WIC): sales minus the cost of what was sold. GMC use in the shop is not counted', render: r => { const v = isDay(r) ? r.gprofit : r.profit; return v == null ? dash : <span className={v < 0 ? 'font-bold text-red-600' : 'text-emerald-700'}>{isDay(r) ? c0(v) : c2(v)}</span> }, sort: r => (isDay(r) ? r.gprofit ?? null : r.profit ?? null) },
  margin: { label: 'Margin', w: 44, origin: ORIGIN_MARGIN, tip: 'Profit as a share of the total. Amber under 20%.', render: r => { const v = isDay(r) ? r.margin : (r.profit != null && (r.total ?? 0) > 0 ? Math.round((r.profit / (r.total ?? 1)) * 100) : null); return v == null ? dash : <span className={v <= 0 ? 'font-bold text-red-600' : v < 20 ? 'text-amber-600' : 'text-gray-700'}>{v}%</span> } },
  net: { label: 'Net', w: 62, origin: ORIGIN_NET, tip: 'A day: cash counted, minus bills and expenses, minus the loss', render: r => (isDay(r) ? (r.net == null ? dash : <span className={r.net < 0 ? 'font-bold text-red-600' : 'text-green-700'}>{sgn(r.net)}</span>) : null), sort: r => (isDay(r) ? r.net ?? null : null) },
  nocash: { label: 'CC', w: 46, tip: 'Fix task: no cash counted that day', render: r => (isDay(r) ? (r.noCash ? <span className="font-bold text-red-600">⚠</span> : dash) : null) },
  wnw: { label: 'Walk-in', w: 46, tip: 'Fix task: too many sales to the walk-in customer', render: r => (isDay(r) ? (r.wnw ? <span className="font-bold text-orange-600">⚠</span> : dash) : null) },
  dup: { label: 'Dupes', w: 40, tip: 'Fix task: a receipt recorded twice', render: r => (isDay(r) ? (r.dup ? <span className="font-bold text-orange-600">⚠</span> : dash) : null) },
  bank: { label: 'CAB', w: 72, tip: 'Bank: ✓ confirmed, an amber estimate while it is still to confirm', render: r => (isDay(r) ? (r.bankConfirmed ? <span className="font-bold text-green-700">✓</span> : r.bankPending ? <span className="font-semibold text-amber-600">{r.bankEst != null ? c0(r.bankEst) : 'confirm'}</span> : dash) : null) },
  cbank: { label: 'Bank', w: 62, tip: 'The bank money confirmed for the day', render: r => (isDay(r) ? (r.bankParts ? <span className="font-semibold text-green-700">{c0(r.bankParts.bank)}</span> : r.bankPending ? <span className="text-amber-600">to confirm</span> : dash) : null), sort: r => (isDay(r) ? r.bankParts?.bank ?? null : null) },
  cmomo: { label: 'MoMo', w: 62, tip: 'The mobile money confirmed for the day', render: r => (isDay(r) ? (r.bankParts ? <span className="font-semibold text-green-700">{c0(r.bankParts.momo)}</span> : r.bankPending ? <span className="text-amber-600">to confirm</span> : dash) : null), sort: r => (isDay(r) ? r.bankParts?.momo ?? null : null) },
  cphys: { label: 'Physical', w: 68, tip: 'The cash in hand confirmed for the day', render: r => (isDay(r) ? (r.bankParts ? <span className="font-semibold text-green-700">{c0(r.bankParts.physical)}</span> : r.bankPending ? <span className="text-amber-600">to confirm</span> : dash) : null), sort: r => (isDay(r) ? r.bankParts?.physical ?? null : null) },
  sale: { label: 'Sale', w: 60, tip: 'Fix task on a sale: sold at or under cost, for nothing, or cancelled', render: r => (r.kind !== 'sale' ? null : r.undone ? <span className="font-bold text-red-600">cancelled</span> : r.total === 0 ? <span className="font-bold text-red-600">⚠ zero</span> : belowCost(r) ? <span className="font-bold text-purple-700">⚠ cost</span> : null) },
}
const how = (a: string, b: string) => ({ what: a, text: b })
// One list, one set of columns: a column that means one thing on a day row and another on a sale row.
const dual = (label: string, w: number, tip: string, dayKey: string, saleKey: string): EngineCol<Row> => ({
  label, w, tip, names: label.split(' / ') as [string, string],
  render: r => (isDay(r) ? COLS[dayKey].render(r) : COLS[saleKey].render(r)),
  sort: r => (isDay(r) ? COLS[dayKey].sort?.(r) ?? null : COLS[saleKey].sort?.(r) ?? null),
})
const COLS_ALL: Record<string, EngineCol<Row>> = {
  ...COLS,
  rcpt: { label: 'Receipt', w: 70, tip: 'The receipt given to the customer for this sale. Tap it to view or print.', render: r => (r.kind === 'sale' && r.tap?.invoice_id ? <a href={`/receipts/${r.tap.invoice_id}/print`} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="block truncate font-semibold text-blue-700 underline">{r.tap.invoice_number || 'Receipt'}</a> : r.kind === 'sale' && !r.rec && !r.undone && r.customer ? <span className="text-gray-300">none</span> : null), sort: r => (r.kind === 'sale' ? r.tap?.invoice_number ?? null : null) },
  wapct: { align: 'left', label: 'WhatsApp week', w: 170, tip: 'The weekly WhatsApp task or rule, for each person: at least half of their own goods sales (Monday to Sunday) sent to the customer. A finished week shows each person\'s result; the open week shows how many more they need', render: r => (!r.isPeriod || !r.waWeekStart || !r.waBy?.length ? null : <span className="flex gap-1.5 whitespace-nowrap">{r.waBy.map(x => { const pct = Math.round((x.sent / x.total) * 100), open = r.waWeekStart === WA.open, ok = pct >= 50; return <span key={x.who} className={`font-semibold ${ok ? 'text-green-700' : open ? 'text-amber-600' : 'text-red-600'}`}>{initialOf(x.who)} {pct}%{ok ? '' : open ? ` (+${waLeft(x.total, x.sent)})` : ' ✗'}</span> })}</span>), sort: r => (r.isPeriod && r.waBy?.length ? Math.min(...r.waBy.map(x => x.sent / x.total)) : null) },
  files: { align: 'left', label: 'Photos', w: 84, tip: 'The photos or forms attached to the day\'s receipts. Tap one to open it. Red none: nothing is attached', render: r => (!isDay(r) || r.isTotal || r.isPeriod ? null : (r.files ?? []).length === 0 ? (r.noAtt ? <span className="font-bold text-red-600">none</span> : dash) : <span className="flex items-center gap-0.5" onClick={e => e.stopPropagation()}>{(r.files ?? []).slice(0, 3).map((a, i) => <a key={i} href={a.url} target="_blank" rel="noopener noreferrer" title={a.name} className="block h-5 w-5 shrink-0 overflow-hidden rounded border border-gray-300 bg-gray-100">{a.type?.startsWith('image/') ? <img src={a.url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-[8px] font-bold text-gray-600">PDF</span>}</a>)}{(r.files ?? []).length > 3 && <span className="text-[10px] font-bold text-blue-700">+{(r.files ?? []).length - 3}</span>}</span>), sort: r => (isDay(r) ? (r.files ?? []).length : null) },
  wa: { label: 'WhatsApp', w: 52, tip: 'Whether the customer was sent a WhatsApp message with their receipt: ✓ when sent, "no" when the sale names a customer or has a receipt but no message was sent', render: r => (r.kind !== 'sale' || r.rec || r.undone || !r.tap ? null : r.tap.wa_sent_at ? <span className="font-bold text-green-700" title={`Sent ${String(r.tap.wa_sent_at).slice(0, 16).replace('T', ' ')}`}>✓</span> : r.tap.invoice_id || r.customer ? <span className="text-orange-600">no</span> : null), sort: r => (r.kind === 'sale' && r.tap ? (r.tap.wa_sent_at ? 1 : 0) : null) },
  trueprofit: { label: 'True profit', w: 76, tip: 'Profit minus expenses minus goods lost. Stock bought but not sold is not counted.', render: r => { const v = trueProfit(r); return !isDay(r) || v == null ? dash : <span className={`font-semibold ${v < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{sgn(v)}</span> }, sort: r => (isDay(r) ? trueProfit(r) : null) },
  cashleft: { label: 'Cash left', w: 70, tip: 'Cash counted minus bills minus expenses', render: r => { const v = cashLeft(r); return !isDay(r) || v == null ? dash : <span className={`font-semibold ${v < 0 ? 'text-red-600' : 'text-gray-800'}`}>{sgn(v)}</span> }, sort: r => (isDay(r) ? cashLeft(r) : null) },
  cashwho: dual('CC / Customer', 70, 'A day: the cash counted. A sale: who bought ("＋ walk-in" means nobody is named: tap the sale).', 'cash', 'customer'),
  gapstaff: dual('WNW / Staff', 52, 'A day: cash counted minus Total WIC (red: cash is short). A sale: who tapped it.', 'gap', 'staff'),
  banktime: dual('CAB / Time', 72, 'A day: the bank (a tick when confirmed, an amber estimate while it is still to confirm). A sale: when it was tapped.', 'bank', 'time'),
  lossstock: dual('GDS LOSS / Stock', 78, 'A day: stock lost, found at counts. A sale: the stock left after the sale.', 'loss', 'stock'),
  billsprice: dual('Bills / Price', 70, 'A day: goods bills paid. A sale: what it sold for.', 'bills', 'price'),
  expcost: dual('Expenses / Cost', 72, 'A day: expenses paid. A sale: what the item costs us.', 'exp', 'cost'),
}
const PAGES_SALES: EnginePage[] = [
  { title: 'The day, and who bought', line: 'Tap a day to unfold its sales. Tap its date for the day sheet. Swipe on for the photos, receipt, WhatsApp and customer.', keys: ['total', 'gmctotal', 'cash', 'gapstaff', 'wapct', 'files', 'rcpt', 'wa', 'customer'], wide: true, how: [how('Photos', 'The photos or forms attached to that day\'s receipts, small. Tap one to open it. Red none: nothing is attached yet.'), how('WhatsApp', '✓ means the customer was sent a WhatsApp message with their receipt. "no" means the sale names a customer or has a receipt but no message was sent.'), how('Receipt', 'The receipt given to the customer for that sale: tap its number to view or print it. "none" means the sale names a customer but no receipt was issued.'), how('Customer', 'Who bought, in full, in the last column. "＋ walk-in" means nobody is named: tap the sale.'), how('Time, Item', 'Always in view. A day shows its date (tap it for cash, bank and photos) and how many sales it has: tap the rest of the row to unfold or fold just that day. A sale shows its time and the item: the name opens the item, the rest of the row opens the sale. A purple name with a purple edge is stock taken for use in the shop (GMC).'), how('Total WIC', 'A day: what was sold to customers (WIC), not counting GMC use in the shop. A sale: price times quantity.'), how('Total GMC', 'A day: what was taken for use in the shop (GMC). A GMC sale shows its amount here instead of under Total WIC.'), how('CC / Customer', 'Day: the cash counted (CC), red "none" when nobody entered it. Sale: the customer ("＋ walk-in" means nobody is named: tap the sale and add them).'), how('WNW / Staff', 'Day: cash counted (CC) minus Total WIC (WNW), red when short. Sale: who tapped it.')] },
  { title: 'Each sale in detail', line: 'Sales only: quantity, stock, price, cost, profit.', keys: ['count', 'stock', 'price', 'cost', 'profit'], how: [how('Qty', 'A sale: the quantity.'), how('Stock', 'What was left after the sale.'), how('Price, Cost', 'What it sold for and what it cost.'), how('Profit', 'Customer sales (WIC) minus the cost of what was sold. On a day, the day\'s profit. GMC use in the shop is not counted.')] },
  { title: "Margin and what's wrong?", line: 'Tap a ⚠ to open it and fix it.', keys: ['margin', 'wnw', 'dup', 'sale'], how: [how('Margin', 'Profit as a share of Total WIC. Amber under 20%.'), how('Walk-in', 'Too many sales went to the walk-in customer, not a named one.'), how('Dupes', 'A receipt was recorded twice.'), how('Sale', 'A sale at or under cost, for nothing, or cancelled.')] },
]
// Profit: what the business earned. The sales figures (Total WIC, Profit, Margin) stay in the Sales Log; only Profit is repeated here, as the starting line of the sum.
const PAGES_PROFIT: EnginePage[] = [
  { title: 'Did the business earn?', line: 'Profit, less expenses and goods lost, is the true profit.', keys: ['profit', 'exp', 'loss', 'trueprofit'], how: [how('Profit', 'From the Sales Log: customer sales (WIC) minus the cost of what was sold. Stock you bought and have not sold is not in it.'), how('Expenses', 'What it cost to run the shop that day.'), how('GDS LOSS', 'Goods (stock) lost, found at counts.'), how('True profit', 'Profit minus expenses minus goods lost. Red means the business lost money that day. Bills are not in it: unsold stock is still yours.')] },
]
// Cash: is the money there? Cash counted, the bank, what was paid out, and what is left.
const PAGES_CASH: EnginePage[] = [
  { title: 'Cash and bank', line: 'Tap a day to count the cash or confirm the bank.', keys: ['cash', 'bills', 'exp'], how: [how('CC', 'The cash counted for the day. Red "none" means nobody entered it: tap the day.'), how('CAB', 'A tick when the bank is confirmed, an amber estimate while it is still to confirm.'), how('Bills', 'Stock bought and paid for that day. It turns cash into stock; it is not a cost until the stock is sold.'), how('Expenses', 'Expenses paid that day.')] },
  { title: 'Confirmed: bank, MoMo, physical', line: 'What was confirmed for each day: the bank, the mobile money and the cash in hand.', keys: ['bank', 'cbank', 'cmomo', 'cphys'], how: [how('CAB', 'A tick when the day is confirmed, an amber estimate while it is still to confirm.'), how('Bank, MoMo, Physical', 'The three amounts confirmed for the day. "to confirm" means nobody has confirmed them yet: tap the CAB conf fix task to enter them.')] },
  { title: 'Cash left', line: 'Cash counted less bills and expenses paid.', keys: ['cashleft', 'nocash'], how: [how('Cash left', 'Cash counted minus bills minus expenses. A cash check, not profit: a day you buy stock shows less cash left.'), how('CC', 'No cash was counted for that day.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const ALL_CHIPS: EngineChip<Row>[] = [
  { key: 'pl', level: 'day', kind: 'info', label: 'P&L', test: r => isDay(r), fix: fix('Profit and loss', 'Each day: profit, expenses, goods lost and true profit.', ['profit', 'exp', 'loss', 'trueprofit']) },
  { key: 'wnwneg', level: 'day', kind: 'flag', label: 'WNW short', test: r => isDay(r) && r.gap != null && r.gap < -0.5, sort: { key: 'gap', dir: 1 }, fix: fix('Days with WNW below zero', 'Cash counted was less than the walk-in receipt. Worst first. Tap a day to check the cash.', ['total', 'cash', 'gap']) },
  { key: 'nocash', level: 'day', kind: 'flag', label: 'No CC', test: r => isDay(r) && !!r.noCash, sort: { key: 'total', dir: -1 }, fix: fix('Days with no cash counted', 'Type the cash counted in the day\'s row. The biggest days first.', ['total', 'cash', 'nocash']) },
  { key: 'bank', level: 'day', kind: 'flag', label: 'CAB conf', test: r => isDay(r) && !!r.bankPending, fix: fix('Bank to confirm', 'Type the bank, MoMo and physical cash for the day, then press Confirm.', ['bank', 'inbank', 'inmomo', 'inphys', 'inok']) },
  { key: 'missingday', level: 'day', kind: 'flag', label: 'Missing day', test: r => isDay(r) && !!r.missing, fix: fix('Working days with no sale recorded', 'Someone was in and no sale was recorded. Tap the day to record it.', ['total', 'cash']) },
  { key: 'noatt', level: 'day', kind: 'flag', label: 'No photo', test: r => isDay(r) && !!r.noAtt, sort: { key: 'total', dir: -1 }, fix: fix('Days with no receipt photo', 'Press Add photo in the day\'s row and take the picture. The biggest days first.', ['total', 'files']) },
  { key: 'wnw', level: 'day', kind: 'flag', label: 'Walk-in', test: r => isDay(r) && !!r.wnw, sort: { key: 'total', dir: -1 }, fix: fix('Too many walk-in sales', 'Tap the day and name the customers who bought.', ['total', 'count']) },
  { key: 'dup', level: 'day', kind: 'flag', label: 'Dupes', test: r => isDay(r) && !!r.dup, fix: fix('Duplicate receipts', 'Tap the day and remove the receipt that was recorded twice.', ['total', 'count']) },
  { key: 'below', level: 'sale', kind: 'flag', label: 'Below cost', test: r => belowCost(r), sort: { key: 'profit', dir: 1 }, fix: fix('Sold at or under cost', 'Each day with such a sale, and the sale. Tap one to correct the price.', ['price', 'cost', 'profit']) },
  { key: 'unlinked', level: 'sale', kind: 'flag', label: 'Unlinked', test: r => r.kind === 'sale' && !r.rec && !r.undone && r.itemId == null, fix: fix('Sales not linked to an item', 'The sale was typed by name and never tied to an item. Tap it and choose the item.', ['count', 'price', 'total', 'sale']) },
  { key: 'unkqty', level: 'sale', kind: 'flag', label: 'Unknown qty', test: r => r.kind === 'sale' && !r.rec && !r.undone && r.qty == null && (r.total ?? 0) !== 0, fix: fix('Sales with an unknown quantity', 'The money was recorded but not how many. Look at the item\'s history and set the quantity, or leave it.', ['count', 'price', 'total', 'sale']) },
  { key: 'zero', level: 'sale', kind: 'flag', label: 'Zero', test: r => r.kind === 'sale' && !r.undone && r.total === 0, fix: fix('Sold for nothing', 'Tap a sale and set the price.', ['count', 'total', 'sale']) },
  { key: 'loss', level: 'day', kind: 'info', label: 'GDS loss', test: r => isDay(r) && (r.loss ?? 0) > 0, sort: { key: 'loss', dir: -1 }, fix: fix('Days with goods loss', 'Biggest losses first. Tap a day to see where it came from.', ['loss', 'profit', 'trueprofit']) },
  { key: 'losing', level: 'day', kind: 'info', label: 'Losing', test: r => isDay(r) && (trueProfit(r) ?? 0) < 0, sort: { key: 'trueprofit', dir: 1 }, fix: fix('Days that lost money', 'True profit below zero, worst first.', ['trueprofit', 'profit', 'exp', 'loss']) },
  { key: 'cashshort', level: 'day', kind: 'flag', label: 'Cash short', test: r => isDay(r) && (cashLeft(r) ?? 0) < 0, sort: { key: 'cashleft', dir: 1 }, fix: fix('Days with less cash than was paid out', 'Cash left below zero: bills and expenses paid were more than the cash counted.', ['cashleft', 'cash', 'bills', 'exp']) },
  { key: 'confirmed', level: 'day', kind: 'info', label: 'CAB done', test: r => isDay(r) && !!r.bankConfirmed, fix: fix('Bank confirmed days', 'Days whose bank was confirmed.', ['bank', 'cash']) },
  { key: 'undone', level: 'sale', kind: 'info', label: 'Undone', test: r => r.kind === 'sale' && !!r.undone, fix: fix('Cancelled sales', 'Sales that were undone, under their day.', ['count', 'total', 'staff']) },
  { key: 'nocust', level: 'sale', kind: 'info', label: 'No cust.', test: r => r.kind === 'sale' && !r.rec && !r.undone && !r.customer, fix: fix('Sales with no customer', 'Tap a sale and name who bought.', ['customer', 'total', 'staff']) },
  { key: 'cust', level: 'sale', kind: 'info', label: 'Customer', test: r => r.kind === 'sale' && !r.rec && !r.undone && !!r.customer, sort: { key: 'total', dir: -1 }, fix: fix('Sales to named customers', 'Who bought, and how much, under their day. Biggest first.', ['customer', 'total', 'count']) },
  { key: 'rcpt', level: 'sale', kind: 'info', label: 'Receipt', test: r => r.kind === 'sale' && !!r.tap?.invoice_id, sort: { key: 'total', dir: -1 }, fix: fix('Sales with a receipt', 'Only the sales that were given a receipt, under their day. Tap the number to view or print it.', ['rcpt', 'customer', 'total']) },
  { key: 'nowa', level: 'sale', kind: 'flag', label: 'No WhatsApp', test: r => waGoods(r) && !r.tap!.wa_sent_at && mondayOfIso(r.date) === WA.open, sort: { key: 'total', dir: -1 }, fix: fix('Goods sales this week not sent on WhatsApp', 'The task or rule: at least half of the week\'s goods sales (Monday to Sunday) are sent. Only this week can still be fixed: send these receipts.', ['wa', 'rcpt', 'customer', 'total']) },
  { key: 'oldwa', level: 'sale', kind: 'info', label: 'WhatsApp, past weeks', test: r => waGoods(r) && !r.tap!.wa_sent_at && mondayOfIso(r.date) < WA.open, sort: { key: 'total', dir: -1 }, fix: fix('Goods sales of finished weeks not sent', 'These weeks are closed: the weekly result is in the Weeks view. You can still send a receipt late, but it no longer counts as an open fix task.', ['wa', 'rcpt', 'customer', 'total']) },
  { key: 'gmc', level: 'sale', kind: 'info', label: 'GMC', test: r => r.kind === 'sale' && !!r.gmc, fix: fix('Taken for use in the shop', 'GMC sales, under their day.', ['gmctotal', 'count', 'customer']) },
  { key: 'big', level: 'sale', kind: 'info', label: 'Big', test: r => r.kind === 'sale' && !r.undone && (r.total ?? 0) >= 100, sort: { key: 'total', dir: -1 }, fix: fix('Big sales', 'Sales of ₵100 or more, under their day.', ['total', 'customer', 'count']) },
]

export type LogLens = 'sales' | 'profit' | 'cash'
// The Money lens: cash counted, bank, bills, expenses, goods loss, profit and net. Everything about the sales themselves, including WNW, stays in the Sales Log.
const PROFIT_CHIPS = new Set(['pl', 'loss', 'losing'])
const CASH_CHIPS = new Set(['bank', 'confirmed', 'cashshort'])
// The Sales Log's second page, to the right of the list: the analytics, and the change history of the log.
function LogSidePage({ h, back, lens }: { h: HubCtx; back: () => void; lens: LogLens }) {
  const [tab, setTab] = useState<'trends' | 'analytics' | 'history'>('trends')
  return (
    <div>
      <div className="flex gap-1 border-b border-gray-200 bg-white px-2 py-1.5">
        {([['trends', 'Trends'], ['analytics', 'Charts'], ['history', 'Change history']] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`chip-sm rounded-full px-3 py-1 text-[12px] font-bold ${tab === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{l}</button>)}
      </div>
      {tab === 'trends' ? <PageAnalytics page={lens === 'cash' ? 'cash' : lens === 'profit' ? 'profit' : 'sales'} /> : tab === 'analytics'
        ? <div className="px-3 pb-24 pt-3"><MoneySummary /><BiggestLosses onPick={id => { back(); h.goItemsMode('sale'); h.setLiveGridEditStartTab('stock'); setTimeout(() => void h.openEditGridItem(id), 300) }} /><SalesDaysSection /><LiveSaleAnalyticsSection /></div>
        : <div className="pb-24"><LogFlagLists view="history" flags={(h.logFlagsData ?? {}) as never} onClose={back} onFixedMissing={() => {}} onPickDate={d => { h.setLogPeriod({ y: Number(d.slice(0, 4)), m: Number(d.slice(5, 7)) }); back() }} /></div>}
    </div>
  )
}
export default function HubLogList({ h, onOpenDay, lens = 'sales' }: { h: HubCtx; onOpenDay: (date: string) => void; lens?: LogLens }) {
  const dm = useDayMoney()
  const money = dm.days
  const [actDate, setActDate] = useState<string | null>(null)   // the day whose ✎ sheet is open
  useEffect(() => { const f = (e: Event) => setActDate(String((e as CustomEvent).detail?.date ?? '') || null); window.addEventListener('log-day-actions', f); return () => window.removeEventListener('log-day-actions', f) }, [])
  WA.services = new Set(h.liveSortedCatalogueItems.filter(i => i.product_type === 'service').map(i => i.id))
  WA.open = mondayOfIso(new Date().toLocaleDateString('en-CA'))
  const [sel, setSel] = useState<Row | null>(null)
  const flags = h.globalFlags as Record<string, { receipt_date?: string }[] | undefined> | null
  const rows: Row[] = useMemo(() => {
    const dates = (k: string) => new Set((flags?.[k] ?? []).map(x => String(x.receipt_date ?? '').slice(0, 10)))
    const noCash = dates('noCash'), wnw = dates('highWnw'), dup = dates('dupReceipts'), noAtt = dates('noAttachment')
    const have = new Set(h.logDays.map(([d]) => d))
    const gone = ((h.globalFlags as { missingDays?: { missing_date: string }[] } | null)?.missingDays ?? []).map(x => String(x.missing_date).slice(0, 10)).filter(d => !have.has(d))
    const missingRows: Row[] = gone.map(date => ({ kind: 'day' as const, key: date, date, missing: true, sales: 0, wic: 0, gmcAmt: 0, gprofit: 0, margin: null, cash: null, gap: null, rcpt: 0, bills: null, exp: null, loss: null, net: null, kids: [], okIds: [] }))
    const real = h.logDays.map(([date, logDay]) => {
      const dateTaps = (logDay.taps || []).filter((t): t is Tap => t != null)
      const recTotal = logDay.lines.reduce((s, l) => s + Number(l.item_total ?? 0), 0)
      const recProfit = logDay.lines.filter(l => !l.is_gmc).reduce((s, l) => { const cp = l.item_id ? h.liveCostPriceByItemId.get(l.item_id) : undefined; return s + (cp !== undefined && l.quantity != null ? Number(l.item_total ?? 0) - cp * Number(l.quantity) : 0) }, 0)
      const live = dateTaps.filter(t => !t.undone)
      const sales = live.reduce((s, t) => s + Number(t.price) * t.quantity, 0) + recTotal + h.jobMoneyOn(date)
      const wicSales = live.filter(t => !t.is_gmc).reduce((s, t) => s + Number(t.price) * t.quantity, 0) + logDay.lines.filter(l => !l.is_gmc).reduce((s, l) => s + Number(l.item_total ?? 0), 0) + h.jobMoneyOn(date)
      const gmcAmt = live.filter(t => t.is_gmc).reduce((s, t) => s + Number(t.price) * t.quantity, 0) + logDay.lines.filter(l => l.is_gmc).reduce((s, l) => s + Number(l.item_total ?? 0), 0)
      const gprofit = live.filter(t => !t.is_gmc).reduce((s, t) => s + (Number(t.price) - (h.liveCostPriceByItemId.get(t.item_id) ?? 0)) * t.quantity, 0) + recProfit
      const wicRec = logDay.receipts.find(r => !r.is_gmc) ?? null
      const wic = dateTaps.filter(t => !t.is_gmc)
      const rid = wicRec?.id ?? wic.find(t => t.receipt_id)?.receipt_id ?? null
      const ccRaw = wicRec ? wicRec.cash_counted : wic.find(t => t.receipt_id === rid)?.receipt_cash_counted
      const cash = ccRaw === null || ccRaw === undefined || ccRaw === '' ? null : Number(ccRaw)
      const m = money.get(date), pl = m?.pl ?? null, bank = m?.bank ?? null
      const kids: Row[] = []
      for (const t of dateTaps) {
        const cost = h.liveCostPriceByItemId.get(t.item_id) ?? null, total = Number(t.price) * t.quantity
        kids.push({ kind: 'sale', key: `${date}:t${t.id}`, date, ts: t.tapped_at, item: t.item_name, itemId: t.item_id, qty: t.quantity, price: Number(t.price), total, cost, profit: cost != null && !t.is_gmc ? (Number(t.price) - cost) * t.quantity : null,
          customer: t.customer_name ?? t.buyer_name ?? t.customer_id_code ?? t.buyer_phone ?? null, staff: nm(t.staff_name), stock: t.soh ?? null, undone: !!t.undone, gmc: !!t.is_gmc, tap: t })
      }
      for (const l of logDay.lines) {
        const q = l.quantity == null ? null : Number(l.quantity), amt = Number(l.item_total ?? 0), cp = l.item_id ? (h.liveCostPriceByItemId.get(l.item_id) ?? null) : null
        kids.push({ kind: 'sale', key: `${date}:r${l.id}`, date, rec: true, item: l.item_name, itemId: l.item_id, qty: q, price: l.item_price != null ? Number(l.item_price) : null, total: amt, cost: cp, profit: q !== null && cp !== null && !l.is_gmc ? amt - cp * q : null, gmc: !!l.is_gmc })
      }
      const dayFiles = (logDay.receipts ?? []).flatMap(r => ((r as unknown as { attachments?: { url: string; name: string; type?: string }[] | null }).attachments ?? []))
      return {
        kind: 'day' as const, key: date, date, sales, wic: wicSales, gmcAmt, gprofit, margin: wicSales > 0 ? Math.round((gprofit / wicSales) * 100) : null, cash, gap: cash != null ? cash - wicSales : null, rcpt: live.length + logDay.lines.length,
        bills: pl ? pl.bills : null, exp: pl ? pl.expenses : null, loss: pl ? pl.loss : null, net: pl ? pl.profit : null,
        rid: typeof rid === 'number' ? rid : null, bankConfirmed: !!bank && bank.total != null, bankPending: !!bank && bank.total == null, bankEst: bank?.running ?? null, bankParts: bank?.parts ?? null,
        noCash: noCash.has(date), files: dayFiles, noAtt: noAtt.has(date) && dayFiles.length === 0, wnw: wnw.has(date), dup: dup.has(date), kids,
        okIds: dateTaps.filter(t => !t.undone && !t.invoice_id).map(t => t.id),
      }
    })
    return [...real, ...missingRows].sort((a, b) => b.date.localeCompare(a.date))
  }, [h.logDays, h.liveCostPriceByItemId, h.jobMoneyOn, money, flags, h.globalFlags])

  const itemOf = (r: Row) => (r.itemId != null ? h.liveAllItems.find(i => i.id === r.itemId) : h.liveAllItems.find(i => i.name.toLowerCase() === (r.item ?? '').toLowerCase())) ?? null
  const leftCell = (r: Row, _i: number, ctx: { depth: number; hasChildren: boolean; expanded: boolean; toggle: () => void }): ReactNode => {
    if (r.isTotal) return <span className="min-w-0 truncate pl-2 pr-1 text-[12px] font-bold text-gray-900">Total · {r.nDays} day{r.nDays === 1 ? '' : 's'}</span>
    if (r.kind === 'day') return (
      <>
        {lens !== 'sales' ? <span className="w-2 shrink-0" /> : <span className="w-2.5 shrink-0 text-center text-[9px] text-gray-400" aria-hidden="true">{ctx.expanded ? '▾' : '▸'}</span>}
        {h.rcptSelect && (r.okIds?.length ?? 0) > 0 && (
          <input type="checkbox" className="mr-1 h-4 w-4 shrink-0 accent-orange-500" aria-label="Select this day's sales without a receipt" onClick={e => e.stopPropagation()}
            checked={(r.okIds ?? []).every(id => h.rcptSel.has(id))}
            onChange={e => h.setRcptSel(prev => { const n = new Set(prev); (r.okIds ?? []).forEach(id => (e.target.checked ? n.add(id) : n.delete(id))); return n })} />
        )}
        <span className={`min-w-0 truncate pr-1 font-semibold text-blue-700 ${!r.isPeriod && lens === 'sales' ? 'underline decoration-dotted underline-offset-2' : ''}`} onClick={!r.isPeriod && lens === 'sales' ? e => { e.stopPropagation(); onOpenDay(r.date) } : undefined}>{r.isPeriod ? r.label : lens !== 'sales' ? dayLabel(r.date) : dayShort(r.date)}</span>
      </>
    )
    return (
      <span className="flex min-w-0 items-center gap-1 pl-2 pr-1">
        {h.rcptSelect && r.tap && !r.undone && !r.tap.invoice_id && (
          <input type="checkbox" className="h-4 w-4 shrink-0 accent-orange-500" aria-label="Add to receipt" onClick={e => e.stopPropagation()}
            checked={h.rcptSel.has(r.tap.id)}
            onChange={e => h.setRcptSel(prev => { const n = new Set(prev); if (e.target.checked) n.add(r.tap!.id); else n.delete(r.tap!.id); return n })} />
        )}
        <span className={`truncate text-[12px] ${r.undone ? 'text-red-600' : 'text-gray-600'}`}>{r.ts ? fmtTime(r.ts) : 'Receipt'}</span>
      </span>
    )
  }
  const t = sel?.tap ?? null
  // The item is the second column (the first holds the day, or the time of a sale): its name opens the item; the rest of the row opens the sale.
  // Figures that are made on another page link to it: Profit takes its Profit from the Sales Log, its Expenses from Expenses and its GDS LOSS from the GDS LOSS page; Cash left takes its CC from the Sales Log, its Bills from Bills and its Expenses from Expenses.
  const toSales = () => { h.setLogLens('sales'); h.goItemsMode('log') }
  const toExpenses = () => h.goItemsMode('expenses')
  const toBills = () => { h.goItemsMode('bills'); h.selectLiveBillsRadio('all') }
  const toLoss = () => h.goLossSubView('loss_by_date')
  const linked: Record<string, { page: string; go: () => void }> = lens === 'profit'
    ? { profit: { page: 'Sales Log', go: toSales }, exp: { page: 'Expenses', go: toExpenses }, loss: { page: 'GDS LOSS', go: toLoss } }
    : lens === 'cash' ? { cash: { page: 'Sales Log', go: toSales }, bills: { page: 'Bills', go: toBills }, exp: { page: 'Expenses', go: toExpenses } } : {}
  // The bank flag is fixed in the list: the three boxes (bank, MoMo, physical) and Confirm sit in the day's row, so nobody has to open another form.
  const [cabIn, setCabIn] = useState<Record<string, { bank: string; momo: string; physical: string }>>({})
  const [cabBusy, setCabBusy] = useState('')
  const [cabErr, setCabErr] = useState('')
  const cabBox = (r: Row, k: 'bank' | 'momo' | 'physical') => (isDay(r) && r.bankPending
    ? <input type="number" inputMode="decimal" aria-label={`${k} for ${r.date}`} value={cabIn[r.date]?.[k] ?? ''} placeholder={k === 'bank' && r.bankEst != null ? String(Math.round(r.bankEst)) : '0'} onClick={e => e.stopPropagation()} onChange={e => setCabIn(m => ({ ...m, [r.date]: { ...(m[r.date] ?? { bank: '', momo: '', physical: '' }), [k]: e.target.value } }))} className="!min-h-0 h-6 w-full rounded border border-amber-400 bg-white px-1 text-right text-[12px]" />
    : null)
  // The cash counted for a day is saved on the day's receipt; the list's own copies are updated, as the day sheet does.
  async function saveCash(rid: number, v: number): Promise<string | null> {
    if (!(v >= 0)) return 'Type the cash counted.'
    try {
      const r = await fetch(`/api/sales/${rid}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cash_counted: v }) })
      if (!r.ok) { const d = await r.json().catch(() => ({})); return d.error ?? 'Could not save.' }
      const row = await r.json().catch(() => null) as { invoice_amount?: string | number | null } | null
      const t = row?.invoice_amount == null ? null : Number(row.invoice_amount)
      h.setLiveTaps(prev => prev.map(x => x.receipt_id === rid ? { ...x, receipt_cash_counted: v, ...(t !== null && !Number.isNaN(t) ? { receipt_total: t } : {}) } : x))
      h.setLogRecs(p => p ? { ...p, receipts: p.receipts.map(x => x.id === rid ? { ...x, cash_counted: String(v), ...(t !== null && !Number.isNaN(t) ? { total: String(t) } : {}) } : x) } : p)
      return null
    } catch { return 'Could not save.' }
  }
  // A day with no photo: the button opens the phone's camera, the picture is uploaded and attached to the day's receipt.
  const [photoBusy, setPhotoBusy] = useState(0)
  const [photoErr, setPhotoErr] = useState('')
  async function savePhoto(rid: number, file: File) {
    setPhotoBusy(rid); setPhotoErr('')
    try {
      const att = await uploadAttachment(file)
      const r = await fetch(`/api/sales/${rid}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ attachments: [att] }) })
      if (!r.ok) throw new Error('Could not attach it.')
      h.setLogRecs(p => p ? { ...p, receipts: p.receipts.map(x => x.id === rid ? ({ ...x, attachments: [att] } as typeof x) : x) } : p)
    } catch (e) { const m = e instanceof Error ? e.message : 'Could not attach it.'; setPhotoErr(m); alert(m) }
    setPhotoBusy(0)
  }
  async function confirmCab(date: string) {
    const v = cabIn[date]; if (!v || v.bank === '' || v.momo === '' || v.physical === '') { setCabErr('Fill in bank, MoMo and physical (0 if none).'); return }
    setCabBusy(date); setCabErr('')
    const r = await fetch('/api/cash-at-bank', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entry_date: date, cab_bank: Number(v.bank), cab_momo: Number(v.momo), cab_physical: Number(v.physical) }) })
    const j = await r.json().catch(() => ({}))
    setCabBusy('')
    if (!r.ok) { setCabErr(j.error ?? 'Could not save.'); return }
    setCabIn(m => { const n = { ...m }; delete n[date]; return n }); await refreshDayMoney()
  }
  const cols = useMemo<Record<string, EngineCol<Row>>>(() => ({
    files: { ...COLS_ALL.files, w: 96, render: r => (isDay(r) && !r.isTotal && !r.isPeriod && r.noAtt && r.rid && (r.files ?? []).length === 0
      ? <label onClick={e => e.stopPropagation()} className={`inline-flex cursor-pointer items-center rounded bg-blue-600 px-2 py-0.5 text-[11px] font-bold text-white ${photoBusy === r.rid ? 'opacity-50' : ''}`}>{photoBusy === r.rid ? '…' : '📷 Add photo'}<input type="file" accept="image/*" capture="environment" className="hidden" disabled={photoBusy === r.rid} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void savePhoto(r.rid as number, f) }} /></label>
      : COLS_ALL.files.render(r)) },
    nocash: { label: 'CC', w: 112, tip: 'Fix task: no cash counted that day. Type the cash counted here', render: r => (isDay(r) ? (r.noCash ? (r.rid ? <InlineField kind="number" placeholder="cash ₵" save={v => saveCash(r.rid as number, Number(v))} /> : <span className="font-bold text-red-600">⚠</span>) : dash) : null) },
    inbank: { label: 'Bank ₵', w: 78, tip: 'Type the bank money for the day', render: r => cabBox(r, 'bank') },
    inmomo: { label: 'MoMo ₵', w: 78, tip: 'Type the mobile money for the day', render: r => cabBox(r, 'momo') },
    inphys: { label: 'Physical ₵', w: 78, tip: 'Type the cash in hand for the day', render: r => cabBox(r, 'physical') },
    inok: { label: '', w: 84, tip: 'Confirm the three amounts', render: r => (isDay(r) && r.bankPending ? <button type="button" disabled={cabBusy === r.date} onClick={e => { e.stopPropagation(); void confirmCab(r.date) }} className="rounded bg-green-600 px-2 py-0.5 text-[11px] font-bold text-white disabled:opacity-50">{cabBusy === r.date ? '…' : 'Confirm'}</button> : null) },
    ...Object.fromEntries(Object.entries(COLS_ALL).map(([k, c]) => [k, linked[k] ? { ...c, from: linked[k] } : c])),
    item: {
      align: 'left', label: 'Item', w: 112, tip: 'What was sold. Purple: taken for use in the shop (GMC). The name opens the item.',
      render: r => (r.isTotal ? null : r.isPeriod ? <span className="block truncate text-[11px] font-semibold text-gray-600">{r.sub}</span> : r.kind === 'day'
        ? <span className="flex min-w-0 items-center gap-1">{r.missing ? <span className="block truncate text-[11px] font-bold text-red-600">{new Date(`${r.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} · no sales recorded</span> : <span className="block truncate text-[11px] text-gray-500">{new Date(`${r.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} · {r.kids?.length ?? 0} sale{(r.kids?.length ?? 0) === 1 ? '' : 's'}</span>}{!r.missing && <button type="button" onClick={e => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('log-day-actions', { detail: { date: r.date } })) }} aria-label="Edit or add to this day" title="Edit or add to this day" className="chip-sm !min-h-0 shrink-0 rounded px-1 text-[12px] leading-none text-green-700">✎</button>}</span>
        : <span className="flex min-w-0 items-center gap-1">
            <ItemLink h={h} name={r.item ?? ''} id={r.itemId} className={`text-[12px] ${r.undone ? 'text-red-600 line-through' : r.gmc ? 'font-semibold text-purple-700' : 'text-gray-800'}`} />
          </span>),
      sort: r => (r.kind === 'sale' ? (r.item ?? '').toLowerCase() : null),
    },
  }), [h, lens, cabIn, cabBusy, photoBusy]) // eslint-disable-line react-hooks/exhaustive-deps
  const [pageList, setPageList] = useState<'missing' | 'cab' | null>(null)   // the two flags that are not a row of the list: days with no sales, and weeks with no cash-at-bank check
  const gf = h.globalFlags as { missingDays?: { missing_date: string }[]; uncheckedCab?: { week_start: string; week_end: string }[] } | null
  const missingDays = gf?.missingDays ?? [], cabWeeks = gf?.uncheckedCab ?? []
  const extras = lens === 'sales' ? [{ key: 'missing', label: 'Missing days', n: missingDays.length, go: () => setPageList('missing') }] : lens === 'cash' ? [{ key: 'cabweeks', label: 'CAB weeks', n: cabWeeks.length, go: () => setPageList('cab') }] : []
  const money_ = lens !== 'sales'   // a plain list of days (Profit and Cash): no sales under the days
  const cash_ = lens === 'cash'
  // Money has no sales figure: its Fix-it pages drop Total WIC (the Sales Log owns it).
  const CHIPS = useMemo(() => ALL_CHIPS.filter(c => (lens === 'profit' ? PROFIT_CHIPS.has(c.key) : cash_ ? CASH_CHIPS.has(c.key) : !PROFIT_CHIPS.has(c.key) && !CASH_CHIPS.has(c.key))).map(c => (money_ && c.fix ? { ...c, fix: { ...c.fix, keys: c.fix.keys.filter(k => k !== 'total') } } : c)), [money_])
  const shownRows = useMemo(() => (money_ ? rows.map(r => ({ ...r, kids: [] })) : rows), [rows, money_])
  // The pinned total: the same figures as the days showing, added up (so a chip or the Period select changes it). Cash and Gap add up only the days that have cash entered.
  const totalOf = (days: Row[]): Row => {
    const sum = (f: (r: Row) => number | null | undefined) => days.reduce((s, r) => s + (f(r) ?? 0), 0)
    const any = (f: (r: Row) => number | null | undefined) => days.some(r => f(r) != null)
    const sales = sum(r => r.sales), gp = sum(r => r.gprofit)
    return {
      kind: 'day', key: '__total', date: '', isTotal: true, nDays: days.length, sales, wic: sum(r => r.wic), gmcAmt: sum(r => r.gmcAmt), gprofit: gp, margin: sum(r => r.wic) > 0 ? Math.round((gp / sum(r => r.wic)) * 100) : null, rcpt: sum(r => r.rcpt),
      cash: any(r => r.cash) ? sum(r => r.cash) : null, gap: any(r => r.gap) ? sum(r => r.gap) : null,
      bills: any(r => r.bills) ? sum(r => r.bills) : null, exp: any(r => r.exp) ? sum(r => r.exp) : null, loss: any(r => r.loss) ? sum(r => r.loss) : null, net: any(r => r.net) ? sum(r => r.net) : null,
      kids: [], okIds: [],
    }
  }
  // The weekly WhatsApp result: goods sales of Monday to Sunday, and how many were sent.
  const waWeeks = useMemo(() => {
    const m = new Map<string, Map<string, { total: number; sent: number }>>()
    for (const [date, logDay] of h.logDays) {
      if (!isWeekday(date)) continue
      for (const t of (logDay.taps || [])) {
        if (!t || t.undone || t.is_gmc || WA.services.has(t.item_id)) continue
        const k = mondayOfIso(date), w = m.get(k) ?? new Map<string, { total: number; sent: number }>(), who = String(t.staff_name ?? '').toLowerCase(), v = w.get(who) ?? { total: 0, sent: 0 }
        v.total++; if (t.wa_sent_at) v.sent++
        w.set(who, v); m.set(k, w)
      }
    }
    return m
  }, [h.logDays, h.liveSortedCatalogueItems]) // eslint-disable-line react-hooks/exhaustive-deps
  const waBy = (k: string) => Array.from(waWeeks.get(k)?.entries() ?? []).map(([who, v]) => ({ who, ...v })).sort((a, b) => a.who.localeCompare(b.who))
  // Periodic summaries (Weeks, Months, Total): the days showing, added up. Reached by their own chips; they replace the pinned total bar.
  const views = useMemo(() => {
    if (cash_ || rows.length === 0) return []
    const mondayOf = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10) }
    const group = (keyOf: (d: Row) => string) => { const m = new Map<string, Row[]>(); for (const d of rows) { const k = keyOf(d); const a = m.get(k) ?? []; a.push(d); m.set(k, a) } return Array.from(m.entries()).sort((a, b) => b[0].localeCompare(a[0])) }
    const mk = (days: Row[], key: string, label: string, kind: string): Row => ({ ...totalOf(days), key, isTotal: false, isPeriod: true, label, sub: `${kind} · ${days.length} day${days.length === 1 ? '' : 's'}` })
    const weeks = group(d => mondayOf(d.date)).map(([k, days]) => ({ ...mk(days, 'w:' + k, dayShort(k), 'Week'), waWeekStart: k, waBy: waBy(k) }))
    const months = group(d => d.date.slice(0, 7)).map(([k, days]) => mk(days, 'm:' + k, `${MON_SHORT[Number(k.slice(5)) - 1]} '${k.slice(2, 4)}`, 'Month'))
    return [
      { key: 'weeks', label: 'Weeks', rows: weeks },
      { key: 'months', label: 'Months', rows: months },
      { key: 'total', label: 'Total', rows: [{ ...mk(rows, 'all', 'Total', 'All'), isTotal: false }] },
    ]
  }, [rows, cash_, waWeeks]) // eslint-disable-line react-hooks/exhaustive-deps
  const actRow = actDate ? rows.find(r => r.date === actDate && r.kind === 'day') ?? null : null
  const yesterday = () => new Date(Date.now() - 86400000).toISOString().slice(0, 10)
  const stripBtn = 'chip-xs shrink-0 whitespace-nowrap rounded-full border border-green-600 bg-white px-2 text-[11px] font-bold leading-[20px] text-green-800'
  const iconBtn = 'chip-sm !min-h-0 flex h-[22px] shrink-0 items-center justify-center rounded-full border border-green-600 bg-white px-1.5 text-[12px] font-bold leading-none text-green-800'
  const salesTools = lens === 'sales' ? (
    <span className="flex shrink-0 items-center gap-1">
      <button type="button" onClick={() => h.setLiveNewEntryOpen(true)} aria-label="New entry for another day" title="New entry for another day" className={iconBtn}>＋📅</button>
      <button type="button" onClick={() => { h.setMiDate(yesterday()); h.setMiOn(true) }} aria-label="Sale for a past day" title="Sale for a past day" className={iconBtn}>＋🛒</button>
      {h.rcptSelect && <button type="button" onClick={() => { h.setRcptSelect(false); h.setRcptSel(new Set()) }} aria-label="Cancel receipt selection" title="Cancel receipt selection" className="chip-sm !min-h-0 flex h-[22px] shrink-0 items-center justify-center rounded-full border border-red-400 bg-white px-1.5 text-[12px] font-bold leading-none text-red-700">🧾✕</button>}
    </span>
  ) : null
  const topStrip = lens === 'cash' && dm.newestBankDay ? (
    <div className="flex items-center gap-1.5 overflow-x-auto border-b border-green-100 bg-green-50 px-2 py-1">
      <button type="button" onClick={() => openBankConfirm()} className={stripBtn}>🏦 Confirm bank</button>
      {cabErr && <span className="shrink-0 text-[11px] font-semibold text-red-600">{cabErr}</span>}
      {photoErr && <span className="shrink-0 text-[11px] font-semibold text-red-600">{photoErr}</span>}
      <span className="shrink-0 text-[10px] text-gray-500">Confirm the cash at bank for the latest week</span>
    </div>
  ) : null
  return (
    <>
      <ListEngine<Row> lawsArea={lens === 'cash' ? 'cash' : 'log'} searchText={r => (r.kind === 'day' ? `${r.date} ${dayLabel(r.date)} ${r.label ?? ''}` : `${r.item ?? ''} ${r.customer ?? ''} ${r.staff ?? ''}`)} key={lens} rows={shownRows} persistKey={`log2-${lens}`} rowKey={r => r.key} leftHeader={money_ ? 'Day' : 'Day / time'} leftNames={money_ ? undefined : ['Day', 'Time']} startOpen={!money_} toggleOnRowClick={!money_} expandLabels={money_ ? undefined : ['Show sales', 'Days only']} slots chipsOneLine={!money_} frozen={money_ ? undefined : ['item']} tight={!money_} topSlot={topStrip} chipTools={salesTools} sidePage={{ label: 'Analytics and change history', render: back => <LogSidePage h={h} back={back} lens={lens} /> }} views={views} viewsLabel="SUMMARY" leftWidth={money_ ? 120 : 72}
        leftCell={leftCell} cols={cols} pages={lens === 'profit' ? PAGES_PROFIT : cash_ ? PAGES_CASH : PAGES_SALES} chips={CHIPS} levelLabels={money_ ? undefined : { day: 'DAYS', sale: 'SALES' }} childrenOf={money_ ? undefined : r => r.kids ?? []}
        onRowClick={r => (r.isTotal || r.isPeriod ? undefined : r.missing ? h.setLiveNewEntryOpen(true) : r.kind === "day" ? onOpenDay(r.date) : setSel(r))} totalOf={cash_ ? totalOf : undefined} extras={extras}
        rowFill={r => (r.isTotal || (r.isPeriod && r.key === 'all') ? 'bg-amber-50 font-bold' : r.kind === 'sale' ? 'bg-sky-50' : undefined)}
        edgeClass={r => (r.kind === 'sale' ? (r.undone ? 'border-l-red-400' : r.gmc ? 'border-l-purple-500' : belowCost(r) ? 'border-l-orange-500' : 'border-l-sky-200') : r.noCash ? 'border-l-red-500' : r.dup || r.wnw ? 'border-l-orange-400' : r.bankPending ? 'border-l-amber-400' : 'border-l-transparent')}
        emptyText="No days match." />
      {pageList === 'missing' && (
        <InfoSheet title="Days with no sales recorded" subtitle={`${missingDays.length} working day${missingDays.length === 1 ? '' : 's'} someone was in, and no sale was recorded`} onClose={() => setPageList(null)}
          facts={[['Newest', missingDays[0] ? dayLabel(missingDays[0].missing_date) : 'none'], ['Oldest', missingDays.length ? dayLabel(missingDays[missingDays.length - 1].missing_date) : 'none']]}
          extra={missingDays.length ? <ul className="max-h-56 overflow-y-auto rounded-lg bg-gray-50 p-2 text-[13px]">{missingDays.map(d => <li key={d.missing_date} className="border-b border-gray-100 py-1 text-gray-800">{dayLabel(d.missing_date)}</li>)}</ul> : undefined}
          actions={[{ label: '＋ Record a day (new log entry)', onClick: () => { setPageList(null); h.setLiveNewEntryOpen(true) } }]} />
      )}
      {pageList === 'cab' && (
        <InfoSheet title="Weeks with no cash-at-bank check" subtitle={`${cabWeeks.length} week${cabWeeks.length === 1 ? '' : 's'} where the bank was never confirmed`} onClose={() => setPageList(null)}
          facts={[['Newest', cabWeeks[0] ? `${dayShort(cabWeeks[0].week_start)} to ${dayShort(cabWeeks[0].week_end)}` : 'none']]}
          extra={cabWeeks.length ? <ul className="max-h-56 overflow-y-auto rounded-lg bg-gray-50 p-2 text-[13px]">{cabWeeks.map(w => <li key={w.week_start}><button type="button" onClick={() => { setPageList(null); onOpenDay(w.week_end) }} className="w-full border-b border-gray-100 py-1.5 text-left font-semibold text-blue-700">{dayShort(w.week_start)} to {dayShort(w.week_end)} · open the last day</button></li>)}</ul> : undefined} />
      )}
      {actRow && (
        <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={() => setActDate(null)}>
          <div className="w-full rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="mb-2 flex items-start justify-between gap-2"><p className="text-[15px] font-bold text-gray-900">✎ {dayLabel(actRow.date)}</p><button type="button" onClick={() => setActDate(null)} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button></div>
            <div className="grid gap-1.5">
              <button type="button" onClick={() => { const d = actRow.date; setActDate(null); h.setLiveEditingFullTapId(-1); h.setLiveEditingCurrentDate(d) }} className="rounded-xl bg-gray-100 px-3 py-2.5 text-left text-[14px] font-semibold text-gray-800">✎ Edit this day: change, add or take away entries</button>
              <button type="button" onClick={() => { const d = actRow.date; setActDate(null); h.setMiDate(d); h.setMiOn(true) }} className="rounded-xl bg-gray-100 px-3 py-2.5 text-left text-[14px] font-semibold text-gray-800">＋ Add a sale to this day</button>
              <button type="button" disabled={(actRow.okIds?.length ?? 0) === 0} onClick={() => { const ids = actRow.okIds ?? []; setActDate(null); h.setRcptSelect(true); h.setRcptSel(new Set(ids)) }} className="rounded-xl bg-gray-100 px-3 py-2.5 text-left text-[14px] font-semibold text-gray-800 disabled:opacity-40">🧾 Receipt from this day&apos;s sales{(actRow.okIds?.length ?? 0) === 0 ? ' (all have one)' : ` (${actRow.okIds?.length})`}</button>
              <button type="button" onClick={() => { const d = actRow.date; setActDate(null); onOpenDay(d) }} className="rounded-xl bg-gray-100 px-3 py-2.5 text-left text-[14px] font-semibold text-gray-800">📅 Cash counted, photos and the day sheet</button>
            </div>
          </div>
        </div>
      )}
      {sel && (
        <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={() => setSel(null)}>
          <div className="w-full rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="mb-2 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className={`truncate text-[16px] font-bold ${sel.undone ? 'text-red-600 line-through' : 'text-gray-900'}`}>{sel.item}</p>
                <p className="text-[13px] text-gray-600">{dayShort(sel.date)}{sel.ts ? ` · ${fmtTime(sel.ts)}` : ''} · {sel.qty ?? '–'} × {sel.price != null ? c2(sel.price) : '–'} = <b>{c2(sel.total ?? 0)}</b>{sel.profit != null ? ` · profit ${c2(sel.profit)}` : ''}</p>
                <p className="text-[13px] text-gray-600">{sel.customer ? `Customer: ${sel.customer}` : 'No customer named'}{sel.staff ? ` · Staff ${sel.staff}` : ''}</p>
              </div>
              <button type="button" onClick={() => setSel(null)} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
            </div>
            {sel.rec && <p className="mb-2 rounded-lg bg-gray-50 p-2 text-[12px] text-gray-600">Recorded on the day receipt (not tapped). It is read-only.</p>}
            {sel.undone && <p className="mb-2 text-[12px] font-bold text-red-600">CANCELLED</p>}
            <div className="grid grid-cols-2 gap-2">
              {t && !sel.undone && <button type="button" onClick={() => { h.setLiveEditingTapId(t.id); h.setLiveEditingTapTime(t.tapped_at.slice(0, 16)); setSel(null) }} className="rounded-xl bg-gray-100 px-3 py-2.5 text-[14px] font-semibold text-blue-700">🕐 Edit time</button>}
              {t && !sel.undone && <button type="button" onClick={() => { h.setTapCustomerSheet(t); setSel(null) }} className="rounded-xl bg-gray-100 px-3 py-2.5 text-[14px] font-semibold text-green-800">＋ Customer</button>}
              {t && !sel.undone && <button type="button" onClick={() => { h.openEmbed(`/pending-jobs?fromTap=${t.id}`); setSel(null) }} className="rounded-xl bg-gray-100 px-3 py-2.5 text-[14px] font-semibold text-amber-700">🧾 Make a job</button>}
              {t && !sel.undone && <button type="button" onClick={() => { h.undoTap(t.id); setSel(null) }} className="rounded-xl bg-gray-100 px-3 py-2.5 text-[14px] font-semibold text-red-600">↩ Undo</button>}
              {itemOf(sel) && <button type="button" onClick={() => { h.openEditGridItem(itemOf(sel)!.id); setSel(null) }} className="rounded-xl bg-gray-100 px-3 py-2.5 text-[14px] font-semibold text-gray-800">📦 Open item</button>}
              <button type="button" onClick={() => { const d = sel.date; setSel(null); onOpenDay(d) }} className="rounded-xl bg-gray-100 px-3 py-2.5 text-[14px] font-semibold text-gray-800">📅 Open day</button>
              {t?.invoice_id && <a href={`/receipts/${t.invoice_id}/print`} target="_blank" rel="noopener noreferrer" className="rounded-xl bg-gray-100 px-3 py-2.5 text-center text-[14px] font-semibold text-orange-600">🧾 {t.invoice_number ?? 'Receipt'}</a>}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
