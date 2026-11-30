'use client'
import { useMemo, useState, type ReactNode } from 'react'
import { fmtTime } from '@/lib/fmtDate'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import type { Tap } from './hubShared'
import type { HubCtx } from './useHubState'

// The Sales Log's sale lines as a list, one row per sale, on the shared list engine. A tap opens the sale's actions (Edit time, Make a job, Undo, Customer).
type Row = {
  key: string; kind: 'tap' | 'rec'; date: string; ts: string; item: string; itemId: number | null; qty: number | null; price: number | null; total: number
  cost: number | null; profit: number | null; margin: number | null; customer: string | null; staff: string; stock: number | null; undone: boolean; gmc: boolean
  tap: Tap | null; invoice: string | null
}
const c0 = (v: number) => `₵${Math.round(v).toLocaleString('en-GH')}`
const c2 = (v: number) => `₵${v.toLocaleString('en-GH', { maximumFractionDigits: 2 })}`
const dash = <span className="text-gray-300">—</span>
const dayShort = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const nm = (n: string | null | undefined) => (n ? n.charAt(0).toUpperCase() + n.slice(1) : '')

const COLS: Record<string, EngineCol<Row>> = {
  day: { label: 'Day', w: 56, tip: 'The day of the sale', render: r => <span className="text-gray-700">{dayShort(r.date)}</span>, sort: r => r.date + r.ts },
  time: { label: 'Time', w: 60, tip: 'When it was tapped', render: r => (r.kind === 'tap' ? <span className="text-gray-700">{fmtTime(r.ts)}</span> : dash), sort: r => (r.kind === 'tap' ? r.ts : null) },
  qty: { label: 'Qty', w: 44, tip: 'Quantity sold', render: r => (r.qty != null ? <span className="text-gray-800">{r.qty}</span> : dash), sort: r => r.qty },
  total: { label: 'Total', w: 66, tip: 'Price times quantity', render: r => <span className={`font-semibold ${r.undone ? 'text-red-600 line-through' : 'text-blue-700'}`}>{c2(r.total)}</span>, sort: r => r.total },
  customer: { label: 'Customer', w: 96, tip: 'Who bought', render: r => (r.customer ? <span className="block truncate text-green-800">{r.customer}</span> : r.kind === 'tap' && !r.undone ? <span className="text-gray-400">＋ walk-in</span> : dash), sort: r => (r.customer ? r.customer.toLowerCase() : null) },
  staff: { label: 'Staff', w: 56, tip: 'Who tapped it', render: r => <span className="text-gray-700">{r.staff || '—'}</span>, sort: r => r.staff || null },
  stock: { label: 'Stock', w: 50, tip: 'Stock left after the sale', render: r => (r.stock != null ? <span className="text-gray-700">{Math.ceil(r.stock)}</span> : dash), sort: r => r.stock },
  price: { label: 'Price', w: 56, tip: 'Selling price', render: r => (r.price != null ? <span className="text-blue-700">{c2(r.price)}</span> : dash), sort: r => r.price },
  cost: { label: 'Cost', w: 56, tip: 'What the item costs us', render: r => (r.cost != null ? <span className="text-gray-700">{c2(r.cost)}</span> : dash), sort: r => r.cost },
  profit: { label: 'Profit', w: 62, tip: 'Total minus cost', render: r => (r.profit != null ? <span className={r.profit < 0 ? 'font-bold text-red-600' : 'text-emerald-700'}>{c2(r.profit)}</span> : dash), sort: r => r.profit },
  margin: { label: 'Margin', w: 56, tip: 'Profit as a share of the total', render: r => (r.margin == null ? dash : <span className={r.margin <= 0 ? 'font-bold text-red-600' : r.margin < 20 ? 'text-amber-600' : 'text-gray-700'}>{r.margin}%</span>), sort: r => r.margin },
  below: { label: 'Below', w: 52, tip: 'Flag: sold at or under cost', render: r => (r.profit != null && r.profit <= 0 && !r.undone && r.kind === 'tap' ? <span className="font-bold text-purple-700">⚠</span> : dash) },
  zero: { label: 'Zero', w: 50, tip: 'Flag: sold for nothing', render: r => (r.total === 0 && !r.undone ? <span className="font-bold text-red-600">⚠</span> : dash) },
  state: { label: 'State', w: 64, tip: 'Undone sales are cancelled', render: r => (r.undone ? <span className="font-bold text-red-600">cancelled</span> : r.kind === 'rec' ? <span className="text-gray-500">record</span> : <span className="text-gray-400">ok</span>) },
}
const how = (a: string, b: string) => ({ what: a, text: b })
const PAGES: EnginePage[] = [
  { title: 'What was sold?', line: 'Tap a sale to edit its time, make a job or undo it.', keys: ['day', 'time', 'qty', 'total'], how: [how('Day, Time', 'When the sale was tapped.'), how('Qty', 'How many were sold.'), how('Total', 'Price times quantity. Struck through red means the sale was undone.')] },
  { title: 'Who sold it, and to whom?', line: 'Tap a sale and use ＋ Customer to name who bought.', keys: ['customer', 'staff', 'stock'], how: [how('Customer', 'Who bought. "＋ walk-in" means nobody is named.'), how('Staff', 'Who tapped the sale.'), how('Stock', 'What was left after the sale.')] },
  { title: 'Did it make money?', line: 'Red profit means the sale lost money.', keys: ['price', 'cost', 'profit', 'margin'], how: [how('Price', 'The selling price.'), how('Cost', 'What the item costs us.'), how('Profit', 'Total minus cost.'), how('Margin', 'Profit as a share of the total. Amber under 20%.')] },
  { title: "What's wrong?", line: 'Tap a ⚠ to open the sale and fix it.', keys: ['below', 'zero', 'state'], how: [how('Below', 'Sold at or under cost.'), how('Zero', 'Sold for nothing: the price may be missing.'), how('State', 'Undone sales show as cancelled.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const CHIPS: EngineChip<Row>[] = [
  { key: 'below', kind: 'flag', label: 'Sold below cost', test: r => r.kind === 'tap' && !r.undone && r.profit != null && r.profit <= 0, sort: { key: 'profit', dir: 1 }, fix: fix('Sold at or under cost', 'Worst first. Tap a sale to correct the price or check the cost.', ['price', 'cost', 'profit']) },
  { key: 'zero', kind: 'flag', label: 'Zero price', test: r => r.total === 0 && !r.undone, fix: fix('Sold for nothing', 'Tap a sale and set the price.', ['day', 'qty', 'total']) },
  { key: 'undone', kind: 'info', label: 'Undone', test: r => r.undone, fix: fix('Cancelled sales', 'Sales that were undone.', ['day', 'time', 'staff', 'total']) },
  { key: 'nocust', kind: 'info', label: 'No customer', test: r => r.kind === 'tap' && !r.undone && !r.customer, fix: fix('Sales with no customer', 'Tap a sale and name who bought.', ['customer', 'total', 'day']) },
  { key: 'cust', kind: 'info', label: 'With customer', test: r => !!r.customer, fix: fix('Sales to named customers', 'Who bought, and how much.', ['customer', 'total', 'day']) },
  { key: 'gmc', kind: 'info', label: 'GMC', test: r => r.gmc, fix: fix('Internal use (GMC)', 'Items taken for use in the shop.', ['day', 'qty', 'cost']) },
  { key: 'big', kind: 'info', label: 'Big sales', test: r => !r.undone && r.total >= 100, sort: { key: 'total', dir: -1 }, fix: fix('Big sales', 'Sales of ₵100 or more, largest first.', ['total', 'customer', 'day']) },
]

export default function HubLogReceiptsList({ h, onOpenDay, onlyDay, clearDay }: { h: HubCtx; onOpenDay: (date: string) => void; onlyDay?: string | null; clearDay?: () => void }) {
  const [sel, setSel] = useState<Row | null>(null)
  const rows: Row[] = useMemo(() => {
    const out: Row[] = []
    for (const [date, logDay] of h.logDays) {
      if (onlyDay && date !== onlyDay) continue
      for (const t of (logDay.taps || []).filter((x): x is Tap => x != null)) {
        const cost = h.liveCostPriceByItemId.get(t.item_id) ?? null, total = Number(t.price) * t.quantity
        const profit = cost != null ? (Number(t.price) - cost) * t.quantity : null
        out.push({ key: 't' + t.id, kind: 'tap', date, ts: t.tapped_at, item: t.item_name, itemId: t.item_id, qty: t.quantity, price: Number(t.price), total, cost, profit,
          margin: profit != null && total > 0 ? Math.round((profit / total) * 100) : null, customer: t.customer_name ?? t.buyer_name ?? t.customer_id_code ?? t.buyer_phone ?? null,
          staff: nm(t.staff_name), stock: t.soh ?? null, undone: !!t.undone, gmc: !!t.is_gmc, tap: t, invoice: t.invoice_number ?? null })
      }
      for (const l of logDay.lines) {
        const q = l.quantity == null ? null : Number(l.quantity), amt = Number(l.item_total ?? 0)
        const cp = l.item_id ? (h.liveCostPriceByItemId.get(l.item_id) ?? null) : null
        const profit = q !== null && cp !== null ? amt - cp * q : null
        out.push({ key: 'r' + l.id, kind: 'rec', date, ts: date, item: l.item_name, itemId: l.item_id, qty: q, price: l.item_price != null ? Number(l.item_price) : null, total: amt, cost: cp, profit,
          margin: profit != null && amt > 0 ? Math.round((profit / amt) * 100) : null, customer: null, staff: '', stock: null, undone: false, gmc: !!l.is_gmc, tap: null, invoice: null })
      }
    }
    return out.sort((a, b) => (a.date === b.date ? (b.ts > a.ts ? 1 : b.ts < a.ts ? -1 : 0) : a.date < b.date ? 1 : -1))
  }, [h.logDays, h.liveCostPriceByItemId, onlyDay])

  const itemOf = (r: Row) => (r.itemId != null ? h.liveAllItems.find(i => i.id === r.itemId) : h.liveAllItems.find(i => i.name.toLowerCase() === r.item.toLowerCase())) ?? null
  const leftCell = (r: Row): ReactNode => (
    <span className="flex min-w-0 items-center gap-1 pl-1.5 pr-1">
      <span className={`shrink-0 rounded px-1 text-[10px] font-bold ${r.gmc ? 'bg-purple-100 text-purple-700' : r.kind === 'rec' ? 'bg-gray-200 text-gray-600' : 'bg-blue-100 text-blue-700'}`}>{r.gmc ? 'GMC' : r.kind === 'rec' ? 'REC' : 'WIC'}</span>
      <span className={`min-w-0 truncate font-semibold ${r.undone ? 'text-red-600 line-through' : 'text-blue-700'}`}>{r.item}</span>
    </span>
  )
  const t = sel?.tap ?? null
  return (
    <>
      {onlyDay && (
        <div className="flex items-center justify-between gap-2 border-b border-blue-200 bg-blue-50 px-3 py-1.5 text-[12px] text-blue-900">
          <span className="font-semibold">Showing {dayShort(onlyDay)} only</span>
          <button type="button" onClick={clearDay} className="chip-sm rounded-full border border-blue-400 bg-white px-2.5 py-0.5 text-[11px] font-bold">All days ✕</button>
        </div>
      )}
      <ListEngine<Row> rows={rows} rowKey={r => r.key} leftHeader="Sale" leftWidth={150} leftSort={r => r.item.toLowerCase()}
        leftCell={leftCell} cols={COLS} pages={PAGES} chips={CHIPS} onRowClick={r => setSel(r)}
        edgeClass={r => (r.undone ? 'border-l-red-400' : r.kind === 'tap' && r.profit != null && r.profit <= 0 ? 'border-l-purple-500' : r.kind === 'rec' ? 'border-l-gray-300' : 'border-l-transparent')}
        emptyText="No sales match." />
      {sel && (
        <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={() => setSel(null)}>
          <div className="w-full rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="mb-2 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className={`truncate text-[16px] font-bold ${sel.undone ? 'text-red-600 line-through' : 'text-gray-900'}`}>{sel.item}</p>
                <p className="text-[13px] text-gray-600">{dayShort(sel.date)}{sel.kind === 'tap' ? ` · ${fmtTime(sel.ts)}` : ''} · {sel.qty ?? '–'} × {sel.price != null ? c2(sel.price) : '–'} = <b>{c2(sel.total)}</b>{sel.profit != null ? ` · profit ${c2(sel.profit)}` : ''}</p>
                <p className="text-[13px] text-gray-600">{sel.customer ? `Customer: ${sel.customer}` : 'No customer named'}{sel.staff ? ` · Staff ${sel.staff}` : ''}</p>
              </div>
              <button type="button" onClick={() => setSel(null)} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
            </div>
            {sel.kind === 'rec' && <p className="mb-2 rounded-lg bg-gray-50 p-2 text-[12px] text-gray-600">Recorded on the day receipt (not tapped). It is read-only.</p>}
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
