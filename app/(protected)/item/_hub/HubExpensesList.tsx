'use client'
import { useMemo, useState, type ReactNode } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import AccountsManager from '../_components/AccountsManager'
import { InfoSheet, c0, c2, dShort, dash, how, useJson } from './HubListKit'

// Expenses on the shared list engine: a row per expense account that expands to its expenses.
type Exp = { id: number; expense_date: string; expense_account: string; description: string | null; vendor_name: string | null; amount: string | number | null; is_property?: boolean; availability?: string | null; location?: string | null; entered_by?: string | null; is_related_expense?: boolean }
type Row = {
  kind: 'acct' | 'exp'; key: string; account: string; date: string; amount: number | null; count?: number; desc?: string; vendor?: string; by?: string; location?: string
  noVendor?: boolean; bundled?: boolean; noLoc?: boolean; delivery?: boolean; similar?: boolean; property?: boolean; kids?: Row[]
}
const isAcct = (r: Row) => r.kind === 'acct'
const lev = (a: string, b: string) => { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n] }
const money = (r: Row) => (r.amount == null ? <span className="text-gray-300">hidden</span> : <span className={isAcct(r) ? 'font-semibold text-blue-700' : 'text-gray-800'}>{isAcct(r) ? c0(r.amount) : c2(r.amount)}</span>)
const flagCell = (on: boolean | undefined, tone = 'text-red-600') => (on ? <span className={`font-bold ${tone}`}>⚠</span> : dash)
const COLS: Record<string, EngineCol<Row>> = {
  amount: { label: 'Amount', w: 72, tip: 'An account: everything spent on it. An expense: its amount.', render: money, sort: r => r.amount },
  count: { label: 'Count', w: 50, tip: 'An account: how many expenses', render: r => (isAcct(r) ? <span className="text-gray-700">{r.count}</span> : null), sort: r => (isAcct(r) ? r.count ?? 0 : null) },
  date: { label: 'Date', w: 56, tip: 'When it was spent (an account: the latest)', render: r => <span className="text-gray-700">{dShort(r.date)}</span>, sort: r => r.date },
  vendor: { label: 'Vendor', w: 110, tip: 'Who was paid', render: r => (isAcct(r) ? null : r.vendor ? <span className="block truncate text-gray-800">{r.vendor}</span> : <span className="font-bold text-red-600">none</span>) },
  by: { label: 'Entered by', w: 70, tip: 'Who entered it', render: r => (isAcct(r) ? null : <span className="text-gray-600">{r.by || '—'}</span>) },
  where: { label: 'Location', w: 80, tip: 'Where a property is kept', render: r => (isAcct(r) ? null : r.location ? <span className="block truncate text-gray-700">{r.location}</span> : dash) },
  novendor: { label: 'Vendor', w: 52, tip: 'Flag: no vendor', render: r => (isAcct(r) ? null : flagCell(r.noVendor)) },
  bundled: { label: 'Bundled', w: 56, tip: 'Flag: several purchases lumped into one line', render: r => (isAcct(r) ? null : flagCell(r.bundled, 'text-orange-600')) },
  noloc: { label: 'Location', w: 58, tip: 'Flag: a property with no location', render: r => (isAcct(r) ? null : flagCell(r.noLoc, 'text-orange-600')) },
  delivery: { label: 'Delivery', w: 56, tip: 'Flag: a delivery not moved to its bill or property', render: r => (isAcct(r) ? null : flagCell(r.delivery, 'text-orange-600')) },
  similar: { label: 'Similar', w: 56, tip: 'Flag: an account name almost the same as another', render: r => (isAcct(r) ? flagCell(r.similar, 'text-orange-600') : null) },
}
const PAGES: EnginePage[] = [
  { title: 'What was spent?', line: 'Tap an account for its total, or ▸ to see its expenses.', keys: ['date', 'amount', 'count'], how: [how('Date', 'When it was spent; for an account, the latest.'), how('Amount', 'An account: everything spent on it. An expense: its amount.'), how('Count', 'How many expenses the account has.')] },
  { title: 'To whom, and where?', line: 'Expand an account to see these for each expense.', keys: ['vendor', 'by', 'where'], how: [how('Vendor', 'Who was paid. Red "none" means none was recorded.'), how('Entered by', 'Who entered it.'), how('Location', 'Where a property bought with it is kept.')] },
  { title: "What's wrong?", line: 'Tap an expense with a ⚠ to fix it.', keys: ['novendor', 'bundled', 'noloc', 'delivery', 'similar'], how: [how('Vendor', 'No vendor recorded.'), how('Bundled', 'Several purchases in one line.'), how('Location', 'A property with no location.'), how('Delivery', 'A delivery not moved onto its bill or property.'), how('Similar', 'Two account names almost the same: merge them.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const CHIPS: EngineChip<Row>[] = [
  { key: 'novendor', level: 'exp', kind: 'flag', label: 'No vendor', test: r => !isAcct(r) && !!r.noVendor, sort: { key: 'amount', dir: -1 }, fix: fix('Expenses with no vendor', 'Tap an expense and record who was paid.', ['amount', 'date', 'vendor']) },
  { key: 'bundled', level: 'exp', kind: 'flag', label: 'Bundled', test: r => !isAcct(r) && !!r.bundled, fix: fix('Bundled purchases', 'Split each into its own expense line.', ['amount', 'date', 'by']) },
  { key: 'noloc', level: 'exp', kind: 'flag', label: 'No location', test: r => !isAcct(r) && !!r.noLoc, fix: fix('Properties with no location', 'Tap and record where it is kept.', ['amount', 'date', 'where']) },
  { key: 'delivery', level: 'exp', kind: 'flag', label: 'Delivery', test: r => !isAcct(r) && !!r.delivery, fix: fix('Deliveries to resolve', 'Move each onto its bill or mark it related to its property.', ['amount', 'date', 'vendor']) },
  { key: 'similar', level: 'acct', kind: 'flag', label: 'Similar', test: r => isAcct(r) && !!r.similar, fix: fix('Similar account names', 'Merge accounts whose names are almost the same.', ['amount', 'count', 'similar']) },
  { key: 'month', level: 'exp', kind: 'info', label: 'This month', test: r => !isAcct(r) && r.date.slice(0, 7) === new Date().toISOString().slice(0, 7), fix: fix('Spent this month', 'Everything spent this month.', ['amount', 'date', 'vendor']) },
  { key: 'big', level: 'exp', kind: 'info', label: 'Big', test: r => !isAcct(r) && (r.amount ?? 0) >= 500, sort: { key: 'amount', dir: -1 }, fix: fix('Big expenses', 'Expenses of ₵500 or more, largest first.', ['amount', 'date', 'vendor']) },
  { key: 'prop', level: 'exp', kind: 'info', label: 'Property', test: r => !isAcct(r) && !!r.property, fix: fix('Properties bought', 'Expenses that bought a property.', ['amount', 'date', 'where']) },
]

export default function HubExpensesList({ onClassic, search = '', accountsOpen = false, onAccountsOpen, onAccountsClose }: { onClassic: (search?: string) => void; search?: string; accountsOpen?: boolean; onAccountsOpen?: () => void; onAccountsClose?: () => void }) {
  const { data, loading, reload } = useJson<Exp[]>('/api/expenses', [])
  const [sel, setSel] = useState<Row | null>(null)
  const rows: Row[] = useMemo(() => {
    const list = (Array.isArray(data) ? data : []).slice().sort((x, y) => String(y.expense_date).localeCompare(String(x.expense_date)))   // newest first inside each account
    const accts = Array.from(new Set(list.map(e => e.expense_account).filter(Boolean)))
    const similar = new Set<string>()
    for (let i = 0; i < accts.length; i++) for (let j = i + 1; j < accts.length; j++) { const a = accts[i].toLowerCase(), b = accts[j].toLowerCase(); if (a !== b && lev(a, b) <= 2) { similar.add(accts[i]); similar.add(accts[j]) } }
    const by = new Map<string, Exp[]>()
    for (const e of list) { const k = e.expense_account || '(no account)'; const a = by.get(k) ?? []; a.push(e); by.set(k, a) }
    const needle = search.trim().toLowerCase()
    return Array.from(by.entries()).map(([account, es]): Row | null => {
      const kids: Row[] = es.map(e => ({
        kind: 'exp' as const, key: 'e' + e.id, account, date: String(e.expense_date).slice(0, 10), amount: e.amount == null ? null : Number(e.amount), desc: e.description ?? '', vendor: e.vendor_name ?? '', by: e.entered_by ?? '', location: e.location ?? '',
        noVendor: !e.vendor_name, bundled: !!e.description && /[,&]|\band\b|\betc\b/i.test(e.description), noLoc: !!e.is_property && e.availability === 'available' && !e.location,
        delivery: (/delivery/i.test(account) || /delivery/i.test(e.description ?? '')) && !e.is_related_expense, property: !!e.is_property,
      }))
      // Search: an account that matches shows all its expenses; otherwise only the expenses that match, and the account's figures cover just those.
      const acctHit = !needle || account.toLowerCase().includes(needle)
      const shownKids = acctHit ? kids : kids.filter(k => `${k.desc} ${k.vendor} ${k.location}`.toLowerCase().includes(needle))
      if (shownKids.length === 0) return null
      const total = shownKids.every(k => k.amount == null) ? null : shownKids.reduce((s, k) => s + (k.amount ?? 0), 0)
      return { kind: 'acct' as const, key: 'a:' + account, account, date: shownKids.map(k => k.date).sort().slice(-1)[0] ?? '', amount: total, count: shownKids.length, similar: similar.has(account), kids: shownKids }
    }).filter((x): x is Row => x !== null).sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0))
  }, [data, search])
  const leftCell = (r: Row, _i: number, ctx: { hasChildren: boolean; expanded: boolean; toggle: () => void }): ReactNode => isAcct(r) ? (
    <>
      {ctx.hasChildren ? <button type="button" onClick={e => { e.stopPropagation(); ctx.toggle() }} aria-expanded={ctx.expanded} aria-label={ctx.expanded ? 'Hide expenses' : 'Show expenses'} className="chip-sm ml-0.5 flex h-8 w-6 shrink-0 items-center justify-center text-[13px] font-bold text-gray-500">{ctx.expanded ? '▾' : '▸'}</button> : <span className="w-6 shrink-0" />}
      <span className="min-w-0 truncate pr-1 font-semibold text-blue-700">{r.account}</span>
    </>
  ) : <span className="min-w-0 truncate pl-5 pr-1 text-[12px] text-gray-800">{r.desc || r.account}</span>
  return (
    <>
      <ListEngine<Row> rows={rows} persistKey="expenses" rowKey={r => r.key} leftHeader="Account / expense" leftWidth={160} leftSort={r => r.account.toLowerCase()}
        leftCell={leftCell} cols={COLS} pages={PAGES} chips={CHIPS} levelLabels={{ acct: 'ACCOUNTS', exp: 'EXPENSES' }} childrenOf={r => r.kids ?? []}
        onRowClick={r => setSel(r)} rowFill={r => (r.kind === 'exp' ? 'bg-sky-50' : undefined)}
        edgeClass={r => (isAcct(r) ? (r.similar ? 'border-l-orange-400' : 'border-l-transparent') : r.noVendor ? 'border-l-red-400' : r.bundled || r.noLoc || r.delivery ? 'border-l-orange-400' : 'border-l-sky-200')}
        emptyText={loading ? 'Loading…' : 'No expenses match.'} />
      {accountsOpen && <AccountsManager onClose={() => { onAccountsClose?.(); reload() }} onAccountCreated={reload} />}
      {sel && (
        <InfoSheet title={isAcct(sel) ? sel.account : sel.desc || sel.account} subtitle={isAcct(sel) ? `${sel.count} expenses` : `${sel.account} · ${dShort(sel.date)}`} onClose={() => setSel(null)}
          facts={isAcct(sel)
            ? [['Total', sel.amount != null ? c2(sel.amount) : 'hidden'], ['Expenses', String(sel.count)], ['Latest', dShort(sel.date)], ['Similar name', sel.similar ? 'yes: merge it' : 'no']]
            : [['Amount', sel.amount != null ? c2(sel.amount) : 'hidden'], ['Vendor', sel.vendor || 'none'], ['Entered by', sel.by || '—'], ['Location', sel.location || '—'],
              ['Missing', [sel.noVendor && 'vendor', sel.bundled && 'bundled (split it)', sel.noLoc && 'location', sel.delivery && 'delivery to resolve'].filter(Boolean).join(', ') || 'nothing']]}
          actions={[...(isAcct(sel) && onAccountsOpen ? [{ label: 'Accounts: merge or rename', onClick: () => { setSel(null); onAccountsOpen() } }] : []), { label: 'Open in the classic Expenses page (edit)', onClick: () => { setSel(null); onClassic(isAcct(sel) ? sel.account : sel.desc || '') } }]} />
      )}
    </>
  )
}
