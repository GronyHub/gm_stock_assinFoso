'use client'
import PageAnalytics from '@/components/PageAnalytics'
import { useMemo, useState, type ReactNode } from 'react'
import AccountsManager from '../_components/AccountsManager'
import { AccountsSheet } from './PropertyFilterSheets'
import { dropJson } from './HubListKit'
import ExpenseForm from '../../expenses/ExpenseForm'
import { PartyLink } from './HubPartyLink'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { c0, c2, dash, how, useJson, InlineField, patchRecord } from './HubListKit'

// Expenses on the shared list engine, date first like the Sales Log: one row per expense, newest first, the date (with the year) in the first column,
// then what it was for, its account and the amount. Accounts are chips: tap one to see only that account (the pinned total then adds up that account).
// Tapping an expense opens it to change or delete; "+ New" in the toolbar adds one, and an account chip offers a new expense in that account.
type Exp = { id: number; expense_date: string; expense_account: string; description: string | null; vendor_name: string | null; amount: string | number | null; is_property?: boolean; property_type?: string | null; availability?: string | null; location?: string | null; entered_by?: string | null; is_related_expense?: boolean
  expense_group?: string | null; cf_expense_type?: string | null; source?: string | null; source_sheet?: string | null; related_to_property_id?: number | null; related_expense_reasons?: string | null
  property_status?: string | null; working?: string | null; not_working_reason?: string | null; not_available_reason?: string | null }
