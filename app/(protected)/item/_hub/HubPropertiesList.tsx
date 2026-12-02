'use client'
import { useMemo, useState, type ReactNode } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { c0, c2, dash, dropJson, how, useJson } from './HubListKit'

// Properties: the equipment the shop owns, on the shared list engine. Date bought first, then the property's name. Everyone can see it and keep its state up to date
// (status, available, working, where, why); what it cost is shown. The money side (the expense that bought it) lives in Expenses, so nothing is repeated here.
// Stock used up in the shop (envelopes, staple pins...) is kept out of the list: the "Stock use" pill in the title bar shows it.
type Prop = {
  id: number; acquired_date: string | null; name: string; acquired_via: 'external_expense' | 'gmc_stock'; expense_id: number | null; amount: string | null
  property_status: string | null; property_type: string | null; availability: string | null; working: string | null; location: string | null
  not_working_reason: string | null; not_available_reason: string | null; stock_use?: boolean; expense_account?: string | null; expense_description?: string | null
}
type Row = { key: string; date: string; name: string; type: string; cost: number | null; via: Prop['acquired_via']; status: string; avail: string; working: string; location: string; reason: string; stockUse: boolean; isTotal?: boolean; n?: number; raw?: Prop }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayLabel = (iso: string) => { if (!iso) return '—'; const d = new Date(iso.slice(0, 10) + 'T00:00:00Z'); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}` }
const owned = (iso: string) => { if (!iso) return ''; const days = Math.floor((Date.now() - new Date(iso.slice(0, 10) + 'T00:00:00Z').getTime()) / 86400000); return days < 60 ? `${days}d` : days < 730 ? `${Math.round(days / 30.4)}mo` : `${(days / 365).toFixed(1)}y` }
const STATUS: Record<string, string> = { at_shop: 'At shop', not_at_shop: 'Not at shop', spoilt: 'Spoilt' }
const PROPERTY_TYPES = ['Printer', 'Computer', 'Banners', 'Seating', 'Tables', 'Lamination']
const LOCATIONS = Array.from({ length: 10 }, (_, i) => `Grony ${i + 1}`)
const NOT_WORKING_REASONS = ['Faulty - Needs Repair', 'Condemned - Beyond Repairs']
const NOT_AVAILABLE_REASONS = ['Spoilt and thrown away', 'Stolen', "At Grony's House"]
const flagCell = (on: boolean, tone = 'text-red-600') => (on ? <span className={`font-bold ${tone}`}>⚠</span> : dash)
const COLS: Record<string, EngineCol<Row>> = {
  name: { label: 'Property', w: 130, tip: 'What it is', render: r => (r.isTotal ? null : <span className="block truncate text-gray-900">{r.name}</span>), sort: r => (r.isTotal ? null : r.name.toLowerCase()) },
  type: { label: 'Type', w: 80, tip: 'The kind of equipment', render: r => (r.isTotal ? null : r.type ? <span className="block truncate text-gray-700">{r.type}</span> : <span className="font-bold text-red-600">none</span>), sort: r => (r.isTotal ? null : r.type.toLowerCase()) },
  cost: { label: 'Cost', w: 70, tip: 'What it cost', render: r => (r.cost == null ? dash : <span className={r.isTotal ? 'font-semibold text-blue-700' : 'text-gray-800'}>{r.isTotal ? c0(r.cost) : c2(r.cost)}</span>), sort: r => r.cost },
  status: { label: 'Status', w: 78, tip: 'At the shop, not at the shop, or spoilt', render: r => (r.isTotal ? null : <span className={r.status === 'at_shop' ? 'text-gray-700' : 'font-semibold text-red-600'}>{STATUS[r.status] ?? r.status}</span>), sort: r => (r.isTotal ? null : r.status) },
  avail: { label: 'Available', w: 72, tip: 'Whether it is available', render: r => (r.isTotal ? null : r.avail ? (r.avail === 'available' ? <span className="font-semibold text-emerald-700">Yes</span> : <span className="font-semibold text-red-600">Away</span>) : dash), sort: r => (r.isTotal ? null : r.avail) },
  working: { label: 'Working', w: 66, tip: 'Whether it works', render: r => (r.isTotal ? null : r.working ? (r.working === 'working' ? <span className="font-semibold text-emerald-700">Yes</span> : <span className="font-semibold text-red-600">No</span>) : dash), sort: r => (r.isTotal ? null : r.working) },
  location: { label: 'Location', w: 86, tip: 'Where it is kept', render: r => (r.isTotal ? null : r.location ? <span className="block truncate text-gray-700">{r.location}</span> : dash), sort: r => (r.isTotal ? null : r.location.toLowerCase()) },
  reason: { label: 'Reason', w: 120, tip: 'Why it is away or not working', render: r => (r.isTotal ? null : r.reason ? <span className="block truncate text-gray-700">{r.reason}</span> : dash) },
  origin: { label: 'Origin', w: 90, tip: 'Bought with an expense, or taken from GMC stock', render: r => (r.isTotal ? null : r.via === 'gmc_stock' ? <span className="text-purple-700">GMC stock</span> : <span className="text-gray-700">Bought</span>), sort: r => (r.isTotal ? null : r.via) },
  owned: { label: 'Owned', w: 60, tip: 'How long we have had it', render: r => (r.isTotal ? null : <span className="text-gray-600">{owned(r.date)}</span>), sort: r => (r.isTotal ? null : r.date) },
  notype: { label: 'Type', w: 52, tip: 'Flag: no type', render: r => (r.isTotal ? null : flagCell(!r.type)) },
  noloc: { label: 'Location', w: 58, tip: 'Flag: available, but no location', render: r => (r.isTotal ? null : flagCell(r.avail === 'available' && !r.location, 'text-orange-600')) },
  noreason: { label: 'Reason', w: 56, tip: 'Flag: away or not working, with no reason', render: r => (r.isTotal ? null : flagCell(noReason(r), 'text-orange-600')) },
  noavail: { label: 'State', w: 52, tip: 'Flag: availability never recorded', render: r => (r.isTotal ? null : flagCell(!r.avail, 'text-orange-600')) },
}
const noReason = (r: Row) => (r.avail === 'not_available' || r.working === 'not_working') && !r.reason
const PAGES: EnginePage[] = [
  { title: 'What do we own?', line: 'Newest first. Tap a property to update it.', keys: ['name', 'type', 'cost'], how: [how('Date bought', 'The first column: when we got it.'), how('Property', 'What it is.'), how('Type', 'The kind of equipment. Red "none" means it was never set.'), how('Cost', 'What it cost.')] },
  { title: 'Where is it, does it work?', line: 'Its state. Tap a property to change it.', keys: ['status', 'avail', 'working', 'location', 'reason'], how: [how('Status', 'At the shop, not at the shop, or spoilt.'), how('Available, Working', 'Whether it is available and whether it works.'), how('Location', 'Where it is kept.'), how('Reason', 'Why it is away or not working.')] },
  { title: 'Where did it come from?', line: 'How we got it and how long ago.', keys: ['origin', 'owned'], how: [how('Origin', 'Bought: paid for with an expense (see it in Expenses). GMC stock: taken from the shop stock.'), how('Owned', 'How long we have had it.')] },
  { title: "What's wrong?", line: 'Tap a property with a ⚠ to fix it.', keys: ['notype', 'noavail', 'noloc', 'noreason'], how: [how('Type', 'No type was set.'), how('State', 'Whether it is available was never recorded.'), how('Location', 'Available, but no place is recorded.'), how('Reason', 'Away or not working, with no reason.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const BASE_CHIPS: EngineChip<Row>[] = [
  { key: 'notype', level: 'flag', kind: 'flag', label: 'No type', test: r => !r.isTotal && !r.type, fix: fix('Properties with no type', 'Tap and choose what kind of equipment it is.', ['name', 'type', 'cost']) },
  { key: 'noavail', level: 'flag', kind: 'flag', label: 'No state', test: r => !r.isTotal && !r.avail, fix: fix('Availability never recorded', 'Tap and say whether it is available.', ['name', 'avail', 'working', 'location']) },
  { key: 'noloc', level: 'flag', kind: 'flag', label: 'No location', test: r => !r.isTotal && r.avail === 'available' && !r.location, fix: fix('Available, with no location', 'Tap and record where it is kept.', ['name', 'avail', 'location']) },
  { key: 'noreason', level: 'flag', kind: 'flag', label: 'No reason', test: r => !r.isTotal && noReason(r), fix: fix('Away or not working, with no reason', 'Tap and record why.', ['name', 'avail', 'working', 'reason']) },
  { key: 'available', level: 'state', kind: 'info', label: 'Available', test: r => !r.isTotal && r.avail === 'available', fix: fix('Available', 'At the shop and ready.', ['name', 'type', 'working', 'location']) },
  { key: 'away', level: 'state', kind: 'flag', label: 'Away', test: r => !r.isTotal && r.avail === 'not_available', fix: fix('Away', 'Not available.', ['name', 'type', 'status', 'reason']) },
  { key: 'notworking', level: 'state', kind: 'flag', label: 'Not working', test: r => !r.isTotal && r.working === 'not_working', fix: fix('Not working', 'Equipment that does not work.', ['name', 'type', 'location', 'reason']) },
  { key: 'notshop', level: 'state', kind: 'flag', label: 'Not at shop', test: r => !r.isTotal && r.status !== 'at_shop', fix: fix('Not at the shop', 'Away from the shop or spoilt.', ['name', 'type', 'status', 'reason']) },
  { key: 'bought', level: 'origin', kind: 'info', label: 'Bought', test: r => !r.isTotal && r.via === 'external_expense', fix: fix('Bought with an expense', 'Paid for with an expense.', ['name', 'type', 'cost', 'owned']) },
  { key: 'gmc', level: 'origin', kind: 'info', label: 'GMC stock', test: r => !r.isTotal && r.via === 'gmc_stock', fix: fix('Taken from GMC stock', 'Shop stock kept as equipment.', ['name', 'type', 'cost', 'owned']) },
]

export default function HubPropertiesList() {
  const { data, loading, reload } = useJson<Prop[]>('/api/properties', [])
  const [showStock, setShowStock] = useState(false)
  const [sel, setSel] = useState<Prop | null>(null)
  const all = useMemo(() => (Array.isArray(data) ? data : []), [data])
  const stockCount = all.filter(p => p.stock_use).length
  const rows: Row[] = useMemo(() => all.filter(p => showStock || !p.stock_use).map((p): Row => ({
    key: 'p' + p.id, date: p.acquired_date ? String(p.acquired_date).slice(0, 10) : '', name: p.name, type: p.property_type ?? '', cost: p.amount == null ? null : Number(p.amount), via: p.acquired_via,
    status: p.property_status ?? 'at_shop', avail: p.availability ?? '', working: p.working ?? '', location: p.location ?? '', reason: p.not_working_reason ?? p.not_available_reason ?? '', stockUse: !!p.stock_use, raw: p,
  })), [all, showStock])
  const chips = useMemo(() => {
    const kinds = new Map<string, number>()
    for (const p of all) if (p.property_type && (showStock || !p.stock_use)) kinds.set(p.property_type, (kinds.get(p.property_type) ?? 0) + 1)
    const types: EngineChip<Row>[] = Array.from(kinds.keys()).sort().map(t => ({ key: 'type:' + t, level: 'type', kind: 'info' as const, label: t, test: (r: Row) => !r.isTotal && r.type === t, fix: fix(`${t}s`, `Every ${t.toLowerCase()} we own.`, ['name', 'cost', 'status', 'avail', 'working', 'location']) }))
    return [...BASE_CHIPS, ...types]
  }, [all, showStock])
  const totalOf = (shown: Row[]): Row => {
    const known = shown.filter(r => r.cost != null)
    return { key: '__total', date: '', name: '', type: '', status: '', avail: '', working: '', location: '', reason: '', via: 'external_expense', stockUse: false, isTotal: true, n: shown.length, cost: known.length ? known.reduce((s, r) => s + (r.cost ?? 0), 0) : null }
  }
  const leftCell = (r: Row): ReactNode => r.isTotal
    ? <span className="min-w-0 truncate pl-2 pr-1 text-[12px] font-bold text-gray-900">Total · {r.n} propert{r.n === 1 ? 'y' : 'ies'}</span>
    : <span className={`min-w-0 truncate pl-2 pr-1 text-[12px] font-semibold ${r.stockUse ? 'text-gray-400' : 'text-blue-700'}`}>{dayLabel(r.date)}</span>
  const pill = (
    <button type="button" onClick={() => setShowStock(v => !v)} aria-pressed={showStock} className={`chip-sm shrink-0 rounded-full border border-white/60 px-2 text-[11px] font-bold ${showStock ? 'bg-white text-slate-800' : 'text-white'}`}>Stock use {stockCount}</button>
  )
  return (
    <>
      <ListEngine<Row> persistKey="properties" rows={rows} rowKey={r => r.key} leftHeader="Date bought" leftWidth={104} leftSort={r => (r.isTotal ? '' : r.date)}
        leftCell={leftCell} cols={COLS} pages={PAGES} chips={chips} levelLabels={{ flag: 'FLAGS', state: 'STATE', origin: 'ORIGIN', type: 'TYPE' }} totalOf={totalOf} titleExtra={pill}
        onRowClick={r => { if (!r.isTotal && r.raw) setSel(r.raw) }}
        rowFill={r => (r.isTotal ? 'bg-amber-50 font-bold' : r.stockUse ? 'bg-gray-50' : undefined)}
        edgeClass={r => (r.isTotal ? 'border-l-transparent' : !r.type || noReason(r) ? 'border-l-orange-400' : r.status !== 'at_shop' || r.avail === 'not_available' || r.working === 'not_working' ? 'border-l-red-400' : 'border-l-transparent')}
        emptyText={loading ? 'Loading…' : 'No properties match.'} />
      {sel && <PropertySheet p={sel} onClose={() => setSel(null)} onSaved={() => { dropJson('/api/properties'); dropJson('/api/expenses'); setSel(null); reload() }} />}
    </>
  )
}

const box = 'w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-base text-gray-900 outline-none focus:ring-2 focus:ring-blue-400'
const lab = 'mb-1 block text-sm font-semibold text-gray-700'
function PropertySheet({ p, onClose, onSaved }: { p: Prop; onClose: () => void; onSaved: () => void }) {
  const [type, setType] = useState(p.property_type ?? '')
  const [status, setStatus] = useState(p.property_status ?? 'at_shop')
  const [avail, setAvail] = useState(p.availability ?? '')
  const [working, setWorking] = useState(p.working ?? '')
  const [loc, setLoc] = useState(p.location ?? '')
  const [whyNW, setWhyNW] = useState(p.not_working_reason ?? '')
  const [whyAway, setWhyAway] = useState(p.not_available_reason ?? '')
  const [stock, setStock] = useState(!!p.stock_use)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function save() {
    setBusy(true); setErr('')
    const body: Record<string, unknown> = { property_type: type || null, property_status: status, stock_use: stock }
    if (avail) {
      body.availability = avail
      body.working = avail === 'available' ? working || null : null
      body.location = avail === 'available' ? loc.trim() || null : null
      body.notWorkingReason = avail === 'available' && working === 'not_working' ? whyNW.trim() || null : null
      body.notAvailableReason = avail === 'not_available' ? whyAway.trim() || null : null
    }
    const r = await fetch(`/api/properties/${p.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setErr(d.error || 'Could not save.'); return }
    onSaved()
  }
  return (
    <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={onClose}>
      <div className="max-h-[92vh] w-full space-y-4 overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[17px] font-bold text-gray-900">{p.name}</p>
            <p className="text-[13px] text-gray-600">{p.acquired_via === 'gmc_stock' ? 'Taken from GMC stock' : 'Bought'}{p.acquired_date ? ` on ${dayLabel(String(p.acquired_date))}` : ''}{p.amount != null ? ` · ${c2(Number(p.amount))}` : ''}</p>
            {p.expense_id != null && <p className="text-[12px] text-gray-500">Paid by an expense{p.expense_account ? ` (${p.expense_account}${p.expense_description ? `: ${p.expense_description}` : ''})` : ''}. Change the money side in Expenses.</p>}
          </div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-semibold text-gray-700">Close</button>
        </div>
        <div>
          <label className={lab}>Type</label>
          <select value={type} onChange={e => setType(e.target.value)} className={box}>
            <option value="">What kind?</option>
            {(type && !PROPERTY_TYPES.includes(type) ? [type, ...PROPERTY_TYPES] : PROPERTY_TYPES).map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div>
          <label className={lab}>Status</label>
          <select value={status} onChange={e => setStatus(e.target.value)} className={box}>
            <option value="at_shop">At the shop</option><option value="not_at_shop">Not at the shop</option><option value="spoilt">Spoilt</option>
          </select>
        </div>
        <div>
          <label className={lab}>Available?</label>
          <select value={avail} onChange={e => setAvail(e.target.value)} className={box}>
            <option value="">Not recorded</option><option value="available">Available</option><option value="not_available">Not available</option>
          </select>
        </div>
        {avail === 'available' && (<>
          <div>
            <label className={lab}>Working?</label>
            <select value={working} onChange={e => setWorking(e.target.value)} className={box}>
              <option value="">Not recorded</option><option value="working">Working</option><option value="not_working">Not working</option>
            </select>
          </div>
          {working === 'not_working' && (
            <div>
              <label className={lab}>Why is it not working?</label>
              <input list="pp-nw" value={whyNW} onChange={e => setWhyNW(e.target.value)} className={box} />
              <datalist id="pp-nw">{NOT_WORKING_REASONS.map(x => <option key={x} value={x} />)}</datalist>
            </div>
          )}
          <div>
            <label className={lab}>Where is it kept?</label>
            <input list="pp-loc" value={loc} onChange={e => setLoc(e.target.value)} className={box} />
            <datalist id="pp-loc">{LOCATIONS.map(x => <option key={x} value={x} />)}</datalist>
          </div>
        </>)}
        {avail === 'not_available' && (
          <div>
            <label className={lab}>Why is it not available?</label>
            <input list="pp-away" value={whyAway} onChange={e => setWhyAway(e.target.value)} className={box} />
            <datalist id="pp-away">{NOT_AVAILABLE_REASONS.map(x => <option key={x} value={x} />)}</datalist>
          </div>
        )}
        <label className="flex items-center gap-3 rounded-xl bg-gray-50 p-3 text-base font-semibold text-gray-800">
          <input type="checkbox" checked={stock} onChange={e => setStock(e.target.checked)} className="h-5 w-5" />
          This is stock used in the shop, not equipment (keep it out of the list)
        </label>
        {err && <p className="text-center text-sm font-medium text-red-600">{err}</p>}
        <button type="button" disabled={busy} onClick={() => void save()} className="w-full rounded-xl bg-purple-600 py-4 text-base font-semibold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  )
}
