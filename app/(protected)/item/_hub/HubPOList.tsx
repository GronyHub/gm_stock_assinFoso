'use client'
import { useMemo, useState, type ReactNode } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import type { HubCtx } from './useHubState'
import { InfoSheet, ItemLink, c0, c2, dShort, dash, how, useJson } from './HubListKit'

// Purchase orders on the shared list engine: a row per order that expands to its lines.
type PL = { item_name: string | null; qty_ordered: string | number | null; qty_received: string | number | null; unit_price: string | number | null }
type PO = { id: number; po_number: string | null; vendor_name: string | null; order_date: string | null; expected_date: string | null; status: string | null; notes: string | null; created_by: string | null; lines: PL[] }
type Row = {
  kind: 'po' | 'line'; key: string; name: string; number?: string; vendor?: string; ordered?: string; expected?: string; status?: string; value: number; lines?: number; qo: number; qr: number
  overdue?: boolean; short?: boolean; noVendor?: boolean; complete?: boolean; cancelled?: boolean; notes?: string; by?: string; kids?: Row[]
}
const isPo = (r: Row) => r.kind === 'po'
const flag = (on: boolean | undefined, tone = 'text-red-600') => (on ? <span className={`font-bold ${tone}`}>⚠</span> : dash)
const today = () => new Date().toISOString().slice(0, 10)
// Where a calculated column comes from (201, 2 Jan 2027): the owner holds the header to read it.
const ORIGIN_SHORT = { made: 'Ordered minus got, line by line. Nothing is typed in: it changes when a delivery is entered.', links: [] as { label: string; go: () => void }[] }
const COLS: Record<string, EngineCol<Row>> = {
  value: { label: 'Value', w: 70, tip: 'Quantity ordered times price', render: r => <span className={isPo(r) ? 'font-semibold text-blue-700' : 'text-gray-700'}>{isPo(r) ? c0(r.value) : c2(r.value)}</span>, sort: r => r.value },
  ordered: { label: 'Ordered', w: 58, tip: 'Order date', render: r => (isPo(r) ? <span className="text-gray-700">{dShort(r.ordered)}</span> : null), sort: r => (isPo(r) ? r.ordered ?? null : null) },
  expected: { label: 'Expected', w: 62, tip: 'When it should arrive', render: r => (isPo(r) ? (r.expected ? <span className={r.overdue ? 'font-bold text-red-600' : 'text-gray-700'}>{dShort(r.expected)}</span> : dash) : null), sort: r => (isPo(r) ? r.expected ?? null : null) },
  status: { label: 'Status', w: 62, tip: 'Where the order stands', render: r => (isPo(r) ? <span className="text-gray-600">{r.status || '—'}</span> : null) },
  lines: { label: 'Lines', w: 46, tip: 'How many items are ordered', render: r => (isPo(r) ? <span className="text-gray-700">{r.lines}</span> : null) },
  qo: { label: 'Ordered', w: 56, tip: 'Quantity ordered', render: r => <span className="text-gray-800">{r.qo}</span>, sort: r => r.qo },
  qr: { label: 'Got', w: 48, tip: 'Quantity received', render: r => <span className={r.qr >= r.qo ? 'text-green-700' : 'text-gray-800'}>{r.qr}</span>, sort: r => r.qr },
  left: { label: 'Short', w: 52, tip: 'Still to arrive', origin: ORIGIN_SHORT, render: r => (r.qo - r.qr > 0 ? <span className="font-bold text-orange-600">{r.qo - r.qr}</span> : dash), sort: r => r.qo - r.qr },
  overdue: { label: 'Late', w: 46, tip: 'Fix task: past its expected date and not complete', render: r => (isPo(r) ? flag(r.overdue) : null) },
  short: { label: 'Short', w: 50, tip: 'Fix task: not everything has arrived', render: r => (isPo(r) ? flag(r.short, 'text-orange-600') : null) },
  novendor: { label: 'Vendor', w: 52, tip: 'Fix task: no vendor on the order', render: r => (isPo(r) ? flag(r.noVendor) : null) },
}
const PAGES: EnginePage[] = [
  { title: 'What was ordered?', line: 'Tap an order for its details, or ▸ to see its lines.', keys: ['value', 'ordered', 'expected', 'status'], how: [how('Value', 'Quantity ordered times price.'), how('Expected', 'When it should arrive. Red means it is late.'), how('Status', 'Where the order stands.')] },
  { title: 'Did it arrive?', line: 'Ordered, received and still to come.', keys: ['lines', 'qo', 'qr', 'left'], how: [how('Ordered, Got', 'Quantity ordered and received.'), how('Short', 'Still to arrive. Orange means something is missing.')] },
  { title: "What's wrong?", line: 'Tap an order with a ⚠ and follow it up.', keys: ['overdue', 'short', 'novendor'], how: [how('Late', 'Past the expected date and not complete.'), how('Short', 'Not everything has arrived.'), how('Vendor', 'No vendor on the order.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const CHIPS: EngineChip<Row>[] = [
  { key: 'overdue', kind: 'flag', label: 'Late', test: r => isPo(r) && !!r.overdue, sort: { key: 'expected', dir: 1 }, fix: fix('Late orders', 'Past their expected date. Oldest first: call the vendor.', ['value', 'expected', 'left']) },
  { key: 'short', kind: 'flag', label: 'Short', test: r => isPo(r) && !!r.short, fix: fix('Not fully received', 'Something is still to arrive.', ['value', 'qo', 'qr', 'left']) },
  { key: 'novendor', kind: 'flag', label: 'No vendor', test: r => isPo(r) && !!r.noVendor, fix: fix('Orders with no vendor', 'Tap and record who the order is with.', ['value', 'ordered']) },
  { key: 'open', kind: 'info', label: 'Open', test: r => isPo(r) && !r.complete && !r.cancelled, sort: { key: 'value', dir: -1 }, fix: fix('Open orders', 'Not complete yet, largest first.', ['value', 'expected', 'left']) },
  { key: 'done', kind: 'info', label: 'Done', test: r => isPo(r) && !!r.complete, fix: fix('Received orders', 'Complete orders.', ['value', 'ordered', 'qr']) },
]

export default function HubPOList({ h, onClassic }: { h: HubCtx; onClassic: (search?: string) => void }) {
  const { data, loading } = useJson<PO[]>('/api/purchase-orders', [])
  const [sel, setSel] = useState<Row | null>(null)
  const rows: Row[] = useMemo(() => (Array.isArray(data) ? data : []).map(p => {
    const ls = p.lines ?? []
    const kids: Row[] = ls.map((l, i) => { const qo = Number(l.qty_ordered ?? 0), qr = Number(l.qty_received ?? 0), pr = Number(l.unit_price ?? 0); return { kind: 'line', key: `l${p.id}-${i}`, name: l.item_name ?? 'Item', value: qo * pr, qo, qr } })
    const qo = kids.reduce((s, k) => s + k.qo, 0), qr = kids.reduce((s, k) => s + k.qr, 0)
    const cancelled = /cancel/i.test(p.status ?? ''), complete = kids.length > 0 && kids.every(k => k.qr >= k.qo) || /receiv|complete|closed/i.test(p.status ?? '')
    const expected = p.expected_date ? String(p.expected_date).slice(0, 10) : ''
    return { kind: 'po' as const, key: 'p' + p.id, name: p.vendor_name || 'No vendor', number: p.po_number ?? '', vendor: p.vendor_name ?? '', ordered: p.order_date ? String(p.order_date).slice(0, 10) : '', expected, status: p.status ?? '',
      value: kids.reduce((s, k) => s + k.value, 0), lines: kids.length, qo, qr, overdue: !!expected && expected < today() && !complete && !cancelled, short: !complete && !cancelled && qo - qr > 0, noVendor: !p.vendor_name,
      complete, cancelled, notes: p.notes ?? '', by: p.created_by ?? '', kids }
  }), [data])
  const leftCell = (r: Row, _i: number, ctx: { hasChildren: boolean; expanded: boolean; toggle: () => void }): ReactNode => isPo(r) ? (
    <>
      {ctx.hasChildren ? <button type="button" onClick={e => { e.stopPropagation(); ctx.toggle() }} aria-expanded={ctx.expanded} aria-label={ctx.expanded ? 'Hide lines' : 'Show lines'} className="chip-sm ml-0.5 flex h-8 w-6 shrink-0 items-center justify-center text-[13px] font-bold text-gray-500">{ctx.expanded ? '▾' : '▸'}</button> : <span className="w-6 shrink-0" />}
      <span className="min-w-0 truncate pr-1 font-semibold text-blue-700">{r.name}<span className="ml-1 font-normal text-gray-400">{r.number ? `#${r.number}` : ''}</span></span>
    </>
  ) : <span className="flex min-w-0 pl-5 pr-1"><ItemLink h={h} name={r.name} className="text-[12px] text-gray-800" /></span>
  return (
    <>
      <ListEngine<Row> rows={rows} persistKey="po" rowKey={r => r.key} leftHeader="Order / line" leftWidth={150} leftSort={r => r.name.toLowerCase()}
        leftCell={leftCell} cols={COLS} pages={PAGES} chips={CHIPS} childrenOf={r => r.kids ?? []}
        onRowClick={r => setSel(r)} rowFill={r => (r.kind === 'line' ? 'bg-sky-50' : undefined)}
        edgeClass={r => (isPo(r) ? (r.overdue || r.noVendor ? 'border-l-red-500' : r.short ? 'border-l-orange-400' : 'border-l-transparent') : 'border-l-sky-200')}
        emptyText={loading ? 'Loading…' : 'No orders match.'} />
      {sel && (
        <InfoSheet title={sel.name} subtitle={isPo(sel) ? `Order ${sel.number || ''} · ${dShort(sel.ordered)}` : undefined} onClose={() => setSel(null)}
          facts={isPo(sel)
            ? [['Value', c2(sel.value)], ['Status', sel.status || '—'], ['Expected', sel.expected ? dShort(sel.expected) : '—'], ['Created by', sel.by || '—'], ['Ordered', String(sel.qo)], ['Received', String(sel.qr)], ['Notes', sel.notes || '—']]
            : [['Ordered', String(sel.qo)], ['Received', String(sel.qr)], ['Value', c2(sel.value)]]}
          extra={isPo(sel) && sel.kids && sel.kids.length > 0 ? <ul className="max-h-48 overflow-y-auto rounded-lg bg-gray-50 p-2 text-[12px]">{sel.kids.map(k => <li key={k.key} className="flex justify-between gap-2 border-b border-gray-100 py-0.5"><span className="min-w-0 truncate">{k.name}</span><span className="shrink-0 tabular-nums">{k.qr}/{k.qo}</span></li>)}</ul> : undefined}
          actions={isPo(sel) ? [{ label: 'Open the full order (edit, receive)', onClick: () => { setSel(null); onClassic(sel.number || sel.name) } }] : undefined} />
      )}
    </>
  )
}