type Row = {
  key: string; account: string; date: string; amount: number | null; desc: string; vendor: string; by: string; location: string
  relProp?: string; noVendor?: boolean; bundled?: boolean; noLoc?: boolean; delivery?: boolean; property?: boolean; isTotal?: boolean; n?: number; raw?: Exp
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayLabel = (iso: string) => { const d = new Date(iso + 'T00:00:00Z'); return `${d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} ${d.getUTCDate()} ${MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}` }
const lev = (a: string, b: string) => { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n] }
const flagCell = (on: boolean | undefined, tone = 'text-red-600') => (on ? <span className={`font-bold ${tone}`}>⚠</span> : dash)
const COLS: Record<string, EngineCol<Row>> = {
  expense: { align: 'left', label: 'Expense', w: 130, tip: 'What it was for', render: r => (r.isTotal ? null : <span className="block truncate text-gray-900">{r.desc || r.account}</span>), sort: r => (r.isTotal ? null : (r.desc || r.account).toLowerCase()) },
  account: { align: 'left', label: 'Account', w: 100, tip: 'The account it was charged to', render: r => (r.isTotal ? null : <span className="block truncate text-gray-700">{r.account}</span>), sort: r => (r.isTotal ? null : r.account.toLowerCase()) },
  amount: { label: 'Amount', w: 72, tip: 'What was spent', render: r => (r.amount == null ? (r.key.startsWith('g:') ? null : <span className="text-gray-300">hidden</span>) : <span className={r.isTotal ? 'font-semibold text-blue-700' : 'text-gray-800'}>{r.isTotal ? c0(r.amount) : c2(r.amount)}</span>), sort: r => r.amount },
  vendor: { align: 'left', label: 'Vendor', w: 150, tip: 'Who was paid', render: r => (r.isTotal ? null : r.vendor ? <PartyLink kind="vendor" name={r.vendor} className="block text-gray-800" /> : r.raw ? <InlineField placeholder="who was paid?" save={v => patchRecord(`/api/expenses/${r.raw!.id}`, { vendor_name: v }, ['/api/expenses'])} /> : <span className="font-bold text-red-600">none</span>), sort: r => (r.isTotal ? null : r.vendor.toLowerCase()) },
  by: { label: 'Entered by', w: 70, tip: 'Who entered it', render: r => (r.isTotal ? null : <span className="text-gray-600">{r.by || '—'}</span>) },
  property: { label: 'Property', w: 60, tip: 'Yes when the expense bought a property (equipment the shop keeps)', render: r => (r.isTotal ? null : r.property ? <span className="rounded bg-emerald-100 px-1 font-semibold text-emerald-800">Yes</span> : <span className="text-gray-400">No</span>), sort: r => (r.isTotal ? null : r.property ? 1 : 0) },
  group: { align: 'left', label: 'Group', w: 80, tip: 'The expense group (for example Utilities)', render: r => (r.isTotal ? null : r.raw?.expense_group ? <span className="block truncate text-gray-700">{r.raw.expense_group}</span> : dash), sort: r => (r.isTotal ? null : (r.raw?.expense_group ?? '').toLowerCase()) },
  exptype: { align: 'left', label: 'Expense type', w: 90, tip: 'The expense type recorded with it', render: r => (r.isTotal ? null : r.raw?.cf_expense_type ? <span className="block truncate text-gray-700">{r.raw.cf_expense_type}</span> : dash), sort: r => (r.isTotal ? null : (r.raw?.cf_expense_type ?? '').toLowerCase()) },
  source: { align: 'left', label: 'Source', w: 80, tip: 'Where the record came from', render: r => (r.isTotal ? null : <span className="block truncate text-gray-500">{r.raw?.source_sheet ?? r.raw?.source ?? '—'}</span>) },
  related: { label: 'Related', w: 62, tip: 'Yes when it is a related expense (for example a delivery that belongs to a property)', render: r => (r.isTotal ? null : r.raw?.is_related_expense ? <span className="rounded bg-sky-100 px-1 font-semibold text-sky-800">Yes</span> : <span className="text-gray-400">No</span>), sort: r => (r.isTotal ? null : r.raw?.is_related_expense ? 1 : 0) },
  relprop: { align: 'left', label: 'Related property', w: 110, tip: 'The property a related expense belongs to', render: r => (r.isTotal ? null : r.relProp ? <span className="block truncate text-gray-700">{r.relProp}</span> : dash) },
  relreason: { align: 'left', label: 'Why related', w: 120, tip: 'The reason it was marked related', render: r => (r.isTotal ? null : r.raw?.related_expense_reasons ? <span className="block truncate text-gray-700">{r.raw.related_expense_reasons}</span> : dash) },
  edesc: { align: 'left', label: 'What for', w: 130, tip: 'What it was for. Missing: type it here', render: r => (r.isTotal || !r.raw ? null : r.desc.trim() ? <span className="block truncate text-gray-700">{r.desc}</span> : <InlineField placeholder="what for?" save={v => patchRecord(`/api/expenses/${r.raw!.id}`, { description: v }, ['/api/expenses'])} />) },
  novendor: { label: 'Vendor', w: 52, tip: 'Fix task: no vendor', render: r => (r.isTotal ? null : flagCell(r.noVendor)) },
  bundled: { label: 'Bundled', w: 56, tip: 'Fix task: several purchases lumped into one line', render: r => (r.isTotal ? null : flagCell(r.bundled, 'text-orange-600')) },
  delivery: { label: 'Delivery', w: 56, tip: 'Fix task: a delivery not marked as related to a bill or a property', render: r => (r.isTotal ? null : flagCell(r.delivery, 'text-orange-600')) },
}
const PAGES: EnginePage[] = [
  { title: 'What was spent?', line: 'Newest first. Tap an expense to change it.', keys: ['account', 'amount'], how: [how('Date', 'The first column: when it was spent.'), how('Expense', 'What it was for. It stays beside the date, like the property name on Properties.'), how('Account', 'The account it was charged to. Tap an account chip above to see only that account.'), how('Amount', 'What was spent.')] },
  { title: 'To whom, and which group?', line: 'Who was paid, who entered it, and how it is filed.', keys: ['vendor', 'by', 'group', 'exptype', 'source'], how: [how('Vendor', 'Who was paid. Red "none" means none was recorded.'), how('Entered by', 'Who entered it.'), how('Group', 'The expense group, for example Utilities.'), how('Expense type', 'The expense type recorded with it.'), how('Source', 'Where the record came from.')] },
  { title: 'Property or related?', line: 'Kind, state and place are on the Properties page.', keys: ['property', 'related', 'relprop', 'relreason'], how: [how('Property', 'Yes when the expense bought a property, equipment the shop keeps. Its type, state and place are on the Properties page.'), how('Related', 'Yes when it is a related expense.'), how('Related property', 'The property it belongs to.'), how('Why related', 'The reason it was marked related.')] },
  { title: "What's wrong?", line: 'Tap an expense with a ⚠ to fix it.', keys: ['novendor', 'bundled', 'delivery'], how: [how('Vendor', 'No vendor recorded.'), how('Bundled', 'Several purchases in one line.'), how('Delivery', 'A delivery not marked as related to its bill or property.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const BASE_CHIPS: EngineChip<Row>[] = [
  { key: 'novendor', level: 'exp', kind: 'flag', label: 'No vendor', test: r => !r.isTotal && !!r.noVendor, sort: { key: 'amount', dir: -1 }, fix: fix('Expenses with no vendor', 'Tap an expense and record who was paid.', ['expense', 'amount', 'account', 'vendor']) },
  { key: 'bundled', level: 'exp', kind: 'flag', label: 'Bundled', test: r => !!r.bundled, fix: fix('Bundled purchases', 'Tap an expense and split it into its own lines.', ['expense', 'amount', 'account']) },
  { key: 'delivery', level: 'exp', kind: 'flag', label: 'Delivery', test: r => !!r.delivery, fix: fix('Deliveries to resolve', 'Tap and mark it as related to its bill or property.', ['expense', 'amount', 'vendor']) },
  { key: 'nodesc', level: 'exp', kind: 'flag', label: 'No description', test: r => !r.isTotal && !r.desc.trim(), fix: fix('Expenses with no description', 'Type what it was for in the row.', ['expense', 'amount', 'edesc']) },
  { key: 'nogroup', level: 'exp', kind: 'info', label: 'No group', test: r => !r.isTotal && !r.raw?.expense_group, fix: fix('Expenses with no group', 'Not filed under an expense group.', ['expense', 'account', 'group', 'amount']) },
  { key: 'month', level: 'exp', kind: 'info', label: 'This month', test: r => !r.isTotal && r.date.slice(0, 7) === new Date().toISOString().slice(0, 7), fix: fix('Spent this month', 'Everything spent this month.', ['expense', 'account', 'amount']) },
  { key: 'big', level: 'exp', kind: 'info', label: 'Big', test: r => !r.isTotal && (r.amount ?? 0) >= 500, sort: { key: 'amount', dir: -1 }, fix: fix('Big expenses', 'Expenses of ₵500 or more, largest first.', ['expense', 'account', 'amount']) },
  { key: 'prop', level: 'prop', kind: 'info', label: 'Property', test: r => !!r.property, fix: fix('Properties bought', 'Expenses that bought a property.', ['expense', 'amount', 'property']) },
  { key: 'nonprop', level: 'prop', kind: 'info', label: 'Not property', test: r => !r.isTotal && !r.property, fix: fix('Not properties', 'Ordinary expenses, not equipment the shop keeps.', ['expense', 'account', 'amount', 'property']) },
  { key: 'related', level: 'rel', kind: 'info', label: 'Related', test: r => !!r.raw?.is_related_expense, fix: fix('Related expenses', 'Costs that belong to a property or a bill.', ['expense', 'amount', 'related', 'relprop', 'relreason']) },
  { key: 'notrelated', level: 'rel', kind: 'info', label: 'Not related', test: r => !r.isTotal && !r.raw?.is_related_expense, fix: fix('Not related', 'Expenses that stand on their own.', ['expense', 'account', 'amount', 'related']) },
  { key: 'relnoprop', level: 'rel', kind: 'flag', label: 'No property', test: r => !!r.raw?.is_related_expense && !r.raw.related_to_property_id, fix: fix('Related, but to no property', 'Tap and choose the property it belongs to.', ['expense', 'amount', 'related', 'relprop']) },
  { key: 'relnoreason', level: 'rel', kind: 'flag', label: 'No reason', test: r => !!r.raw?.is_related_expense && !r.raw.related_expense_reasons, fix: fix('Related, with no reason', 'Tap and say why it is related.', ['expense', 'amount', 'related', 'relreason']) },
]

export default function HubExpensesList({ search = '', accountsOpen = false, onAccountsOpen, onAccountsClose }: { search?: string; accountsOpen?: boolean; onAccountsOpen?: () => void; onAccountsClose?: () => void }) {
  const { data, loading, reload } = useJson<Exp[]>('/api/expenses', [])
  const { data: props } = useJson<{ id: number; name: string }[]>('/api/properties?minimal=1', [])
  const propName = useMemo(() => new Map((Array.isArray(props) ? props : []).map(p => [p.id, p.name])), [props])
  const [editing, setEditing] = useState<Exp | null>(null)
  const [creating, setCreating] = useState<{ expense_account: string; description?: string | null; vendor_name?: string | null; amount?: string | number | null; expense_date?: string } | null>(null)   // a new expense, started from an earlier one
  const { data: shopSet } = useJson<{ propertiesSeparate?: boolean; data?: { propertiesSeparate?: boolean } }>('/api/shop-settings', {})
  const separate = shopSet?.propertiesSeparate ?? shopSet?.data?.propertiesSeparate ?? true   // Properties are entered and listed on the Properties page (a shop setting, on by default)
  const { data: outRaw } = useJson<number[]>('/api/properties?left_out_expenses=1', [])   // bought as a property, but left out of the Properties list: an ordinary expense
  const outIds = useMemo(() => new Set(Array.isArray(outRaw) ? outRaw : []), [outRaw])
  const propBought = (Array.isArray(data) ? data : []).filter(e => e.is_property && !outIds.has(e.id)).length
  const list = useMemo(() => (Array.isArray(data) ? data : []).filter(e => !separate || !e.is_property || outIds.has(e.id)).slice().sort((x, y) => String(y.expense_date).localeCompare(String(x.expense_date)) || y.id - x.id), [data, separate, outIds])   // newest first
  const rows: Row[] = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return list
      .filter(e => !needle || `${e.expense_account} ${e.description ?? ''} ${e.vendor_name ?? ''} ${e.location ?? ''}`.toLowerCase().includes(needle))
      .map((e): Row => {
        const account = e.expense_account || '(no account)'
        return {
          key: 'e' + e.id, account, date: String(e.expense_date).slice(0, 10), amount: e.amount == null ? null : Number(e.amount), desc: e.description ?? '', vendor: e.vendor_name ?? '', by: e.entered_by ?? '', location: e.location ?? '',
          noVendor: !e.vendor_name, bundled: !!e.description && /[,&]|\band\b|\betc\b/i.test(e.description), noLoc: !!e.is_property && e.availability === 'available' && !e.location,
          delivery: (/delivery/i.test(account) || /delivery/i.test(e.description ?? '')) && !e.is_related_expense, property: !!e.is_property, relProp: e.related_to_property_id != null ? propName.get(e.related_to_property_id) : undefined, raw: e,
        }
      })
  }, [list, search, propName])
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
    return [...BASE_CHIPS, ...acct]
  }, [list])
  // Grouped by account (the same as Properties): one heading per account, with a + to add an expense under it.
  const [byAcct, setByAcct] = useState(true)
  const [acctF, setAcctF] = useState(''), [accSheet, setAccSheet] = useState(false)   // the Accounts ▾ filter, as on Properties
  const shownRows = useMemo(() => (acctF ? rows.filter(r => r.account === acctF) : rows), [rows, acctF])
  const groupedRows = useMemo(() => (byAcct ? [...shownRows].sort((a, b) => (a.account || '').toLowerCase().localeCompare((b.account || '').toLowerCase()) || b.date.localeCompare(a.date)) : shownRows), [shownRows, byAcct])
  const totalOf = (shown: Row[]): Row => {
    const known = shown.filter(t => t.amount != null)
    return { key: '__total', account: '', date: '', desc: '', vendor: '', by: '', location: '', isTotal: true, n: shown.length, amount: known.length ? known.reduce((s, t) => s + (t.amount ?? 0), 0) : null }
  }
  const leftCell = (r: Row): ReactNode => r.isTotal && r.key.startsWith('g:')
    ? <span className="relative z-10 flex items-center gap-1 whitespace-nowrap pl-1 pr-2 text-[12px] font-bold text-red-600">{r.account || '(no account)'} · {r.n}<button type="button" onClick={e => { e.stopPropagation(); setCreating({ expense_account: r.account, description: '', vendor_name: '', amount: null }) }} aria-label={`Add an expense to ${r.account || 'no account'}`} className="!min-h-0 !min-w-0 !h-4 !w-4 shrink-0 rounded-full bg-green-600 text-[11px] font-bold leading-none text-white">＋</button></span>
    : r.isTotal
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
      <div className="list-compact"><ListEngine<Row> titleExtra={<>{accSheet && <AccountsSheet scope="expenses" value={acctF} onPick={a => { setAcctF(a); setAccSheet(false) }} onChanged={() => { dropJson('/api/expenses'); reload() }} onClose={() => setAccSheet(false)} />}<button type="button" onClick={() => (acctF ? setAcctF('') : setAccSheet(true))} title={acctF ? 'Show all accounts' : 'Filter by account'} className={`chip-sm shrink-0 rounded-full border border-white/60 px-2 text-[11px] font-bold ${acctF ? 'bg-white text-slate-800' : 'text-white'}`}>{acctF ? `Account: ${acctF.length > 14 ? acctF.slice(0, 13) + '…' : acctF} ✕` : 'Accounts ▾'}</button>{separate && propBought > 0 ? <button type="button" onClick={() => window.postMessage({ type: 'open-properties' }, window.location.origin)} className="chip-sm shrink-0 rounded-full border border-white/60 px-2 text-[11px] font-bold text-white">🏠 {propBought} property ›</button> : undefined}<button type="button" onClick={() => setByAcct(v => !v)} aria-pressed={byAcct} className={`chip-sm shrink-0 rounded-full border border-white/60 px-2 text-[11px] font-bold ${byAcct ? 'bg-white text-slate-800' : 'text-white'}`}>{byAcct ? 'Grouped by account' : 'Group by account'}</button></>} sidePage={{ label: 'Analytics', render: () => <PageAnalytics page="expenses" /> }} lawsArea="expenses" slots persistKey="expenses" rows={groupedRows} rowKey={r => r.key} leftHeader="Date" leftWidth={68} frozen={["expense"]} leftSort={r => (r.isTotal ? '' : r.date)}
        stickyBelow={<div className="bg-white"><div className="flex flex-wrap items-center gap-x-2.5 gap-y-0 px-2 pb-0.5 text-[9px] leading-none text-gray-600"><span className="inline-flex items-center gap-0.5 whitespace-nowrap"><span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />Property</span><span className="inline-flex items-center gap-0.5 whitespace-nowrap"><span className="inline-block h-1.5 w-1.5 rounded-full bg-sky-500" />Related</span><span className="inline-flex items-center gap-0.5 whitespace-nowrap"><span className="inline-block h-1.5 w-1.5 rounded-full bg-gray-300" />Not related</span><span className="inline-flex items-center gap-0.5 whitespace-nowrap"><span className="inline-block h-1.5 w-1.5 rounded-full bg-red-400" />No vendor</span><span className="inline-flex items-center gap-0.5 whitespace-nowrap"><span className="inline-block h-1.5 w-1.5 rounded-full bg-orange-400" />Bundled, delivery or no location</span></div></div>}
        leftCell={leftCell} cols={COLS} pages={PAGES} chips={chips} levelLabels={{ exp: 'EXPENSES', prop: 'PROPERTY', rel: 'RELATED', acct: 'ACCOUNTS' }} totalOf={totalOf} belowChips={accountBar}
        groupKey={r => (r.isTotal ? '' : (r.account || '(no account)'))} groupRow={(f, n) => ({ ...f, key: 'g:' + (f.account || '(no account)'), isTotal: true, n, amount: null, raw: undefined })}
        onRowClick={r => { if (!r.isTotal && r.raw) setEditing(r.raw) }}
        rowFill={r => (r.isTotal && !r.key.startsWith('g:') ? 'bg-amber-50 font-bold' : undefined)}
        edgeClass={r => (r.isTotal ? 'border-l-transparent' : r.noVendor ? 'border-l-red-400' : r.bundled || r.noLoc || r.delivery ? 'border-l-orange-400' : 'border-l-transparent')}
        emptyText={loading ? 'Loading…' : 'No expenses match.'} /></div>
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
