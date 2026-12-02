'use client'
import { useMemo, useState, type ReactNode } from 'react'
import AccountsManager from '../_components/AccountsManager'
import ExpenseForm from '../../expenses/ExpenseForm'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { c0, c2, dash, how, useJson } from './HubListKit'

// Expenses on the shared list engine, date first like the Sales Log: one row per expense, newest first, the date (with the year) in the first column,
// then what it was for, its account and the amount. Accounts are chips: tap one to see only that account (the pinned total then adds up that account).
// Tapping an expense opens it to change or delete; "+ New" in the toolbar adds one, and an account chip offers a new expense in that account.
type Exp = { id: number; expense_date: string; expense_account: string; description: string | null; vendor_name: string | null; amount: string | number | null; is_property?: boolean; property_type?: string | null; availability?: string | null; location?: string | null; entered_by?: string | null; is_related_expense?: boolean }
type Row = {
  key: string; account: string; date: string; amount: number | null; desc: string; vendor: string; by: string; location: string
  noVendor?: boolean; bundled?: boolean; noLoc?: boolean; delivery?: boolean; property?: boolean; isTotal?: boolean; n?: number; raw?: Exp
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayLabel = (iso: string) => { const d = new Date(iso + 'T00:00:00Z'); return `${d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} ${d.getUTCDate()} ${MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}` }
const lev = (a: string, b: string) => { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n] }
const flagCell = (on: boolean | undefined, tone = 'text-red-600') => (on ? <span className={`font-bold ${tone}`}>⚠</span> : dash)
const COLS: Record<string, EngineCol<Row>> = {
  expense: { label: 'Expense', w: 130, tip: 'What it was for', render: r => (r.isTotal ? null : <span className="block truncate text-gray-900">{r.desc || r.account}</span>), sort: r => (r.isTotal ? null : (r.desc || r.account).toLowerCase()) },
  account: { label: 'Account', w: 100, tip: 'The account it was charged to', render: r => (r.isTotal ? null : <span className="block truncate text-gray-700">{r.account}</span>), sort: r => (r.isTotal ? null : r.account.toLowerCase()) },
  amount: { label: 'Amount', w: 72, tip: 'What was spent', render: r => (r.amount == null ? <span className="text-gray-300">hidden</span> : <span className={r.isTotal ? 'font-semibold text-blue-700' : 'text-gray-800'}>{r.isTotal ? c0(r.amount) : c2(r.amount)}</span>), sort: r => r.amount },
  vendor: { label: 'Vendor', w: 110, tip: 'Who was paid', render: r => (r.isTotal ? null : r.vendor ? <span className="block truncate text-gray-800">{r.vendor}</span> : <span className="font-bold text-red-600">none</span>), sort: r => (r.isTotal ? null : r.vendor.toLowerCase()) },
  by: { label: 'Entered by', w: 70, tip: 'Who entered it', render: r => (r.isTotal ? null : <span className="text-gray-600">{r.by || '—'}</span>) },
  property: { label: 'Property', w: 60, tip: 'Yes when the expense bought a property (equipment the shop keeps)', render: r => (r.isTotal ? null : r.property ? <span className="font-semibold text-emerald-700">Yes</span> : <span className="text-gray-400">No</span>), sort: r => (r.isTotal ? null : r.property ? 1 : 0) },
  type: { label: 'Type', w: 80, tip: 'The kind of equipment, when the expense bought one (a printer, a computer…)', render: r => (r.isTotal ? null : r.raw?.property_type ? <span className="block truncate text-gray-700">{r.raw.property_type}</span> : dash), sort: r => (r.isTotal ? null : (r.raw?.property_type ?? '').toLowerCase()) },
  where: { label: 'Location', w: 80, tip: 'Where a property is kept', render: r => (r.isTotal ? null : r.location ? <span className="block truncate text-gray-700">{r.location}</span> : dash) },
  novendor: { label: 'Vendor', w: 52, tip: 'Flag: no vendor', render: r => (r.isTotal ? null : flagCell(r.noVendor)) },
  bundled: { label: 'Bundled', w: 56, tip: 'Flag: several purchases lumped into one line', render: r => (r.isTotal ? null : flagCell(r.bundled, 'text-orange-600')) },
  noloc: { label: 'Location', w: 58, tip: 'Flag: a property with no location', render: r => (r.isTotal ? null : flagCell(r.noLoc, 'text-orange-600')) },
  delivery: { label: 'Delivery', w: 56, tip: 'Flag: a delivery not marked as related to a bill or a property', render: r => (r.isTotal ? null : flagCell(r.delivery, 'text-orange-600')) },
}
const PAGES: EnginePage[] = [
  { title: 'What was spent?', line: 'Newest first. Tap an expense to change it.', keys: ['expense', 'account', 'amount'], how: [how('Date', 'The first column: when it was spent.'), how('Expense', 'What it was for.'), how('Account', 'The account it was charged to. Tap an account chip above to see only that account.'), how('Amount', 'What was spent.')] },
  { title: 'To whom, and where?', line: 'Who was paid, who entered it, where it is kept.', keys: ['vendor', 'by', 'property', 'type', 'where'], how: [how('Vendor', 'Who was paid. Red "none" means none was recorded.'), how('Entered by', 'Who entered it.'), how('Property', 'Yes when the expense bought a property, equipment the shop keeps. No for an ordinary expense.'), how('Type', 'The kind of equipment, when the expense bought one.'), how('Location', 'Where a property bought with it is kept.')] },
  { title: "What's wrong?", line: 'Tap an expense with a ⚠ to fix it.', keys: ['novendor', 'bundled', 'noloc', 'delivery'], how: [how('Vendor', 'No vendor recorded.'), how('Bundled', 'Several purchases in one line.'), how('Location', 'A property with no location.'), how('Delivery', 'A delivery not marked as related to its bill or property.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const BASE_CHIPS: EngineChip<Row>[] = [
  { key: 'novendor', level: 'exp', kind: 'flag', label: 'No vendor', test: r => !r.isTotal && !!r.noVendor, sort: { key: 'amount', dir: -1 }, fix: fix('Expenses with no vendor', 'Tap an expense and record who was paid.', ['expense', 'amount', 'account', 'vendor']) },
  { key: 'bundled', level: 'exp', kind: 'flag', label: 'Bundled', test: r => !!r.bundled, fix: fix('Bundled purchases', 'Tap an expense and split it into its own lines.', ['expense', 'amount', 'account']) },
  { key: 'noloc', level: 'exp', kind: 'flag', label: 'No location', test: r => !!r.noLoc, fix: fix('Properties with no location', 'Tap and record where it is kept.', ['expense', 'amount', 'where']) },
  { key: 'delivery', level: 'exp', kind: 'flag', label: 'Delivery', test: r => !!r.delivery, fix: fix('Deliveries to resolve', 'Tap and mark it as related to its bill or property.', ['expense', 'amount', 'vendor']) },
  { key: 'month', level: 'exp', kind: 'info', label: 'This month', test: r => !r.isTotal && r.date.slice(0, 7) === new Date().toISOString().slice(0, 7), fix: fix('Spent this month', 'Everything spent this month.', ['expense', 'account', 'amount']) },
  { key: 'big', level: 'exp', kind: 'info', label: 'Big', test: r => !r.isTotal && (r.amount ?? 0) >= 500, sort: { key: 'amount', dir: -1 }, fix: fix('Big expenses', 'Expenses of ₵500 or more, largest first.', ['expense', 'account', 'amount']) },
  { key: 'prop', level: 'exp', kind: 'info', label: 'Property', test: r => !!r.property, fix: fix('Properties bought', 'Expenses that bought a property.', ['expense', 'amount', 'property', 'type', 'where']) },
  { key: 'nonprop', level: 'exp', kind: 'info', label: 'Not property', test: r => !r.isTotal && !r.property, fix: fix('Not properties', 'Ordinary expenses, not equipment the shop keeps.', ['expense', 'account', 'amount', 'property']) },
]

export default function HubExpensesList({ search = '', accountsOpen = false, onAccountsOpen, onAccountsClose }: { search?: string; accountsOpen?: boolean; onAccountsOpen?: () => void; onAccountsClose?: () => void }) {
  const { data, loading, reload } = useJson<Exp[]>('/api/expenses', [])
  const [editing, setEditing] = useState<Exp | null>(null)
  const [creating, setCreating] = useState<{ expense_account: string; description?: string | null; vendor_name?: string | null; amount?: string | number | null; expense_date?: string } | null>(null)   // a new expense, started from an earlier one
  const list = useMemo(() => (Array.isArray(data) ? data : []).slice().sort((x, y) => String(y.expense_date).localeCompare(String(x.expense_date)) || y.id - x.id), [data])   // newest first
  const rows: Row[] = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return list
      .filter(e => !needle || `${e.expense_account} ${e.description ?? ''} ${e.vendor_name ?? ''} ${e.location ?? ''}`.toLowerCase().includes(needle))
      .map((e): Row => {
        const account = e.expense_account || '(no account)'
        return {
          key: 'e' + e.id, account, date: String(e.expense_date).slice(0, 10), amount: e.amount == null ? null : Number(e.amount), desc: e.description ?? '', vendor: e.vendor_name ?? '', by: e.entered_by ?? '', location: e.location ?? '',
          noVendor: !e.vendor_name, bundled: !!e.description && /[,&]|\band\b|\betc\b/i.test(e.description), noLoc: !!e.is_property && e.availability === 'available' && !e.location,
          delivery: (/delivery/i.test(account) || /delivery/i.test(e.description ?? '')) && !e.is_related_expense, property: !!e.is_property, raw: e,
        }
      })
  }, [list, search])
  // One chip per account, the biggest spend first. An account whose name is almost the same as another's is a flag (merge them under Accounts in the menu).
  const chips: EngineChip<Row>[] = useMemo(() => {
    const total = new Map<string, number>()
    for (const e of list) { const a = e.expense_account || '(no account)'; total.set(a, (total.get(a) ?? 0) + Number(e.amount ?? 0)) }
    const names = Array.from(total.keys())
    const similar = new Set<string>()
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) { const a = names[i].toLowerCase(), b = names[j].toLowerCase(); if (a !== b && lev(a, b) <= 2) { similar.add(names[i]); similar.add(names[j]) } }
    const acct: EngineChip<Row>[] = names.sort((a, b) => (total.get(b) ?? 0) - (total.get(a) ?? 0) || a.localeCompare(b)).map(a => ({
      key: 'acct:' + a, level: 'acct', kind: similar.has(a) ? 'flag' as const : 'info' as const, label: a.length > 18 ? a.slice(0, 17) + '…' : a, test: (r: Row) => !r.isTotal && r.account === a,
      sort: { key: '__left', dir: -1 as const },
    }))
    // One chip per kind of equipment bought (Printer, Computer…), from the expenses that are properties.
    const kinds = new Map<string, number>()
    for (const e of list) if (e.property_type) kinds.set(e.property_type, (kinds.get(e.property_type) ?? 0) + 1)
    const types: EngineChip<Row>[] = Array.from(kinds.keys()).sort().map(t => ({ key: 'type:' + t, level: 'type', kind: 'info' as const, label: t, test: (r: Row) => !r.isTotal && r.raw?.property_type === t, fix: fix(`${t}s bought`, `Expenses that bought a ${t.toLowerCase()}.`, ['expense', 'amount', 'type', 'where']) }))
    return [...BASE_CHIPS, ...types, ...acct]
  }, [list])
  const totalOf = (shown: Row[]): Row => {
    const known = shown.filter(t => t.amount != null)
    return { key: '__total', account: '', date: '', desc: '', vendor: '', by: '', location: '', isTotal: true, n: shown.length, amount: known.length ? known.reduce((s, t) => s + (t.amount ?? 0), 0) : null }
  }
  const leftCell = (r: Row): ReactNode => r.isTotal
    ? <span className="min-w-0 truncate pl-2 pr-1 text-[12px] font-bold text-gray-900">Total · {r.n} expense{r.n === 1 ? '' : 's'}</span>
    : <span className="min-w-0 truncate pl-2 pr-1 text-[12px] font-semibold text-blue-700">{dayLabel(r.date)}</span>
  // With an account chip on: a bar to add another expense in that account (the amount, description and vendor start from its latest one).
  const accountBar = (active: string): ReactNode => {
    if (!active.startsWith('acct:')) return null
    const name = active.slice(5)
    const last = list.find(e => (e.expense_account || '(no account)') === name)
    return (
      <div className="flex items-center justify-between gap-2 border-b border-gray-200 bg-sky-50 px-3 py-1.5">
        <span className="min-w-0 truncate text-[12px] font-bold text-sky-900">{name}</span>
        <button type="button" onClick={() => setCreating({ expense_account: name, description: last?.description ?? '', vendor_name: last?.vendor_name ?? '', amount: last?.amount ?? null, expense_date: last ? String(last.expense_date).slice(0, 10) : undefined })}
          className="shrink-0 rounded-lg bg-blue-600 px-3 py-1 text-[12px] font-bold text-white">＋ New {name.length > 14 ? name.slice(0, 13) + '…' : name} expense</button>
        {onAccountsOpen && <button type="button" onClick={onAccountsOpen} className="shrink-0 rounded-lg bg-white px-2 py-1 text-[12px] font-bold text-gray-700 ring-1 ring-gray-300">Merge / rename</button>}
      </div>
    )
  }
  return (
    <>
      <ListEngine<Row> persistKey="expenses" rows={rows} rowKey={r => r.key} leftHeader="Date" leftWidth={104} leftSort={r => (r.isTotal ? '' : r.date)}
        leftCell={leftCell} cols={COLS} pages={PAGES} chips={chips} levelLabels={{ exp: 'EXPENSES', type: 'TYPES', acct: 'ACCOUNTS' }} totalOf={totalOf} belowChips={accountBar}
        onRowClick={r => { if (!r.isTotal && r.raw) setEditing(r.raw) }}
        rowFill={r => (r.isTotal ? 'bg-amber-50 font-bold' : undefined)}
        edgeClass={r => (r.isTotal ? 'border-l-transparent' : r.noVendor ? 'border-l-red-400' : r.bundled || r.noLoc || r.delivery ? 'border-l-orange-400' : 'border-l-transparent')}
        emptyText={loading ? 'Loading…' : 'No expenses match.'} />
      {accountsOpen && <AccountsManager onClose={() => { onAccountsClose?.(); reload() }} onAccountCreated={reload} />}
      {editing && (
        <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={() => setEditing(null)}>
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <ExpenseForm expense={editing} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); reload() }}
              onRepeat={() => { setCreating({ expense_account: editing.expense_account, description: editing.description, vendor_name: editing.vendor_name, amount: editing.amount, expense_date: String(editing.expense_date).slice(0, 10) }); setEditing(null) }} />
          </div>
        </div>
      )}
      {creating && (
        <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={() => setCreating(null)}>
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <ExpenseForm template={creating} onCancel={() => setCreating(null)} onSaved={() => { setCreating(null); reload() }} />
          </div>
        </div>
      )}
    </>
  )
}
