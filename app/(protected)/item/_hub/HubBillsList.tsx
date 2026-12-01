'use client'
import { useMemo, useState, type ReactNode } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { InfoSheet, ItemLink, c0, c2, dShort, dash, how, useJson } from './HubListKit'
import type { HubCtx } from './useHubState'

// Bills on the shared list engine: a row per bill that expands to its lines.
type Bill = { id: number; bill_number: string | null; bill_date: string; vendor_name: string | null; total: string | number | null; status: string | null; entered_by: string | null; attachments?: unknown[] }
type Line = { id: number; bill_id: number; item_name: string | null; quantity: string | number | null; unit_price: string | number | null; item_total: string | number | null }
type Row = {
  kind: 'bill' | 'line'; key: string; id: number; date: string; vendor?: string; number?: string; total: number; status?: string; by?: string; lineCount?: number
  qty?: number | null; price?: number | null; name?: string
  noVendor?: boolean; noItems?: boolean; mismatch?: boolean; noReceipt?: boolean; noExpense?: boolean; kids?: Row[]
}
const isBill = (r: Row) => r.kind === 'bill'
const COLS: Record<string, EngineCol<Row>> = {
  total: { label: 'Total', w: 70, tip: 'A bill: its total. A line: quantity times price.', render: r => <span className={isBill(r) ? 'font-semibold text-blue-700' : 'text-gray-700'}>{isBill(r) ? c0(r.total) : c2(r.total)}</span>, sort: r => r.total },
  date: { label: 'Date', w: 56, tip: 'Bill date', render: r => (isBill(r) ? <span className="text-gray-700">{dShort(r.date)}</span> : null), sort: r => (isBill(r) ? r.date : null) },
  lines: { label: 'Lines', w: 48, tip: 'How many items are on the bill', render: r => (isBill(r) ? (r.lineCount ? <span className="text-gray-700">{r.lineCount}</span> : <span className="text-red-600">0</span>) : null), sort: r => (isBill(r) ? r.lineCount ?? 0 : null) },
  status: { label: 'Status', w: 62, tip: 'Open, paid and so on', render: r => (isBill(r) ? <span className="text-gray-600">{r.status ?? '—'}</span> : null) },
  vendor: { label: 'Vendor', w: 110, tip: 'Who we bought from', render: r => (isBill(r) ? (r.vendor ? <span className="block truncate text-gray-800">{r.vendor}</span> : <span className="font-bold text-red-600">none</span>) : null), sort: r => (isBill(r) ? (r.vendor ?? '').toLowerCase() : null) },
  by: { label: 'Entered by', w: 70, tip: 'Who entered the bill', render: r => (isBill(r) ? <span className="text-gray-600">{r.by || '—'}</span> : null) },
  qty: { label: 'Qty', w: 48, tip: 'A line: quantity bought', render: r => (!isBill(r) ? (r.qty != null ? <span className="text-gray-800">{r.qty}</span> : dash) : null) },
  price: { label: 'Unit price', w: 62, tip: 'A line: price per unit', render: r => (!isBill(r) ? (r.price != null ? <span className="text-blue-700">{c2(r.price)}</span> : dash) : null) },
  novendor: { label: 'Vendor', w: 52, tip: 'Flag: no vendor recorded', render: r => (isBill(r) ? (r.noVendor ? <span className="font-bold text-red-600">⚠</span> : dash) : null) },
  noitems: { label: 'Items', w: 48, tip: 'Flag: no item list', render: r => (isBill(r) ? (r.noItems ? <span className="font-bold text-red-600">⚠</span> : dash) : null) },
  mismatch: { label: 'Total', w: 48, tip: 'Flag: the items do not add up to the total', render: r => (isBill(r) ? (r.mismatch ? <span className="font-bold text-orange-600">⚠</span> : dash) : null) },
  noreceipt: { label: 'Receipt', w: 56, tip: 'Flag: no receipt attached', render: r => (isBill(r) ? (r.noReceipt ? <span className="font-bold text-orange-600">⚠</span> : dash) : null) },
  noexpense: { label: 'Expense', w: 56, tip: 'Flag: no expense recorded for the bill', render: r => (isBill(r) ? (r.noExpense ? <span className="font-bold text-orange-600">⚠</span> : dash) : null) },
}
const PAGES: EnginePage[] = [
  { title: 'What was bought?', line: 'Tap a bill for its details, or ▸ to see its lines.', keys: ['total', 'date', 'lines', 'status'], how: [how('Total', 'A bill: its total. A line: quantity times price.'), how('Lines', 'How many items are on the bill. Red 0 means no item list.'), how('Status', 'Whether the bill is open or paid.')] },
  { title: 'Who from, and who entered it?', line: 'Red "none" means no vendor was recorded.', keys: ['vendor', 'by'], how: [how('Vendor', 'Who we bought from.'), how('Entered by', 'Who entered the bill.')] },
  { title: 'What is in it?', line: 'Expand a bill to see these for each line.', keys: ['qty', 'price'], how: [how('Qty', 'Quantity bought.'), how('Unit price', 'What each one cost.')] },
  { title: "What's wrong?", line: 'Tap a bill with a ⚠ and fix what is missing.', keys: ['novendor', 'noitems', 'mismatch', 'noreceipt', 'noexpense'], how: [how('Vendor', 'No vendor was recorded.'), how('Items', 'No item list.'), how('Total', 'The items do not add up to the bill total.'), how('Receipt', 'No receipt or scan attached.'), how('Expense', 'No expense recorded for it.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const monthKey = () => new Date().toISOString().slice(0, 7)
const CHIPS: EngineChip<Row>[] = [
  { key: 'novendor', kind: 'flag', label: 'No vendor', test: r => isBill(r) && !!r.noVendor, sort: { key: 'total', dir: -1 }, fix: fix('Bills with no vendor', 'Tap a bill and record who it came from. The biggest first.', ['total', 'date', 'vendor']) },
  { key: 'noitems', kind: 'flag', label: 'No items', test: r => isBill(r) && !!r.noItems, sort: { key: 'total', dir: -1 }, fix: fix('Bills with no item list', 'Tap a bill and add its items.', ['total', 'date', 'lines']) },
  { key: 'mismatch', kind: 'flag', label: 'Mismatch', test: r => isBill(r) && !!r.mismatch, fix: fix('Items do not add up', 'Tap a bill and check its lines against its total.', ['total', 'lines', 'date']) },
  { key: 'noreceipt', kind: 'flag', label: 'No receipt', test: r => isBill(r) && !!r.noReceipt, sort: { key: 'total', dir: -1 }, fix: fix('Bills with no receipt', 'Attach the receipt or scan. The biggest first.', ['total', 'date', 'vendor']) },
  { key: 'noexpense', kind: 'flag', label: 'No expense', test: r => isBill(r) && !!r.noExpense, fix: fix('Bills with no expense', 'Record the expense for the bill.', ['total', 'date', 'vendor']) },
  { key: 'month', kind: 'info', label: 'This month', test: r => isBill(r) && r.date.slice(0, 7) === monthKey(), fix: fix('Bills this month', 'Everything bought this month.', ['total', 'date', 'vendor']) },
  { key: 'big', kind: 'info', label: 'Big', test: r => isBill(r) && r.total >= 1000, sort: { key: 'total', dir: -1 }, fix: fix('Big bills', 'Bills of ₵1,000 or more, largest first.', ['total', 'vendor', 'date']) },
]

export default function HubBillsList({ h, onClassic }: { h: HubCtx; onClassic: (search?: string) => void }) {
  const { data: bills, loading } = useJson<Bill[]>('/api/bills', [])
  const { data: lines } = useJson<Line[]>('/api/bills/all-lines', [])
  const [sel, setSel] = useState<Row | null>(null)
  const f = h.globalFlags as Record<string, { id?: number }[] | undefined> | null
  const rows: Row[] = useMemo(() => {
    const set = (k: string) => new Set((f?.[k] ?? []).map(x => Number(x.id)))
    const nv = set('noVendorBills'), ni = set('noItemsBills'), mm = set('billTotalMismatch'), nr = set('billNoAttachment'), ne = set('billNoExpense')
    const byBill = new Map<number, Line[]>()
    for (const l of Array.isArray(lines) ? lines : []) { const a = byBill.get(l.bill_id) ?? []; a.push(l); byBill.set(l.bill_id, a) }
    return (Array.isArray(bills) ? bills : []).map(b => {
      const ls = byBill.get(b.id) ?? []
      return {
        kind: 'bill' as const, key: 'b' + b.id, id: b.id, date: String(b.bill_date).slice(0, 10), vendor: b.vendor_name ?? '', number: b.bill_number ?? '', total: Number(b.total ?? 0), status: b.status ?? '', by: b.entered_by ?? '', lineCount: ls.length,
        noVendor: nv.has(b.id), noItems: ni.has(b.id), mismatch: mm.has(b.id), noReceipt: nr.has(b.id), noExpense: ne.has(b.id),
        kids: ls.map(l => ({ kind: 'line' as const, key: 'l' + l.id, id: l.id, date: String(b.bill_date).slice(0, 10), total: Number(l.item_total ?? 0), qty: l.quantity != null ? Number(l.quantity) : null, price: l.unit_price != null ? Number(l.unit_price) : null, name: l.item_name ?? '' })),
      }
    })
  }, [bills, lines, f])
  const leftCell = (r: Row, _i: number, ctx: { hasChildren: boolean; expanded: boolean; toggle: () => void }): ReactNode => isBill(r) ? (
    <>
      {ctx.hasChildren ? <button type="button" onClick={e => { e.stopPropagation(); ctx.toggle() }} aria-expanded={ctx.expanded} aria-label={ctx.expanded ? 'Hide lines' : 'Show lines'} className="chip-sm ml-0.5 flex h-8 w-6 shrink-0 items-center justify-center text-[13px] font-bold text-gray-500">{ctx.expanded ? '▾' : '▸'}</button> : <span className="w-6 shrink-0" />}
      <span className="min-w-0 truncate pr-1 font-semibold text-blue-700">{r.vendor || 'No vendor'}<span className="ml-1 font-normal text-gray-400">{r.number ? `#${r.number}` : ''}</span></span>
    </>
  ) : <span className="flex min-w-0 pl-5 pr-1"><ItemLink h={h} name={r.name || 'Item'} className="text-[12px] text-gray-800" /></span>
  return (
    <>
      <ListEngine<Row> rows={rows} rowKey={r => r.key} leftHeader="Bill / line" leftWidth={150} leftSort={r => (isBill(r) ? r.vendor ?? '' : '').toLowerCase()}
        leftCell={leftCell} cols={COLS} pages={PAGES} chips={CHIPS} childrenOf={r => r.kids ?? []}
        onRowClick={r => setSel(r)} rowFill={r => (r.kind === 'line' ? 'bg-sky-50' : undefined)}
        edgeClass={r => (isBill(r) ? (r.noVendor || r.noItems ? 'border-l-red-500' : r.mismatch || r.noReceipt || r.noExpense ? 'border-l-orange-400' : 'border-l-transparent') : 'border-l-sky-200')}
        emptyText={loading ? 'Loading…' : 'No bills match.'} />
      {sel && isBill(sel) && (
        <InfoSheet title={sel.vendor || 'No vendor'} subtitle={`Bill ${sel.number || sel.id} · ${dShort(sel.date)}`} onClose={() => setSel(null)}
          facts={[['Total', c2(sel.total)], ['Status', sel.status || '—'], ['Entered by', sel.by || '—'], ['Lines', String(sel.lineCount ?? 0)],
            ['Missing', [sel.noVendor && 'vendor', sel.noItems && 'items', sel.mismatch && 'total mismatch', sel.noReceipt && 'receipt', sel.noExpense && 'expense'].filter(Boolean).join(', ') || 'nothing']]}
          extra={sel.kids && sel.kids.length > 0 ? <ul className="max-h-48 overflow-y-auto rounded-lg bg-gray-50 p-2 text-[12px]">{sel.kids.map(k => <li key={k.key} className="flex justify-between gap-2 border-b border-gray-100 py-0.5"><ItemLink h={h} name={k.name ?? ""} className="text-[12px]" /><span className="shrink-0 tabular-nums">{k.qty ?? '–'} × {k.price != null ? c2(k.price) : '–'} = {c2(k.total)}</span></li>)}</ul> : undefined}
          actions={[{ label: 'Open in the classic Bills page (edit)', onClick: () => { setSel(null); onClassic(sel.vendor) } }]} />
      )}
      {sel && !isBill(sel) && (
        <InfoSheet title={sel.name || 'Item'} subtitle={dShort(sel.date)} onClose={() => setSel(null)}
          facts={[['Quantity', String(sel.qty ?? '–')], ['Unit price', sel.price != null ? c2(sel.price) : '–'], ['Line total', c2(sel.total)]]} />
      )}
    </>
  )
}
