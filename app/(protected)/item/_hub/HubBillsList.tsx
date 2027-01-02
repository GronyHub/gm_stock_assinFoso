'use client'
import PageAnalytics from '@/components/PageAnalytics'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { InfoSheet, ItemLink, c0, c2, dShort, dash, how, useJson, InlineField, patchRecord } from './HubListKit'
import type { HubCtx } from './useHubState'
import { PartyLink } from './HubPartyLink'
import HubBillSheet from './HubBillSheet'
import POTab from '../_components/POTab'
import NewPurchaseOrderPage from '../../purchase-orders/new/page'

// Bills on the shared list engine: a row per bill that expands to its lines. Purchase orders (open, received and cancelled) have their own list (mode 'orders'): an order is a bill that has not arrived yet.
type Bill = { id: number; bill_number: string | null; bill_date: string; vendor_name: string | null; total: string | number | null; status: string | null; entered_by: string | null; attachments?: unknown[] }
type Line = { id: number; bill_id: number; item_name: string | null; quantity: string | number | null; unit_price: string | number | null; item_total: string | number | null }
type PL = { item_name: string | null; qty_ordered: string | number | null; qty_received: string | number | null; unit_price: string | number | null }
type PO = { id: number; po_number: string | null; vendor_name: string | null; order_date: string | null; expected_date: string | null; status: string | null; notes: string | null; created_by: string | null; lines: PL[] }
type Row = {
  kind: 'bill' | 'line' | 'order' | 'oline'; key: string; id: number; date: string; vendor?: string; number?: string; total: number; status?: string; by?: string; lineCount?: number
  qty?: number | null; price?: number | null; name?: string
  expected?: string; qo?: number; qr?: number; overdue?: boolean; short?: boolean; notes?: string
  closed?: boolean; cancelled?: boolean; draft?: boolean; notBilled?: boolean; vcp?: boolean; noVendor?: boolean; noItems?: boolean; mismatch?: boolean; noReceipt?: boolean; noExpense?: boolean; kids?: Row[]
}
const isBill = (r: Row) => r.kind === 'bill'
const isOrder = (r: Row) => r.kind === 'order'
const isTop = (r: Row) => r.kind === 'bill' || r.kind === 'order'   // a parent row: a bill or an order
const isLine = (r: Row) => r.kind === 'line' || r.kind === 'oline'
const today = () => new Date().toISOString().slice(0, 10)
const flag = (on: boolean | undefined, tone = 'text-red-600') => (on ? <span className={`font-bold ${tone}`}>⚠</span> : dash)
// Where a calculated column comes from (201, 2 Jan 2027): the owner holds the header to read it.
const ORIGIN_SHORT = { made: 'Ordered minus got, line by line. Nothing is typed in: it changes when a delivery is entered.', links: [] as { label: string; go: () => void }[] }
const ORIGIN_TOTAL = { made: 'Worked out, not typed: an order is quantity ordered times price; a bill is the sum of its lines; a line is quantity times price.', links: [] as { label: string; go: () => void }[] }
const COLS: Record<string, EngineCol<Row>> = {
  total: { label: 'Total', w: 70, tip: 'A bill: its total. An order: its value (quantity ordered times price). A line: quantity times price.', origin: ORIGIN_TOTAL, render: r => <span className={isTop(r) ? 'font-semibold text-blue-700' : 'text-gray-700'}>{isTop(r) ? c0(r.total) : c2(r.total)}</span>, sort: r => r.total },
  date: { label: 'Date / Ordered', w: 70, names: ['Date', 'Ordered'], tip: 'A bill: the bill date. An order: the date it was ordered.', render: r => (isTop(r) ? <span className="text-gray-700">{dShort(r.date)}</span> : null), sort: r => (isTop(r) ? r.date : null) },
  lines: { label: 'Lines', w: 48, tip: 'How many items are on the bill or order', render: r => (isTop(r) ? (r.lineCount ? <span className="text-gray-700">{r.lineCount}</span> : <span className="text-red-600">0</span>) : null), sort: r => (isTop(r) ? r.lineCount ?? 0 : null) },
  status: { align: 'left', label: 'Status', w: 62, tip: 'Open, paid and so on', render: r => (isTop(r) ? <span className="text-gray-600">{r.status || '—'}</span> : null) },
  vendor: { align: 'left', label: 'Vendor', w: 110, tip: 'Who we bought from, or ordered from', render: r => (isTop(r) ? (r.vendor ? <PartyLink kind="vendor" name={r.vendor} className="block text-gray-800" /> : <span className="font-bold text-red-600">none</span>) : null), sort: r => (isTop(r) ? (r.vendor ?? '').toLowerCase() : null) },
  by: { align: 'left', label: 'By', w: 70, tip: 'Who entered the bill, or created the order', render: r => (isTop(r) ? <span className="text-gray-600">{r.by || '—'}</span> : null) },
  expected: { label: 'Expected', w: 62, tip: 'An order: when it should arrive (red when late)', render: r => (isOrder(r) ? (r.expected ? <span className={r.overdue ? 'font-bold text-red-600' : 'text-gray-700'}>{dShort(r.expected)}</span> : dash) : null), sort: r => (isOrder(r) ? r.expected ?? null : null) },
  qo: { label: 'Ordered', w: 58, tip: 'Quantity ordered', render: r => (isOrder(r) || r.kind === 'oline' ? <span className="text-gray-800">{r.qo}</span> : null), sort: r => (isOrder(r) || r.kind === 'oline' ? r.qo ?? 0 : null) },
  qr: { label: 'Got', w: 48, tip: 'Quantity received', render: r => (isOrder(r) || r.kind === 'oline' ? <span className={(r.qr ?? 0) >= (r.qo ?? 0) ? 'text-green-700' : 'text-gray-800'}>{r.qr}</span> : null), sort: r => (isOrder(r) || r.kind === 'oline' ? r.qr ?? 0 : null) },
  left: { label: 'Short', w: 52, tip: 'Still to arrive', origin: ORIGIN_SHORT, render: r => (isOrder(r) || r.kind === 'oline' ? ((r.qo ?? 0) - (r.qr ?? 0) > 0 ? <span className="font-bold text-orange-600">{(r.qo ?? 0) - (r.qr ?? 0)}</span> : dash) : null), sort: r => (isOrder(r) || r.kind === 'oline' ? (r.qo ?? 0) - (r.qr ?? 0) : null) },
  qty: { label: 'Qty', w: 48, tip: 'Quantity bought (or ordered)', render: r => (r.kind === 'line' || r.kind === 'oline' ? (r.qty != null ? <span className="text-gray-800">{r.qty}</span> : dash) : null) },
  price: { label: 'Unit price', w: 62, tip: 'Price per unit', render: r => (r.kind === 'line' || r.kind === 'oline' ? (r.price != null ? <span className="text-blue-700">{c2(r.price)}</span> : dash) : null) },
  novendor: { label: 'Vendor', w: 52, tip: 'Fix task: no vendor recorded', render: r => (isTop(r) ? (r.noVendor ? <span className="font-bold text-red-600">⚠</span> : dash) : null) },
  noitems: { label: 'Items', w: 48, tip: 'Fix task: no item list', render: r => (isBill(r) ? (r.noItems ? <span className="font-bold text-red-600">⚠</span> : dash) : null) },
  mismatch: { label: 'Total', w: 48, tip: 'Fix task: the items do not add up to the total', render: r => (isBill(r) ? (r.mismatch ? <span className="font-bold text-orange-600">⚠</span> : dash) : null) },
  noreceipt: { label: 'Receipt', w: 56, tip: 'Fix task: no receipt attached', render: r => (isBill(r) ? (r.noReceipt ? <span className="font-bold text-orange-600">⚠</span> : dash) : null) },
  noexpense: { label: 'Expense', w: 56, tip: 'Fix task: no expense recorded for the bill', render: r => (isBill(r) ? (r.noExpense ? <span className="font-bold text-orange-600">⚠</span> : dash) : null) },
  overdue: { label: 'Late', w: 46, tip: 'Fix task on an order: past its expected date', render: r => (isOrder(r) ? flag(r.overdue) : null) },
  short: { label: 'Short', w: 50, tip: 'Fix task on an order: not everything has arrived', render: r => (isOrder(r) ? flag(r.short, 'text-orange-600') : null) },
}
const PAGES: EnginePage[] = [
  { title: 'What was bought?', line: 'Tap a row for details, ▸ for its lines.', keys: ['date', 'total', 'lines', 'status'], how: [how('Date / Ordered', 'A bill: the bill date. An order (the blue rows at the top): the date it was ordered.'), how('Total', 'A bill: its total. An order: its value. A line: quantity times price.'), how('Lines', 'How many items. Red 0 means no item list.'), how('Status', 'Whether it is open or paid.')] },
  { title: 'Who from?', line: 'Red "none" means no vendor was recorded.', keys: ['vendor', 'by'], how: [how('Vendor', 'Who we bought from, or ordered from.'), how('By', 'Who entered the bill, or created the order.')] },
  { title: 'Did the order arrive?', line: 'Orders only: ordered, received, still to come.', keys: ['expected', 'qo', 'qr', 'left', 'overdue'], how: [how('Expected', 'When the order should arrive. Red means it is late.'), how('Ordered, Got', 'Quantity ordered and received.'), how('Short', 'Still to arrive. Orange means something is missing.')] },
  { title: 'What is in it?', line: 'Expand a bill to see these for each line.', keys: ['qty', 'price'], how: [how('Qty', 'Quantity bought.'), how('Unit price', 'What each one cost.')] },
  { title: "What's wrong?", line: 'Bills only. Tap a row with a ⚠ and fix it.', keys: ['novendor', 'noitems', 'mismatch', 'noreceipt', 'noexpense'], how: [how('Vendor', 'No vendor was recorded.'), how('Items', 'No item list.'), how('Total', 'The items do not add up to the bill total.'), how('Receipt', 'No receipt or scan attached.'), how('Expense', 'No expense recorded for it.'), how('Late', 'An order past its expected date.'), how('Short', 'An order not fully received.')] },
]
const PAGES_ORD: EnginePage[] = [
  { title: 'What was ordered?', line: 'Every item on each order, with what came.', keys: ['date', 'qo', 'qr', 'left', 'total'], how: [how('Ordered (date)', 'The date it was ordered.'), how('Ordered, Got, Short', 'On an order: the totals. On each item: quantity ordered, received and still to come.'), how('Total', 'Its value: quantity ordered times price.')] },
  { title: 'Who from?', line: 'Red "none" means no vendor was recorded.', keys: ['vendor', 'by'], how: [how('Vendor', 'Who the order is with.'), how('By', 'Who created the order.')] },
  { title: 'Did it arrive?', line: 'When it was due, and where it stands.', keys: ['expected', 'overdue', 'status', 'lines'], how: [how('Expected', 'When it should arrive. Red means it is late.'), how('Late', 'Past its expected date.'), how('Status', 'Draft, sent and so on.'), how('Lines', 'How many items are on the order.')] },
  { title: 'What is in it?', line: 'Expand an order to see these for each line.', keys: ['qty', 'price'], how: [how('Qty', 'Quantity ordered.'), how('Unit price', 'Price per unit.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const monthKey = () => new Date().toISOString().slice(0, 7)
const CHIPS: EngineChip<Row>[] = [
  { key: 'novendor', level: 'bill', kind: 'flag', label: 'No vendor', test: r => isBill(r) && !!r.noVendor, sort: { key: 'total', dir: -1 }, fix: fix('Bills with no vendor', 'Choose the vendor in the row. The biggest first.', ['total', 'date', 'vendor']) },
  { key: 'noitems', level: 'bill', kind: 'flag', label: 'No items', test: r => isBill(r) && !!r.noItems, sort: { key: 'total', dir: -1 }, fix: fix('Bills with no item list', 'Tap a bill and add its items.', ['total', 'date', 'lines']) },
  { key: 'mismatch', level: 'bill', kind: 'flag', label: 'Mismatch', test: r => isBill(r) && !!r.mismatch, fix: fix('Items do not add up', 'Tap a bill and check its lines against its total.', ['total', 'lines', 'date']) },
  { key: 'noreceipt', level: 'bill', kind: 'flag', label: 'No receipt', test: r => isBill(r) && !!r.noReceipt, sort: { key: 'total', dir: -1 }, fix: fix('Bills with no receipt', 'Attach the receipt or scan. The biggest first.', ['total', 'date', 'vendor']) },
  { key: 'noexpense', level: 'bill', kind: 'flag', label: 'No expense', test: r => isBill(r) && !!r.noExpense, fix: fix('Bills with no expense', 'Record the expense for the bill.', ['total', 'date', 'vendor']) },
  { key: 'vcp', level: 'bill', kind: 'flag', label: 'VCP jump', test: r => isBill(r) && !!r.vcp, sort: { key: 'total', dir: -1 }, fix: fix('Bills with a cost jump', 'An item on the bill cost 20% or more above its last price. Check the bill and the price.', ['total', 'date', 'vendor']) },
  { key: 'month', level: 'bill', kind: 'info', label: 'This month', test: r => isBill(r) && r.date.slice(0, 7) === monthKey(), fix: fix('Bills this month', 'Everything bought this month.', ['total', 'date', 'vendor']) },
  { key: 'big', level: 'bill', kind: 'info', label: 'Big', test: r => isBill(r) && r.total >= 1000, sort: { key: 'total', dir: -1 }, fix: fix('Big bills', 'Bills of ₵1,000 or more, largest first.', ['total', 'vendor', 'date']) },
  { key: 'late', level: 'order', kind: 'flag', label: 'Late', test: r => isOrder(r) && !!r.overdue, sort: { key: 'expected', dir: 1 }, fix: fix('Late orders', 'Past their expected date. Oldest first: call the vendor.', ['total', 'expected', 'left']) },
  { key: 'oshort', level: 'order', kind: 'flag', label: 'Short', test: r => isOrder(r) && !!r.short, fix: fix('Not fully received', 'Something is still to arrive.', ['total', 'qo', 'qr', 'left']) },
  { key: 'onovendor', level: 'order', kind: 'flag', label: 'No vendor', test: r => isOrder(r) && !!r.noVendor, fix: fix('Orders with no vendor', 'Choose the vendor in the row.', ['total', 'date', 'vendor']) },
  { key: 'odraft', level: 'order', kind: 'flag', label: 'Draft', test: r => isOrder(r) && !!r.draft, fix: fix('Draft orders', 'Started but never sent to the vendor. Send or delete them.', ['total', 'date', 'vendor']) },
  { key: 'onotbilled', level: 'order', kind: 'flag', label: 'Not billed', test: r => isOrder(r) && !!r.notBilled, fix: fix('Sent, nothing received', 'Sent to the vendor but nothing received and no bill yet.', ['total', 'date', 'vendor']) },
  { key: 'ogot', level: 'order', kind: 'info', label: 'Received', test: r => isOrder(r) && !!r.closed && !r.cancelled, fix: fix('Received orders', 'Orders that arrived in full. Newest first.', ['total', 'date', 'vendor']) },
  { key: 'ocancel', level: 'order', kind: 'info', label: 'Cancelled', test: r => isOrder(r) && !!r.cancelled, fix: fix('Cancelled orders', 'Orders that were called off.', ['total', 'date', 'vendor']) },
  { key: 'oopen', level: 'order', kind: 'info', label: 'Waiting', test: r => isOrder(r) && !r.closed, sort: { key: 'total', dir: -1 }, fix: fix('Orders still waiting', 'Not fully received yet, largest first.', ['total', 'expected', 'left']) },
]

export default function HubBillsList({ h, onClassic, search = '', mode = 'bills' }: { h: HubCtx; onClassic: (search?: string) => void; search?: string; mode?: 'bills' | 'orders' }) {
  const { data: bills, loading, reload: reloadBills } = useJson<Bill[]>('/api/bills', [])
  const { data: lines, reload: reloadLines } = useJson<Line[]>('/api/bills/all-lines', [])
  const { data: pos, reload: reloadPos } = useJson<PO[]>('/api/purchase-orders', [])
  // A bill or order with no vendor: choose the vendor in the row itself.
  const { data: vendorList } = useJson<{ id: number; display_name: string | null; company_name: string | null; is_internal?: boolean | null }[]>('/api/vendors', [])
  const vendorOpts = useMemo(() => (Array.isArray(vendorList) ? vendorList : []).filter(v => !v.is_internal).map(v => ({ id: v.id, name: v.display_name || v.company_name || `Vendor ${v.id}` })).sort((a, b) => a.name.localeCompare(b.name)), [vendorList])
  const cols = useMemo<Record<string, EngineCol<Row>>>(() => ({
    ...COLS,
    vendor: { ...COLS.vendor, w: 150, render: r => (isTop(r) ? (r.vendor ? <PartyLink kind="vendor" name={r.vendor} className="block text-gray-800" /> : (r.kind === 'bill' || r.kind === 'order') ? <InlineField kind="select" placeholder="vendor?" options={vendorOpts.map(v => [String(v.id), v.name])} save={id => { const v = vendorOpts.find(x => String(x.id) === id); if (!v) return Promise.resolve('Choose a vendor.'); return r.kind === 'order' ? patchRecord(`/api/purchase-orders/${r.id}`, { vendorId: v.id, vendorName: v.name }, ['/api/purchase-orders']) : patchRecord(`/api/bills/${r.id}`, { vendor_name: v.name }, ['/api/bills'], 'PUT') }} /> : <span className="font-bold text-red-600">none</span>) : null) },
  }), [vendorOpts])
  const [openPo, setOpenPo] = useState<number | null>(null)   // an order opened full screen: receive, edit, send, cancel, discrepancies
  const [newPo, setNewPo] = useState(false)
  // The toolbar's ＋ Order and ⋯ → Check vs Bills reach this list by events.
  useEffect(() => {
    if (mode !== 'orders') return
    const add = () => setNewPo(true)
    const check = async () => {
      if (!confirm('Check every received order against its bills? An order marked received with no bill is put back to not received.')) return
      try { const r = await fetch('/api/purchase-orders/reconcile', { method: 'POST' }); const d = await r.json(); const fixed = (d.fixed ?? []) as { po_number: string }[]; alert(fixed.length ? `Put back to "not received" (no bill found): ${fixed.map(x => x.po_number).join(', ')}` : 'Every received purchase order has its bill. Nothing to fix.'); reloadPos() } catch { alert('Could not check. Try again.') }
    }
    window.addEventListener('po-new', add); window.addEventListener('po-reconcile', check)
    return () => { window.removeEventListener('po-new', add); window.removeEventListener('po-reconcile', check) }
  }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps
  const [sel, setSel] = useState<Row | null>(null)
  const f = h.globalFlags as Record<string, { id?: number }[] | undefined> | null
  const rows: Row[] = useMemo(() => {
    const set = (k: string) => new Set((f?.[k] ?? []).map(x => Number(x.id)))
    const vcpBills = new Set(((f?.['vcpJumps'] ?? []) as unknown as { bill_id?: number }[]).map(x => Number(x.bill_id)))
    const nv = set('noVendorBills'), ni = set('noItemsBills'), mm = set('billTotalMismatch'), nr = set('billNoAttachment'), ne = set('billNoExpense')
    const byBill = new Map<number, Line[]>()
    for (const l of Array.isArray(lines) ? lines : []) { const a = byBill.get(l.bill_id) ?? []; a.push(l); byBill.set(l.bill_id, a) }
    const billRows: Row[] = (Array.isArray(bills) ? bills : []).map(b => {
      const ls = byBill.get(b.id) ?? []
      return {
        kind: 'bill' as const, key: 'b' + b.id, id: b.id, date: String(b.bill_date).slice(0, 10), vendor: b.vendor_name ?? '', number: b.bill_number ?? '', total: Number(b.total ?? 0), status: b.status ?? '', by: b.entered_by ?? '', lineCount: ls.length,
        vcp: vcpBills.has(b.id), noVendor: nv.has(b.id), noItems: ni.has(b.id), mismatch: mm.has(b.id), noReceipt: nr.has(b.id), noExpense: ne.has(b.id),
        kids: ls.map(l => ({ kind: 'line' as const, key: 'l' + l.id, id: l.id, date: String(b.bill_date).slice(0, 10), total: Number(l.item_total ?? 0), qty: l.quantity != null ? Number(l.quantity) : null, price: l.unit_price != null ? Number(l.unit_price) : null, name: l.item_name ?? '' })),
      }
    })
    // Orders still waiting (not fully received, not cancelled) go first: an order is a bill that has not arrived yet.
    const orderRows: Row[] = []
    for (const o of Array.isArray(pos) ? pos : []) {
      const ols = o.lines ?? []
      const kids: Row[] = ols.map((l, i) => { const qo = Number(l.qty_ordered ?? 0), qr = Number(l.qty_received ?? 0), pr = Number(l.unit_price ?? 0); return { kind: 'oline' as const, key: `ol${o.id}-${i}`, id: o.id, date: '', total: qo * pr, qo, qr, qty: qo, price: pr, name: l.item_name ?? 'Item' } })
      const qo = kids.reduce((x, k) => x + (k.qo ?? 0), 0), qr = kids.reduce((x, k) => x + (k.qr ?? 0), 0)
      const cancelled = /cancel/i.test(o.status ?? ''), complete = (kids.length > 0 && kids.every(k => (k.qr ?? 0) >= (k.qo ?? 0))) || /receiv|complete|closed/i.test(o.status ?? '')
      const closed = cancelled || complete   // received or cancelled: kept in the list as history
      const expected = o.expected_date ? String(o.expected_date).slice(0, 10) : ''
      orderRows.push({ kind: 'order', key: 'o' + o.id, id: o.id, date: o.order_date ? String(o.order_date).slice(0, 10) : '', vendor: o.vendor_name ?? '', number: o.po_number ?? '', total: kids.reduce((x, k) => x + k.total, 0), status: o.status ?? '', by: o.created_by ?? '', lineCount: kids.length,
        expected, qo, qr, closed, cancelled, draft: /draft/i.test(o.status ?? ''), notBilled: /sent/i.test(o.status ?? '') && qr === 0, overdue: !closed && !!expected && expected < today(), short: !closed && qo - qr > 0, noVendor: !o.vendor_name, notes: o.notes ?? '', kids })
    }
    const all = mode === 'orders' ? [...orderRows].sort((a, b2) => (b2.date || '').localeCompare(a.date || '')) : billRows
    const q = search.trim().toLowerCase()
    const vf = h.liveBillsVendorFilter, mf = h.liveBillsMonthFilter, yf = h.liveBillsYearFilter
    const scoped = all.filter(r => (vf == null || (r.vendor ?? '') === vf) && (mf == null || Number(r.date.slice(5, 7)) === mf) && (yf == null || Number(r.date.slice(0, 4)) === yf))
    if (!q) return scoped
    return scoped.filter(r => [r.vendor, r.number, r.status, r.by, r.date, r.notes].some(x => (x ?? '').toLowerCase().includes(q)) || (r.kids ?? []).some(k => (k.name ?? '').toLowerCase().includes(q)))
  }, [bills, lines, pos, f, search, mode, h.liveBillsVendorFilter, h.liveBillsMonthFilter, h.liveBillsYearFilter])
  // The Filter menu on the toolbar offers the vendors and years that exist in this list.
  const { setLiveBillsAvailableVendors, setLiveBillsAvailableYears } = h
  useEffect(() => {
    const src: { vendor?: string; date: string }[] = mode === 'orders' ? (Array.isArray(pos) ? pos : []).map(o => ({ vendor: o.vendor_name ?? '', date: String(o.order_date ?? '').slice(0, 10) })) : (Array.isArray(bills) ? bills : []).map(x => ({ vendor: x.vendor_name ?? '', date: String(x.bill_date).slice(0, 10) }))
    setLiveBillsAvailableVendors(Array.from(new Set(src.map(s => s.vendor ?? '').filter(Boolean))).sort((a, c) => a.localeCompare(c)))
    setLiveBillsAvailableYears(Array.from(new Set(src.map(s => Number(s.date.slice(0, 4))).filter(Boolean))).sort((a, c) => c - a))
  }, [bills, pos, mode, setLiveBillsAvailableVendors, setLiveBillsAvailableYears])
  const openOrders = useMemo(() => (Array.isArray(pos) ? pos : []).filter(o => { const ls = o.lines ?? []; return !/cancel/i.test(o.status ?? '') && !((ls.length > 0 && ls.every(l => Number(l.qty_received ?? 0) >= Number(l.qty_ordered ?? 0))) || /receiv|complete|closed/i.test(o.status ?? '')) }).length, [pos])
  const leftCell = (r: Row, _i: number, ctx: { hasChildren: boolean; expanded: boolean; toggle: () => void }): ReactNode => isTop(r) ? (
    <>
      {ctx.hasChildren ? <button type="button" onClick={e => { e.stopPropagation(); ctx.toggle() }} aria-expanded={ctx.expanded} aria-label={ctx.expanded ? 'Hide lines' : 'Show lines'} className="chip-sm ml-0.5 flex h-6 w-6 shrink-0 items-center justify-center text-[13px] font-bold text-gray-500">{ctx.expanded ? '▾' : '▸'}</button> : <span className="w-6 shrink-0" />}
      <span className="min-w-0 truncate pr-1 font-semibold text-blue-700">{isOrder(r) && <span className="mr-1 rounded bg-sky-200 px-1 text-[9px] font-bold text-sky-900">ORDER</span>}{r.vendor || 'No vendor'}<span className="ml-1 font-normal text-gray-400">{r.number ? `#${r.number}` : ''}</span></span>
    </>
  ) : <span className="flex min-w-0 pl-5 pr-1"><ItemLink h={h} name={r.name || 'Item'} className={`text-[12px] text-gray-800 ${r.kind === 'oline' ? '!whitespace-normal !overflow-visible !text-clip leading-tight' : ''}`} />{r.kind === 'oline' && <span className="ml-1 shrink-0 text-[10px] text-gray-500">{r.qr}/{r.qo}</span>}</span>
  return (
    <>
      <ListEngine<Row> sidePage={{ label: 'Analytics', render: () => <PageAnalytics page={mode === 'orders' ? 'orders' : 'bills'} /> }} lawsArea={mode === 'orders' ? 'po' : 'bills'} chipsOneLine rows={rows} persistKey={mode === 'orders' ? 'orders' : 'bills'} rowKey={r => r.key} leftHeader={mode === 'orders' ? 'Order' : 'Bill'} leftWidth={mode === 'orders' ? 200 : 150} startOpen={mode === 'orders'} leftSort={r => (isTop(r) ? r.vendor ?? '' : '').toLowerCase()}
        leftCell={leftCell} cols={cols} pages={mode === 'orders' ? PAGES_ORD : PAGES} chips={CHIPS.filter(c => c.level === (mode === 'orders' ? 'order' : 'bill'))} extras={mode === 'bills' && openOrders > 0 ? [{ key: 'orders', label: 'Orders waiting', n: openOrders, go: () => h.selectLiveBillsRadio('purchase_orders') }] : undefined} childrenOf={r => r.kids ?? []}
        onRowClick={r => setSel(r)} rowFill={r => (isOrder(r) || r.kind === 'oline' ? 'bg-sky-50' : r.kind === 'line' ? 'bg-slate-50' : undefined)}
        edgeClass={r => (isOrder(r) ? (r.overdue || r.noVendor ? 'border-l-red-500' : r.short ? 'border-l-orange-400' : 'border-l-sky-400') : isBill(r) ? (r.noVendor || r.noItems ? 'border-l-red-500' : r.mismatch || r.noReceipt || r.noExpense ? 'border-l-orange-400' : 'border-l-transparent') : 'border-l-sky-200')}
        emptyText={loading ? 'Loading…' : mode === 'orders' ? 'No orders match.' : 'No bills match.'} />
      {sel && isOrder(sel) && (
        <InfoSheet title={sel.vendor || 'No vendor'} subtitle={`Order ${sel.number || sel.id} · ${dShort(sel.date)}`} onClose={() => setSel(null)}
          facts={[['Value', c2(sel.total)], ['Status', sel.status || '—'], ['Expected', sel.expected ? dShort(sel.expected) : '—'], ['Created by', sel.by || '—'], ['Ordered', String(sel.qo ?? 0)], ['Received', String(sel.qr ?? 0)], ['Notes', sel.notes || '—']]}
          extra={sel.kids && sel.kids.length > 0 ? <ul className="max-h-48 overflow-y-auto rounded-lg bg-gray-50 p-2 text-[12px]">{sel.kids.map(k => <li key={k.key} className="flex justify-between gap-2 border-b border-gray-100 py-0.5"><ItemLink h={h} name={k.name ?? ''} className="text-[12px]" /><span className="shrink-0 tabular-nums">{k.qr}/{k.qo}</span></li>)}</ul> : undefined}
          actions={[{ label: 'Open the order: receive, edit, send, cancel', onClick: () => { setOpenPo(sel.id); setSel(null) } }, { label: 'Print the order', onClick: () => { window.open(`/purchase-orders/${sel.id}/print`, '_blank') } }]} />
      )}
      {sel && isBill(sel) && (() => {
        const cur = rows.find(r => r.key === sel.key) ?? sel
        return <HubBillSheet key={cur.id} bill={{ id: cur.id, vendor: cur.vendor ?? '', date: cur.date, number: cur.number ?? '', total: cur.total, status: cur.status ?? '', by: cur.by ?? '',
          missing: [cur.noVendor && 'vendor', cur.noItems && 'items', cur.mismatch && 'total mismatch', cur.noReceipt && 'receipt', cur.noExpense && 'expense'].filter(Boolean).join(', '),
          lines: (cur.kids ?? []).map(k => ({ id: k.id, name: k.name ?? '', qty: k.qty ?? null, price: k.price ?? null, total: k.total })) }}
          onChanged={() => { reloadBills(); reloadLines() }} onClose={() => setSel(null)} />
      })()}
      {sel && sel.kind === 'line' && (
        <InfoSheet title={sel.name || 'Item'} subtitle={dShort(sel.date)} onClose={() => setSel(null)}
          facts={[['Quantity', String(sel.qty ?? '–')], ['Unit price', sel.price != null ? c2(sel.price) : '–'], ['Line total', c2(sel.total)]]} />
      )}
      {openPo != null && <POTab search="" openId={openPo} onClose={() => { setOpenPo(null); reloadPos() }} />}
      {newPo && (
        <div className="fixed inset-0 z-[85] flex flex-col bg-white">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2"><p className="text-[15px] font-bold text-[#14213D]">New purchase order</p><button type="button" onClick={() => setNewPo(false)} className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-bold text-gray-700">Close</button></div>
          <div className="min-h-0 flex-1 overflow-auto px-3 pb-6"><NewPurchaseOrderPage onSuccess={() => { setNewPo(false); reloadPos() }} /></div>
        </div>
      )}
    </>
  )
}
