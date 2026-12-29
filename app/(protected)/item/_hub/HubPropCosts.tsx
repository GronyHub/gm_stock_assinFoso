'use client'
import { useMemo, useState, type ReactNode } from 'react'
import ListEngine, { type EngineCol, type EnginePage } from './ListEngine'
import { c2, dash, how, useJson, dropJson } from './HubListKit'
import ExpenseForm from '../../expenses/ExpenseForm'

// Prop. Costs (owner and Joe): each property is a heading, and under it the expense that bought it and its related expenses, as a table.
// A property with nothing recorded yet still shows its heading, with a line saying so. Tap an expense to change it.
type Prop = { id: number; name: string; expense_id: number | null; expense_description?: string | null }
type Exp = { id: number; expense_date: string; expense_account: string; description: string | null; vendor_name: string | null; amount: string | number | null
  is_related_expense?: boolean; related_to_property_id?: number | null; related_expense_reasons?: string | null }
type Row = { key: string; propId: number; prop: string; date: string; what: string; account: string; amount: number | null; vendor: string; link: string; reason: string; isTotal?: boolean; n?: number; raw?: Exp }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayLabel = (iso: string) => { const d = new Date(iso + 'T00:00:00Z'); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}` }
const COLS: Record<string, EngineCol<Row>> = {
  what: { align: 'left', label: 'What', w: 150, tip: 'What the expense was for. The first line of each heading is the property.', render: r => (r.isTotal ? null : <span className={`block truncate ${r.raw ? 'text-gray-900' : 'italic text-gray-500'}`}>{r.what}</span>), sort: r => (r.isTotal ? null : r.what.toLowerCase()) },
  account: { align: 'left', label: 'Account', w: 100, tip: 'The account it was charged to', render: r => (r.isTotal || !r.raw ? null : <span className="block truncate text-gray-700">{r.account}</span>), sort: r => (r.isTotal ? null : r.account.toLowerCase()) },
  amount: { label: 'Amount', w: 72, tip: 'What was spent', render: r => (r.isTotal || r.amount == null ? null : <span className="text-gray-800">{c2(r.amount)}</span>), sort: r => r.amount },
  vendor: { align: 'left', label: 'Vendor', w: 120, tip: 'Who was paid', render: r => (r.isTotal || !r.raw ? null : r.vendor ? <span className="block truncate text-gray-800">{r.vendor}</span> : <span className="font-bold text-red-600">none</span>) },
  link: { label: 'Link', w: 66, tip: 'Bought: the expense that bought the property. Related: a delivery or cost that belongs to it.', render: r => (r.isTotal || !r.raw ? null : r.link === 'Bought' ? <span className="rounded bg-emerald-100 px-1 font-semibold text-emerald-800">Bought</span> : <span className="rounded bg-sky-100 px-1 font-semibold text-sky-800">Related</span>) },
  reason: { align: 'left', label: 'Why related', w: 140, tip: 'The reason it was marked related', render: r => (r.isTotal || !r.raw ? null : r.reason ? <span className="block truncate text-gray-700">{r.reason}</span> : dash) },
}
const PAGES: EnginePage[] = [
  { title: 'What was spent on each property?', line: 'Each property is a heading. Under it: the expense that bought it, and its related expenses.', keys: ['what', 'account', 'amount', 'vendor', 'link', 'reason'], how: [how('What', 'What the expense was for.'), how('Account', 'The account it was charged to.'), how('Amount', 'What was spent.'), how('Vendor', 'Who was paid. Red "none" means none was recorded.'), how('Link', 'Bought: the expense that bought the property. Related: a cost that belongs to it.'), how('Why related', 'The reason it was marked related.')] },
]

export default function HubPropCosts() {
  const { data: propsRaw, loading: lp, reload: reloadP } = useJson<Prop[]>('/api/properties', [])
  const { data: expRaw, loading: le, reload: reloadE } = useJson<Exp[]>('/api/expenses', [])
  const [editing, setEditing] = useState<Exp | null>(null)
  const reload = () => { dropJson('/api/expenses'); dropJson('/api/properties'); reloadP(); reloadE() }

  const rows: Row[] = useMemo(() => {
    const props = (Array.isArray(propsRaw) ? propsRaw : []).slice().sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
    const exps = Array.isArray(expRaw) ? expRaw : []
    const byId = new Map(exps.map(e => [e.id, e]))
    const out: Row[] = []
    for (const p of props) {
      const name = (p.expense_description?.trim() || p.name)
      const got = new Map<number, { e: Exp; link: string }>()
      if (p.expense_id != null && byId.has(p.expense_id)) got.set(p.expense_id, { e: byId.get(p.expense_id)!, link: 'Bought' })
      for (const e of exps) if (e.is_related_expense && e.related_to_property_id === p.id && !got.has(e.id)) got.set(e.id, { e, link: 'Related' })
      const list = Array.from(got.values()).sort((x, y) => String(y.e.expense_date).localeCompare(String(x.e.expense_date)))
      if (list.length === 0) { out.push({ key: 'none' + p.id, propId: p.id, prop: name, date: '', what: 'No expenses recorded yet', account: '', amount: null, vendor: '', link: '', reason: '' }); continue }
      for (const { e, link } of list) out.push({ key: `e${p.id}-${e.id}`, propId: p.id, prop: name, date: String(e.expense_date).slice(0, 10), what: e.description?.trim() || e.expense_account, account: e.expense_account || '(no account)', amount: e.amount == null ? null : Number(e.amount), vendor: e.vendor_name ?? '', link, reason: e.related_expense_reasons ?? '', raw: e })
    }
    return out
  }, [propsRaw, expRaw])

  const totalOf = (shown: Row[]): Row => {
    const known = shown.filter(t => !t.isTotal && t.amount != null)
    return { key: '__total', propId: 0, prop: '', date: '', what: '', account: '', vendor: '', link: '', reason: '', isTotal: true, n: new Set(shown.filter(t => !t.isTotal && t.raw).map(t => t.raw!.id)).size, amount: known.length ? known.reduce((s, t) => s + (t.amount ?? 0), 0) : null }
  }
  const leftCell = (r: Row): ReactNode => r.isTotal && r.key.startsWith('g:')
    ? <span className="relative z-10 block truncate pl-1 pr-2 text-[12px] font-bold text-red-600">{r.prop} · {r.n ?? 0}</span>
    : r.isTotal
    ? <span className="min-w-0 truncate pl-2 pr-1 text-[12px] font-bold text-gray-900">Total · {r.n} expense{r.n === 1 ? '' : 's'}</span>
    : r.date ? <span className="min-w-0 truncate pl-2 pr-1 text-[12px] font-semibold text-blue-700">{dayLabel(r.date)}</span> : null

  return (
    <>
      <div className="list-compact">
        <ListEngine<Row> lawsArea="properties" persistKey="propcosts" rows={rows} rowKey={r => r.key} leftHeader="Date" leftWidth={68} frozen={['what']} leftSort={r => (r.isTotal ? '' : r.date)}
          leftCell={leftCell} cols={COLS} pages={PAGES} chips={[]} levelLabels={{}} totalOf={totalOf}
          groupKey={r => (r.isTotal ? '' : String(r.propId))} groupRow={(f, n) => ({ ...f, key: 'g:' + f.propId, isTotal: true, n, amount: null, raw: undefined })}
          onRowClick={r => { if (!r.isTotal && r.raw) setEditing(r.raw) }}
          rowFill={r => (r.isTotal && !r.key.startsWith('g:') ? 'bg-amber-50 font-bold' : undefined)}
          emptyText={lp || le ? 'Loading…' : 'No properties yet.'} />
      </div>
      {editing && (
        <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={() => setEditing(null)}>
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <ExpenseForm expense={editing as never} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }} />
          </div>
        </div>
      )}
    </>
  )
}
