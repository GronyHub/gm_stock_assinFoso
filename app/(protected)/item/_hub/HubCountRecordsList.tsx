'use client'
import { useMemo, useState } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { c2, dShort, dash, how, useJson, ItemLink } from './HubListKit'
import { LossDialog, type LossPrompt } from '../_components/CountDialogs'
import type { HubCtx } from './useHubState'

// The count records as a list: a row per count (item, date, counted, expected, gain or loss and its value, who). Tap a row for the note, Edit and Delete.
type Rec = { id: number; item_id: number | null; item_name: string; count_date: string; quantity_counted: string; notes: string | null; counted_by: string | null; source: string | null; cf_group: string | null; expected?: number | null; loss_qty?: number | null; loss_amt?: number | null; kind?: 'loss' | 'gain' | null }
type Row = { id: number; itemId: number | null; item: string; date: string; qty: number; expected: number | null; diff: number | null; amt: number | null; kind: 'loss' | 'gain' | null; by: string; src: string; group: string; notes: string }
const nm = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '')
// Where each calculated column comes from (201, 2 Jan 2027): the owner holds the header to read it.
const ORIGIN_EXPECTED = { made: 'The last count, plus bills since it, minus sales since it (Bills and Sales Log).', links: [] as { label: string; go: () => void }[] }
const ORIGIN_DIFF = { made: 'Counted minus expected.', links: [] as { label: string; go: () => void }[] }
const ORIGIN_AMT = { made: 'The gain or loss times the selling price.', links: [] as { label: string; go: () => void }[] }
const COLS: Record<string, EngineCol<Row>> = {
  date: { label: 'Date', w: 56, tip: 'The day of the count', render: r => <span className="text-gray-800">{dShort(r.date)}</span>, sort: r => r.date },
  qty: { label: 'Counted', w: 58, tip: 'The quantity counted', render: r => <span className="font-semibold text-gray-900">{r.qty}</span>, sort: r => r.qty },
  expected: { label: 'Expected', w: 62, origin: ORIGIN_EXPECTED, tip: 'What the books expected', render: r => (r.expected != null ? <span className="text-gray-700">{r.expected}</span> : dash), sort: r => r.expected },
  diff: { label: 'Gain/loss', w: 66, origin: ORIGIN_DIFF, tip: 'Counted less expected: red is a loss, green a gain', render: r => (r.diff == null || r.kind == null ? dash : <span className={`font-bold ${r.kind === 'loss' ? 'text-red-600' : 'text-green-700'}`}>{r.kind === 'loss' ? '-' : '+'}{Math.abs(r.diff)}</span>), sort: r => (r.kind === 'loss' ? -Math.abs(r.diff ?? 0) : r.kind === 'gain' ? Math.abs(r.diff ?? 0) : 0) },
  amt: { label: '₵', w: 58, origin: ORIGIN_AMT, tip: 'The value of the gain or loss at the selling price', render: r => (r.amt == null || r.kind == null ? dash : <span className={`font-semibold ${r.kind === 'loss' ? 'text-red-600' : 'text-green-700'}`}>{r.kind === 'loss' ? '-' : '+'}{Math.round(r.amt)}</span>), sort: r => (r.kind === 'loss' ? -(r.amt ?? 0) : r.amt ?? 0) },
  by: { align: 'left', label: 'By', w: 62, tip: 'Who counted', render: r => <span className="text-gray-700">{nm(r.by) || '—'}</span> },
  src: { align: 'left', label: 'How', w: 82, tip: 'Where the count came from: the app grid, a manual count, a pack reset', render: r => <span className="block truncate text-gray-600">{r.src || '—'}</span> },
  group: { align: 'left', label: 'Group', w: 90, tip: 'The item group', render: r => <span className="block truncate text-gray-600">{r.group || '—'}</span> },
  note: { align: 'left', label: 'Note', w: 170, tip: 'The note on the count', render: r => <span className="block truncate text-gray-600">{r.notes || '—'}</span> },
}
const PAGES: EnginePage[] = [
  { title: 'What was counted?', line: 'Newest first. Tap a row to read the note, edit or delete.', keys: ['date', 'qty', 'expected', 'diff', 'amt'], how: [how('Counted, Expected', 'What was on the shelf, and what the books expected.'), how('Gain/loss', 'Counted less expected. Red is stock missing, green is more than expected.'), how('₵', 'The value at the selling price.')] },
  { title: 'Who and how?', line: 'Who counted, how it was entered, and the note.', keys: ['by', 'src', 'group', 'note'], how: [how('How', 'grid is a count from the item list, manual a Manual Count, gmc_pack_reset a new pack opened.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const CHIPS: EngineChip<Row>[] = [
  { key: 'loss', kind: 'flag', label: 'Loss', test: r => r.kind === 'loss', sort: { key: 'amt', dir: 1 }, fix: fix('Counts with a loss', 'Biggest loss first.', ['qty', 'expected', 'diff', 'amt']) },
  { key: 'gain', kind: 'info', label: 'Gain', test: r => r.kind === 'gain', sort: { key: 'amt', dir: -1 }, fix: fix('Counts with a gain', 'Biggest gain first. A gain needs a cause.', ['qty', 'expected', 'diff', 'amt']) },
  { key: 'reset', kind: 'info', label: 'Pack reset', test: r => /reset/i.test(r.src), fix: fix('Pack resets', 'Counts made when a new pack was opened.', ['qty', 'expected', 'diff', 'note']) },
  { key: 'note', kind: 'info', label: 'With note', test: r => !!r.notes, fix: fix('Counts with a note', 'The note is on the second page.', ['qty', 'by', 'note']) },
]

export default function HubCountRecordsList({ h, onBack }: { h: HubCtx; onBack?: () => void }) {
  const { data, loading, reload } = useJson<Rec[]>('/api/stock/counts', [])
  const [sel, setSel] = useState<Row | null>(null)
  const [qty, setQty] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [lossPrompt, setLossPrompt] = useState<LossPrompt | null>(null)
  const rows: Row[] = useMemo(() => (Array.isArray(data) ? data : []).map(r => {
    const diff = r.loss_qty != null ? Math.abs(Number(r.loss_qty)) : null
    return { id: r.id, itemId: r.item_id, item: r.item_name, date: String(r.count_date).slice(0, 10), qty: Number(r.quantity_counted), expected: r.expected ?? null, diff, amt: r.loss_amt ?? null, kind: r.kind ?? null, by: r.counted_by ?? '', src: r.source ?? '', group: r.cf_group ?? '', notes: r.notes ?? '' }
  }), [data])
  const open = (r: Row) => { setSel(r); setQty(String(r.qty)); setNotes(r.notes) }
  async function save(extra?: unknown) {
    if (!sel) return
    setBusy(true)
    const res = await fetch(`/api/stock/counts/${sel.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quantity_counted: Number(qty), notes, ...((extra as object) ?? {}) }) })
    setBusy(false)
    if (res.ok) { setSel(null); reload(); return }
    const d = await res.json().catch(() => null)
    if (res.status === 409 && d?.requires_loss_reason) { setLossPrompt({ d, retry: ex => { void save(ex) } }); return }
    alert(d?.error ?? 'Could not save the count.')
  }
  async function del() {
    if (!sel || !confirm(`Delete the count of ${sel.qty} for "${sel.item}" on ${dShort(sel.date)}? This changes the loss and gain figures from that day onward.`)) return
    setBusy(true)
    const res = await fetch(`/api/stock/counts/${sel.id}`, { method: 'DELETE' })
    setBusy(false)
    if (res.ok) { setSel(null); reload() } else alert((await res.json().catch(() => null))?.error ?? 'Could not delete the count.')
  }
  const input = 'w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-[14px] text-gray-900 focus:outline-none focus:ring-1 focus:ring-blue-400'
  return (
    <>
      <ListEngine<Row> onFrozenSwipe={d => { if (d > 0) onBack?.() }} persistKey="countrecords" rows={rows} rowKey={r => String(r.id)} leftHeader="Item" leftWidth={140} leftSort={r => r.item.toLowerCase()} chipsOneLine searchText={r => `${r.item} ${r.by} ${r.notes} ${r.group} ${r.src}`}
        leftCell={r => <span className="flex min-w-0 pl-2 pr-1"><ItemLink h={h} name={r.item} id={r.itemId} className="text-[12px] font-semibold text-blue-700" /></span>}
        cols={COLS} pages={PAGES} chips={CHIPS} onRowClick={open} edgeClass={r => (r.kind === 'loss' ? 'border-l-red-400' : r.kind === 'gain' ? 'border-l-green-500' : 'border-l-transparent')}
        emptyText={loading ? 'Loading…' : 'No count records.'} />
      {sel && (
        <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={() => setSel(null)}>
          <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="mb-2 flex items-start justify-between gap-2">
              <div className="min-w-0"><p className="truncate text-[16px] font-bold text-gray-900">{sel.item}</p><p className="text-[13px] text-gray-600">{dShort(sel.date)}{sel.group ? ` · ${sel.group}` : ''}{sel.by ? ` · counted by ${nm(sel.by)}` : ''}</p></div>
              <button type="button" onClick={() => setSel(null)} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
            </div>
            <dl className="mb-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[13px]">
              {([['Counted', String(sel.qty)], ['Expected', sel.expected != null ? String(sel.expected) : '—'], ['Gain / loss', sel.kind ? `${sel.kind === 'loss' ? '-' : '+'}${Math.abs(sel.diff ?? 0)} (${sel.amt != null ? c2(sel.amt) : '—'})` : 'none'], ['How', sel.src || '—']] as const).map(([k, v]) => <div key={k} className="flex flex-col"><dt className="text-[11px] text-gray-400">{k}</dt><dd className="text-gray-800">{v}</dd></div>)}
            </dl>
            <label className="block text-[11px] font-bold uppercase text-gray-500">Counted quantity<input inputMode="decimal" value={qty} onChange={e => setQty(e.target.value)} className={`${input} mt-0.5`} /></label>
            <label className="mt-2 block text-[11px] font-bold uppercase text-gray-500">Note<textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3} className={`${input} mt-0.5`} /></label>
            <button type="button" disabled={busy || !(Number(qty) >= 0) || qty === ''} onClick={() => void save()} className="mt-3 w-full rounded-xl bg-blue-600 py-2.5 text-[14px] font-bold text-white disabled:opacity-50">Save changes</button>
            <button type="button" disabled={busy} onClick={() => void del()} className="mt-2 w-full rounded-xl bg-red-50 py-2.5 text-[14px] font-semibold text-red-700 disabled:opacity-50">Delete this count</button>
          </div>
        </div>
      )}
      {lossPrompt && <LossDialog prompt={lossPrompt} onClose={() => setLossPrompt(null)} />}
    </>
  )
}
