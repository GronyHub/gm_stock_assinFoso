'use client'
import { useMemo, useState, type ReactNode } from 'react'
import { usePersisted } from '@/lib/usePersisted'
import AccountsManager from '../_components/AccountsManager'
import ExpenseForm from '../../expenses/ExpenseForm'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { InfoSheet, c0, c2, dash, how, useJson } from './HubListKit'

// Expenses on the shared list engine, built like the Sales Log: a row per day (newest first) that expands to that day's expenses, with the year on every date.
// A switch in the title bar groups them by account instead. Tapping an expense opens it to change or delete; "+ New" in the toolbar adds one.
type Exp = { id: number; expense_date: string; expense_account: string; description: string | null; vendor_name: string | null; amount: string | number | null; is_property?: boolean; property_type?: string | null; availability?: string | null; location?: string | null; entered_by?: string | null; is_related_expense?: boolean }
type Row = {
  kind: 'day' | 'acct' | 'exp'; key: string; account: string; date: string; amount: number | null; count?: number; desc?: string; vendor?: string; by?: string; location?: string
  noVendor?: boolean; bundled?: boolean; noLoc?: boolean; delivery?: boolean; similar?: boolean; property?: boolean; isTotal?: boolean; nGroups?: number; raw?: Exp; kids?: Row[]
}
const isExp = (r: Row) => r.kind === 'exp'
const isParent = (r: Row) => r.kind !== 'exp'
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dy = (iso: string) => { if (!iso) return ''; const d = new Date(iso.slice(0, 10) + 'T00:00:00Z'); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}` }
const dayLabel = (iso: string) => `${new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })} ${dy(iso)}`
const lev = (a: string, b: string) => { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n] }
const money = (r: Row) => (r.amount == null ? <span className="text-gray-300">hidden</span> : <span className={isParent(r) ? 'font-semibold text-blue-700' : 'text-gray-800'}>{isParent(r) ? c0(r.amount) : c2(r.amount)}</span>)
const flagCell = (on: boolean | undefined, tone = 'text-red-600') => (on ? <span className={`font-bold ${tone}`}>⚠</span> : dash)
const COLS: Record<string, EngineCol<Row>> = {
  amount: { label: 'Amount', w: 72, tip: 'A day or an account: everything spent. An expense: its amount.', render: money, sort: r => r.amount },
  count: { label: 'Count', w: 50, tip: 'A day or an account: how many expenses', render: r => (isParent(r) ? <span className="text-gray-700">{r.count}</span> : null), sort: r => (isParent(r) ? r.count ?? 0 : null) },
  date: { label: 'Date', w: 74, tip: 'When it was spent (an account: the latest)', render: r => (r.isTotal ? null : <span className="text-gray-700">{dy(r.date)}</span>), sort: r => r.date },
  account: { label: 'Account', w: 110, tip: 'The account an expense was charged to', render: r => (isExp(r) ? <span className="block truncate text-gray-800">{r.account}</span> : null), sort: r => (isExp(r) ? r.account.toLowerCase() : null) },
  vendor: { label: 'Vendor', w: 110, tip: 'Who was paid', render: r => (isExp(r) ? (r.vendor ? <span className="block truncate text-gray-800">{r.vendor}</span> : <span className="font-bold text-red-600">none</span>) : null) },
  by: { label: 'Entered by', w: 70, tip: 'Who entered it', render: r => (isExp(r) ? <span className="text-gray-600">{r.by || '—'}</span> : null) },
  where: { label: 'Location', w: 80, tip: 'Where a property is kept', render: r => (isExp(r) ? (r.location ? <span className="block truncate text-gray-700">{r.location}</span> : dash) : null) },
  novendor: { label: 'Vendor', w: 52, tip: 'Flag: no vendor', render: r => (isExp(r) ? flagCell(r.noVendor) : null) },
  bundled: { label: 'Bundled', w: 56, tip: 'Flag: several purchases lumped into one line', render: r => (isExp(r) ? flagCell(r.bundled, 'text-orange-600') : null) },
  noloc: { label: 'Location', w: 58, tip: 'Flag: a property with no location', render: r => (isExp(r) ? flagCell(r.noLoc, 'text-orange-600') : null) },
  delivery: { label: 'Delivery', w: 56, tip: 'Flag: a delivery not marked as related to a bill or a property', render: r => (isExp(r) ? flagCell(r.delivery, 'text-orange-600') : null) },
  similar: { label: 'Similar', w: 56, tip: 'Flag: an account name almost the same as another', render: r => (r.kind === 'acct' ? flagCell(r.similar, 'text-orange-600') : null) },
}
const WHO: EnginePage = { title: 'To whom, and where?', line: 'Expand a row to see these for each expense.', keys: ['vendor', 'by', 'where'], how: [how('Vendor', 'Who was paid. Red "none" means none was recorded.'), how('Entered by', 'Who entered it.'), how('Location', 'Where a property bought with it is kept.')] }
const WRONG = (extra: string[]): EnginePage => ({ title: "What's wrong?", line: 'Tap an expense with a ⚠ to fix it.', keys: ['novendor', 'bundled', 'noloc', 'delivery', ...extra], how: [how('Vendor', 'No vendor recorded.'), how('Bundled', 'Several purchases in one line.'), how('Location', 'A property with no location.'), how('Delivery', 'A delivery not marked as related to its bill or property.'), ...(extra.length ? [how('Similar', 'An account name almost the same as another: merge them under Accounts.')] : [])] })
const PAGES_DAYS: EnginePage[] = [
  { title: 'What was spent?', line: 'Newest day first. Tap a day, ▸ for its expenses.', keys: ['amount', 'account', 'count'], how: [how('Amount', 'A day: everything spent that day. An expense: its amount.'), how('Account', 'The account an expense was charged to.'), how('Count', 'How many expenses the day has.')] },
  WHO, WRONG([]),
]
const PAGES_ACCOUNTS: EnginePage[] = [
  { title: 'What was spent?', line: 'Tap an account for its total, ▸ for expenses.', keys: ['date', 'amount', 'count'], how: [how('Date', 'When it was spent; for an account, the latest.'), how('Amount', 'An account: everything spent on it. An expense: its amount.'), how('Count', 'How many expenses the account has.')] },
  WHO, WRONG(['similar']),
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const ALL_CHIPS: EngineChip<Row>[] = [
  { key: 'novendor', level: 'exp', kind: 'flag', label: 'No vendor', test: r => isExp(r) && !!r.noVendor, sort: { key: 'amount', dir: -1 }, fix: fix('Expenses with no vendor', 'Tap an expense and record who was paid.', ['date', 'amount', 'account', 'vendor']) },
  { key: 'bundled', level: 'exp', kind: 'flag', label: 'Bundled', test: r => isExp(r) && !!r.bundled, fix: fix('Bundled purchases', 'Tap an expense and split it into its own lines.', ['date', 'amount', 'account']) },
  { key: 'noloc', level: 'exp', kind: 'flag', label: 'No location', test: r => isExp(r) && !!r.noLoc, fix: fix('Properties with no location', 'Tap and record where it is kept.', ['date', 'amount', 'where']) },
  { key: 'delivery', level: 'exp', kind: 'flag', label: 'Delivery', test: r => isExp(r) && !!r.delivery, fix: fix('Deliveries to resolve', 'Tap and mark it as related to its bill or property.', ['date', 'amount', 'vendor']) },
  { key: 'similar', level: 'acct', kind: 'flag', label: 'Similar', test: r => r.kind === 'acct' && !!r.similar, fix: fix('Similar account names', 'Merge accounts whose names are almost the same (under Accounts).', ['date', 'amount', 'count', 'similar']) },
  { key: 'month', level: 'exp', kind: 'info', label: 'This month', test: r => isExp(r) && r.date.slice(0, 7) === new Date().toISOString().slice(0, 7), fix: fix('Spent this month', 'Everything spent this month.', ['date', 'amount', 'account']) },
  { key: 'big', level: 'exp', kind: 'info', label: 'Big', test: r => isExp(r) && (r.amount ?? 0) >= 500, sort: { key: 'amount', dir: -1 }, fix: fix('Big expenses', 'Expenses of ₵500 or more, largest first.', ['date', 'amount', 'account']) },
  { key: 'prop', level: 'exp', kind: 'info', label: 'Property', test: r => isExp(r) && !!r.property, fix: fix('Properties bought', 'Expenses that bought a property.', ['date', 'amount', 'where']) },
]

export default function HubExpensesList({ search = '', accountsOpen = false, onAccountsOpen, onAccountsClose }: { search?: string; accountsOpen?: boolean; onAccountsOpen?: () => void; onAccountsClose?: () => void }) {
  const { data, loading, reload } = useJson<Exp[]>('/api/expenses', [])
  const [mode, setMode] = usePersisted<'days' | 'accounts'>('expMode', 'days')
  const [sel, setSel] = useState<Row | null>(null)
  const [editing, setEditing] = useState<Exp | null>(null)
  const [creating, setCreating] = useState<{ expense_account: string; description?: string | null; vendor_name?: string | null; amount?: string | number | null; expense_date?: string } | null>(null)   // a new expense, started from an earlier one
  const rows: Row[] = useMemo(() => {
    const list = (Array.isArray(data) ? data : []).slice().sort((x, y) => String(y.expense_date).localeCompare(String(x.expense_date)) || y.id - x.id)   // newest first
    const accts = Array.from(new Set(list.map(e => e.expense_account).filter(Boolean)))
    const similar = new Set<string>()
    for (let i = 0; i < accts.length; i++) for (let j = i + 1; j < accts.length; j++) { const a = accts[i].toLowerCase(), b = accts[j].toLowerCase(); if (a !== b && lev(a, b) <= 2) { similar.add(accts[i]); similar.add(accts[j]) } }
    const needle = search.trim().toLowerCase()
    const hit = list.filter(e => !needle || `${e.expense_account} ${e.description ?? ''} ${e.vendor_name ?? ''} ${e.location ?? ''}`.toLowerCase().includes(needle))
    const kid = (e: Exp): Row => {
      const account = e.expense_account || '(no account)'
      return {
        kind: 'exp', key: 'e' + e.id, account, date: String(e.expense_date).slice(0, 10), amount: e.amount == null ? null : Number(e.amount), desc: e.description ?? '', vendor: e.vendor_name ?? '', by: e.entered_by ?? '', location: e.location ?? '',
        noVendor: !e.vendor_name, bundled: !!e.description && /[,&]|\band\b|\betc\b/i.test(e.description), noLoc: !!e.is_property && e.availability === 'available' && !e.location,
        delivery: (/delivery/i.test(account) || /delivery/i.test(e.description ?? '')) && !e.is_related_expense, property: !!e.is_property, raw: e,
      }
    }
    const sum = (ks: Row[]) => (ks.every(k => k.amount == null) ? null : ks.reduce((s, k) => s + (k.amount ?? 0), 0))
    const by = new Map<string, Row[]>()
    for (const e of hit) { const k = mode === 'days' ? String(e.expense_date).slice(0, 10) : e.expense_account || '(no account)'; const a = by.get(k) ?? []; a.push(kid(e)); by.set(k, a) }
    if (mode === 'days') return Array.from(by.entries()).sort((a, b) => b[0].localeCompare(a[0])).map(([date, kids]) => ({ kind: 'day' as const, key: 'd:' + date, account: '', date, amount: sum(kids), count: kids.length, kids }))
    return Array.from(by.entries()).map(([account, kids]) => ({ kind: 'acct' as const, key: 'a:' + account, account, date: kids.map(k => k.date).sort().slice(-1)[0] ?? '', amount: sum(kids), count: kids.length, similar: similar.has(account), kids }))
      .sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0))
  }, [data, search, mode])
  const CHIPS = useMemo(() => (mode === 'days' ? ALL_CHIPS.filter(c => c.key !== 'similar') : ALL_CHIPS), [mode])
  const totalOf = (tops: Row[]): Row => {
    const known = tops.filter(t => t.amount != null)
    return { kind: mode === 'days' ? 'day' : 'acct', key: '__total', account: '', date: '', isTotal: true, nGroups: tops.length, amount: known.length ? known.reduce((s, t) => s + (t.amount ?? 0), 0) : null, count: tops.reduce((s, t) => s + (t.count ?? 0), 0) }
  }
  const leftCell = (r: Row, _i: number, ctx: { hasChildren: boolean; expanded: boolean; toggle: () => void }): ReactNode => {
    if (r.isTotal) return <span className="min-w-0 truncate pl-2 pr-1 text-[12px] font-bold text-gray-900">Total · {r.nGroups} {mode === 'days' ? 'day' : 'account'}{r.nGroups === 1 ? '' : 's'}</span>
    if (isExp(r)) return <span className="min-w-0 truncate pl-5 pr-1 text-[12px] text-gray-800">{r.desc || r.account}</span>
    return (
      <>
        {ctx.hasChildren ? <button type="button" onClick={e => { e.stopPropagation(); ctx.toggle() }} aria-expanded={ctx.expanded} aria-label={ctx.expanded ? 'Hide expenses' : 'Show expenses'} className="chip-sm ml-0.5 flex h-8 w-6 shrink-0 items-center justify-center text-[13px] font-bold text-gray-500">{ctx.expanded ? '▾' : '▸'}</button> : <span className="w-6 shrink-0" />}
        <span className="min-w-0 truncate pr-1 font-semibold text-blue-700">{r.kind === 'day' ? dayLabel(r.date) : r.account}</span>
      </>
    )
  }
  const switcher = (
    <span className="flex shrink-0 overflow-hidden rounded-full border border-white/60 text-[11px] font-bold" role="group" aria-label="Group expenses by">
      {([['days', 'Days'], ['accounts', 'Accounts']] as const).map(([m, label]) => (
        <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={`chip-sm px-2 ${mode === m ? 'bg-white text-slate-800' : 'text-white'}`}>{label}</button>
      ))}
    </span>
  )
  return (
    <>
      <ListEngine<Row> key={mode} persistKey={`expenses-${mode}`} rows={rows} rowKey={r => r.key} leftHeader={mode === 'days' ? 'Day / expense' : 'Account / expense'} leftWidth={160} leftSort={r => (r.kind === 'day' ? r.date : isExp(r) ? '' : r.account.toLowerCase())}
        leftCell={leftCell} cols={COLS} pages={mode === 'days' ? PAGES_DAYS : PAGES_ACCOUNTS} chips={CHIPS} levelLabels={{ acct: 'ACCOUNTS', exp: 'EXPENSES' }} childrenOf={r => r.kids ?? []} totalOf={totalOf} titleExtra={switcher}
        onRowClick={r => { if (r.isTotal) return; if (isExp(r) && r.raw) setEditing(r.raw); else setSel(r) }}
        rowFill={r => (r.isTotal ? 'bg-amber-50 font-bold' : isExp(r) ? 'bg-sky-50' : undefined)}
        edgeClass={r => (isParent(r) ? (r.similar ? 'border-l-orange-400' : 'border-l-transparent') : r.noVendor ? 'border-l-red-400' : r.bundled || r.noLoc || r.delivery ? 'border-l-orange-400' : 'border-l-sky-200')}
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
      {sel && (
        <InfoSheet title={sel.kind === 'day' ? dayLabel(sel.date) : sel.account} subtitle={`${sel.count} expense${sel.count === 1 ? '' : 's'}`} onClose={() => setSel(null)}
          facts={sel.kind === 'day'
            ? [['Spent', sel.amount != null ? c2(sel.amount) : 'hidden'], ['Expenses', String(sel.count)]]
            : [['Total', sel.amount != null ? c2(sel.amount) : 'hidden'], ['Expenses', String(sel.count)], ['Latest', dy(sel.date)], ['Similar name', sel.similar ? 'yes: merge it' : 'no']]}
          extra={sel.kind === 'day' && sel.kids?.length ? <ul className="max-h-48 overflow-y-auto rounded-lg bg-gray-50 p-2 text-[12px]">{sel.kids.map(k => <li key={k.key} className="flex justify-between gap-2 border-b border-gray-100 py-0.5"><span className="min-w-0 truncate">{k.desc || k.account}</span><span className="shrink-0 tabular-nums">{k.amount != null ? c2(k.amount) : 'hidden'}</span></li>)}</ul> : undefined}
          actions={sel.kind === 'acct' ? [
            { label: `＋ New ${sel.account} expense`, onClick: () => { const last = sel.kids?.[0]; setCreating({ expense_account: sel.account, description: last?.desc ?? '', vendor_name: last?.vendor ?? '', amount: last?.amount ?? null, expense_date: last?.date }); setSel(null) } },
            ...(onAccountsOpen ? [{ label: 'Accounts: merge or rename', onClick: () => { setSel(null); onAccountsOpen() } }] : []),
          ] : undefined} />
      )}
    </>
  )
}
