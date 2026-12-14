'use client'
import { useFitWidth } from '@/lib/useFitWidth'
import { fmtShortUtc as fmtShort } from '@/lib/fmtDate'
import { Fragment, useState, useEffect, useMemo, useRef } from 'react'
import { useProgressive } from '@/lib/useProgressive'
import ExpenseCards from './ExpenseCards'
import { usePolling } from '@/lib/usePolling'
import HistoryPanel from './HistoryPanel'
import AccountsManager from './AccountsManager'
import { ResizableTh, ColResizeHandle, type ColumnPrefs } from './columnPrefs'
import { type ColKey, COLUMNS as EXPENSE_COLUMNS } from './expensesTabColumns'

type Expense = {
  id: number
  expense_date: string
  expense_account: string
  description: string | null
  vendor_name: string | null
  amount: string | null
  amount_hidden?: boolean
  cf_expense_type: string | null
  cf_justify: string | null
  is_property: boolean
  property_status: string | null
  property_type: string | null
  related_item_id: number | null
  availability: string | null
  working: string | null
  location: string | null
  not_working_reason: string | null
  not_available_reason: string | null
  entered_by: string | null
  source: string | null
  source_sheet: string | null
  expense_group: string | null
  is_related_expense: boolean
  related_to_property_id: number | null
  related_expense_reasons: string | null
}

type PropertyFields = Pick<Expense, 'availability' | 'working' | 'location' | 'not_working_reason' | 'not_available_reason'>

const PROPERTY_LOCATIONS = Array.from({ length: 10 }, (_, i) => `Grony ${i + 1}`)
const NOT_WORKING_REASONS = ['Faulty - Needs Repair', 'Condemned - Beyond Repairs']
const NOT_AVAILABLE_REASONS = ['Spoilt and thrown away', 'Stolen', "At Grony's House"]


function fmt(val: string | null) {
  if (val == null) return '—'
  const n = parseFloat(val)
  return isNaN(n) ? '—' : n.toLocaleString('en-GH', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
}

function fmtTotal(expenses: Expense[]) {
  const total = expenses.reduce((s, e) => s + (e.amount != null ? parseFloat(e.amount) || 0 : 0), 0)
  return total.toLocaleString('en-GH', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
}

const inputCls = 'w-full bg-gray-100 border border-gray-200 rounded px-2 py-1 text-[12px] text-gray-900 outline-none focus:ring-1 focus:ring-blue-400'

// Cheap edit-distance check for the "similar account names" flag -- catches
// near-duplicates like "Office Expense" vs "Office Expenses" without
// needing a DB round trip, since the full account list is already loaded.
function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j)
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]
    dp[0] = i
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j]
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1])
      prev = tmp
    }
  }
  return dp[n]
}

// A description mentioning more than one item (a comma, "&", " and ", or
// "etc") suggests several purchases got lumped into a single expense line
// instead of each getting its own row.
function looksBundled(description: string | null): boolean {
  if (!description) return false
  return /[,&]|\band\b|\betc\b/i.test(description)
}

// A delivery expense should always end up either migrated onto the bill it
// was delivering for (Migrate to Bill) or explicitly marked as related to
// whichever property it was for -- otherwise it's just sitting here
// unresolved. Once an expense IS migrated its row is deleted server-side
// (see the migrate-to-bill route), so "still present here" already means
// "not migrated" -- the only other thing left to check is is_related_expense.
function looksLikeDelivery(e: Expense): boolean {
  return /delivery/i.test(e.expense_account) || /delivery/i.test(e.description ?? '')
}

const TH = 'text-left px-1 py-0.5 font-bold text-gray-400 text-[12px] uppercase tracking-wide border-b border-gray-200'
const TD = 'px-1 py-0'

const EXPENSES_COL_DEFAULTS: Record<string, number> = {
  date: 92, amt: 90, account: 260, group: 100, is_property: 85, amount: 90, expense_type: 100, vendor: 120, source: 90, by: 80,
  is_related_expense: 95, related_property: 120, related_reasons: 130, property_status: 100,
  property_type: 80, availability: 90, working: 90, location: 100, reason: 120,
}

// Phone layout (see useFitWidth): narrow columns, names wrap, whole table zooms to fit.
const EXPENSES_COL_COMPACT: Record<string, number> = {
  date: 50, account: 110, amt: 52, group: 60, is_property: 40, amount: 50, expense_type: 60, vendor: 70, source: 50, by: 45,
  is_related_expense: 50, related_property: 70, related_reasons: 70, property_status: 60,
  property_type: 50, availability: 55, working: 55, location: 60, reason: 70,
}

const EXPENSE_GROUPS = ['Utilities']

type TableProps = {
  rows?: Expense[]
  // When set, renders one shared table (one thead) with a spanning label
  // row + total ahead of each group's own rows, instead of a separate
  // <ExpenseTable> (and therefore a separate, repeated header row) per
  // group. `rows` is ignored while this is set.
  groupedRows?: { label: string; rows: Expense[] }[]
  highlightId?: number | null
  editId: number | null
  confirmDeleteId: number | null
  deleting: boolean
  saving: boolean
  form: typeof EMPTY_FORM
  saveError: string | null
  onEdit: (e: Expense) => void
  onCloseEdit: () => void
  onFormChange: (f: typeof EMPTY_FORM) => void
  onSaveEdit: () => void
  onDeleteStart: (id: number) => void
  onDeleteConfirm: (id: number) => void
  onDeleteCancel: () => void
  onMigrated: (id: number) => void
  colPrefs: ColumnPrefs<ColKey>
  // The frozen Account column is redundant once every row in this table is
  // already filtered to one account (the By Account grouped view) -- the
  // group's own header bar already says which account it is. Swaps that
  // column to a plain "Description" column (no filter dropdown, since
  // filtering by account while already grouped by it does nothing) instead
  // of repeating the same account name on every single row.
  hideAccount?: boolean
  hideVendor?: boolean
  // Redundant once every row is already grouped down to one property type
  // (the By Property Type grouped view) -- same reasoning as hideVendor.
  hidePropertyType?: boolean
  // Same reasoning again for the By Related Property grouped view -- every
  // row in a group already matches that group's own property, so the
  // Related Property column would just repeat the group's own header.
  hideRelatedProperty?: boolean
  hidePropertyColumns?: boolean
  accounts: string[]
  vendors: string[]
  accountFilter: string | null
  vendorFilter: string | null
  onAccountFilter: (v: string | null) => void
  onVendorFilter: (v: string | null) => void
  itemsByType: Record<string, Array<{ id: number; name: string }>>
  onFetchItemsForType: (propType: string) => Promise<void>
  relatedItems: Array<{ id: number; name: string }>
  onFetchRelatedItems: () => Promise<void>
  relatedItemsLoading: boolean
  relatedItemsError: string | null
  accountsData: Array<{ id: number; name: string }>
  showAccountsPanel: boolean
  newAccountName: string
  editingAccountId: number | null
  editingAccountName: string
  accountError: string | null
  accountSaving: boolean
  onSetShowAccountsPanel: (v: boolean) => void
  onSetNewAccountName: (v: string) => void
  onSetEditingAccountId: (v: number | null) => void
  onSetEditingAccountName: (v: string) => void
  onSetAccountError: (v: string | null) => void
  onFetchAccountsData: () => Promise<void>
  onCreateAccount: () => Promise<void>
  onRenameAccount: () => Promise<void>
  onDeleteAccount: (id: number) => Promise<void>
}

const EMPTY_FORM = {
  expense_date: '', expense_account: '', description: '', vendor_name: '',
  amount: '', cf_expense_type: '', is_property: false, property_type: null as string | null,
  related_item_id: null as number | null, expense_group: null as string | null,
  availability: null as string | null, working: null as string | null, location: null as string | null,
  not_working_reason: null as string | null, not_available_reason: null as string | null,
  is_related_expense: false, related_to_property_id: null as number | null, related_expense_reasons: null as string | null,
}

const RELATED_EXPENSE_REASONS = ['Repairs', 'Spare Part', 'Delivery', 'Installation', 'Maintenance', 'Upgrade']

import { usePropertyTypes, propertyTypesNow } from '@/lib/usePropertyTypes'

// Clicking the header opens a dropdown of every distinct value in that
// column -- picking one filters the table down to just that value; "All"
// clears it. The header itself turns blue while a filter is active.
function FilterHeaderCell({ label, options, value, onChange, onResize, onResetWidth, sticky, stickyLeftPx }: {
  label: string; options: string[]; value: string | null; onChange: (v: string | null) => void
  onResize: (deltaPx: number) => void; onResetWidth: () => void; sticky?: boolean
  // Frozen columns further right than the very first one (Account sits
  // after Date) need their own dynamic left offset -- Tailwind's `left-0`
  // only covers the first, so this one is set inline instead.
  stickyLeftPx?: number
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLTableCellElement>(null)

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const stickyClass = sticky ? 'sticky z-20 bg-gray-50' : ''

  // No overflow-hidden here (unlike ResizableTh) -- this cell's own
  // dropdown panel is an absolutely-positioned child of it, and an
  // overflow-hidden ancestor clips any absolutely-positioned descendant
  // that extends past its box, which is exactly what "top-full" does.
  // Labels wrap (see the label span below) instead of needing clipping.
  return (
    <th className={`${TH} relative border-r ${stickyClass}`}
      style={sticky ? { left: stickyLeftPx ?? 0 } : undefined} ref={ref}>
      <button onClick={() => setOpen(o => !o)}
        className={`flex items-center gap-0.5 ${value ? 'text-blue-600' : ''}`}>
        <span className="break-words">{value ?? label}</span>
        <span className="text-[12px] shrink-0">▾</span>
      </button>
      {open && (
        <div className="absolute z-30 left-0 top-full mt-0.5 bg-white border border-gray-200 rounded-lg shadow-lg max-h-56 overflow-y-auto min-w-[140px] normal-case font-normal">
          <button onClick={() => { onChange(null); setOpen(false) }}
            className={`w-full text-left px-3 py-1.5 text-xs hover:bg-blue-50 transition ${!value ? 'text-blue-600 font-semibold' : 'text-gray-700'}`}>
            All
          </button>
          {options.map(o => (
            <button key={o} onClick={() => { onChange(o); setOpen(false) }}
              className={`w-full text-left px-3 py-1.5 text-xs hover:bg-blue-50 transition ${value === o ? 'text-blue-600 font-semibold' : 'text-gray-700'}`}>
              {o}
            </button>
          ))}
        </div>
      )}
      <ColResizeHandle onResize={onResize} onReset={onResetWidth} />
    </th>
  )
}

// One-time move of a historical expense into a bill's own bill_expenses
// (not a lasting link -- see /api/expenses/[id]/migrate-to-bill). Bills are
// fetched lazily on first open rather than threaded down from ExpensesTab,
// since most rows never open this picker.
function MigrateToBillButton({ expenseId, onMigrated }: { expenseId: number; onMigrated: (id: number) => void }) {
  const [open, setOpen] = useState(false)
  const [bills, setBills] = useState<{ id: number; bill_number: string; bill_date: string; vendor_name: string | null; total: string }[]>([])
  const [loadingBills, setLoadingBills] = useState(false)
  const [query, setQuery] = useState('')
  const [pickedId, setPickedId] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function openPicker() {
    setOpen(true)
    if (bills.length === 0 && !loadingBills) {
      setLoadingBills(true)
      fetch('/api/bills').then(r => r.json())
        .then(d => { setBills(Array.isArray(d) ? d : []); setLoadingBills(false) })
        .catch(() => setLoadingBills(false))
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matches = q
      ? bills.filter(b => b.bill_number.toLowerCase().includes(q) || (b.vendor_name ?? '').toLowerCase().includes(q))
      : bills
    return matches.slice(0, 40)
  }, [bills, query])

  async function migrate() {
    if (!pickedId) return
    setSaving(true)
    setError('')
    const res = await fetch(`/api/expenses/${expenseId}/migrate-to-bill`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ billId: pickedId }),
    })
    setSaving(false)
    if (res.ok) {
      setOpen(false)
      onMigrated(expenseId)
    } else {
      const d = await res.json().catch(() => ({}))
      setError(d.error || 'Could not migrate this expense.')
    }
  }

  if (!open) {
    return (
      <button onClick={openPicker}
        className="px-3 py-1 bg-purple-50 text-purple-700 text-[12px] font-semibold rounded hover:bg-purple-100">
        Migrate to Bill →
      </button>
    )
  }

  return (
    <span className="flex items-center gap-1 flex-wrap">
      <input value={query} onChange={ev => { setQuery(ev.target.value); setPickedId(null) }}
        placeholder="Search bill # or vendor…"
        className="text-[12px] bg-gray-100 border border-gray-200 rounded px-1.5 py-1 outline-none w-36" />
      <select value={pickedId ?? ''} onChange={ev => setPickedId(ev.target.value ? Number(ev.target.value) : null)}
        className="text-[12px] bg-white border border-gray-200 rounded px-1 py-1 max-w-[180px]">
        <option value="">{loadingBills ? 'Loading…' : 'Select bill…'}</option>
        {filtered.map(b => (
          <option key={b.id} value={b.id}>{b.bill_number} · {fmtShort(b.bill_date)} · {b.vendor_name ?? 'No vendor'} · ₵{Number(b.total).toFixed(0)}</option>
        ))}
      </select>
      <button onClick={migrate} disabled={!pickedId || saving}
        className="px-2 py-1 bg-purple-600 text-white text-[12px] font-bold rounded disabled:opacity-40">
        {saving ? 'Moving…' : 'Move'}
      </button>
      <button onClick={() => setOpen(false)}
        className="px-2 py-1 bg-gray-100 text-gray-600 text-[12px] font-semibold rounded">Cancel</button>
      {error && <span className="text-[12px] text-red-600 font-semibold w-full">{error}</span>}
    </span>
  )
}

function ExpenseTable({ rows = [], groupedRows, highlightId, editId, confirmDeleteId, deleting, saving, form, saveError, onEdit, onCloseEdit,
  onFormChange, onSaveEdit, onDeleteStart, onDeleteConfirm, onDeleteCancel, onMigrated, colPrefs, hideAccount, hideVendor, hidePropertyType, hideRelatedProperty, hidePropertyColumns,
  accounts, vendors, accountFilter, vendorFilter, onAccountFilter, onVendorFilter, itemsByType, onFetchItemsForType, relatedItems, onFetchRelatedItems, relatedItemsLoading, relatedItemsError,
  accountsData, showAccountsPanel, newAccountName, editingAccountId, editingAccountName, accountError, accountSaving,
  onSetShowAccountsPanel, onSetNewAccountName, onSetEditingAccountId, onSetEditingAccountName, onSetAccountError,
  onFetchAccountsData, onCreateAccount, onRenameAccount, onDeleteAccount }: TableProps) {
  const propertyColKeys: ColKey[] = ['property_status', 'property_type', 'availability', 'working', 'location', 'reason']
  const total = groupedRows ? groupedRows.reduce((n, g) => n + g.rows.length, 0) : rows.length
  const { shown, sentinel } = useProgressive(groupedRows ?? rows)
  const visibleKeys = colPrefs.colOrder.filter(k => colPrefs.visibleCols.has(k)
    && !(k === 'vendor' && hideVendor)
    && !(k === 'property_type' && hidePropertyType)
    && !(k === 'related_property' && hideRelatedProperty)
    && !(hidePropertyColumns && propertyColKeys.includes(k)))

  function headerCellFor(key: ColKey, isLast: boolean) {
    const label = colPrefs.columnLabels[key] ?? EXPENSE_COLUMNS.find(c => c.key === key)!.label
    const onResize = (d: number) => colPrefs.resizeWidth(key, d, EXPENSES_COL_DEFAULTS[key] ?? 100)
    const onReset = () => colPrefs.resetWidth(key)
    if (key === 'vendor') return <FilterHeaderCell key={key} label={label} options={vendors} value={vendorFilter} onChange={onVendorFilter} onResize={onResize} onResetWidth={onReset} />
    return <ResizableTh key={key} noDivider={isLast} wrapLabel paddingClassName="px-1 py-0.5" onResize={onResize} onReset={onReset}>{label}</ResizableTh>
  }
  function bodyCellFor(key: ColKey, e: Expense) {
    if (key === 'group') return <td key={key} className={`${TD} text-gray-700 break-words`}>{e.expense_group ?? '—'}</td>
    if (key === 'is_property') return <td key={key} className={`${TD} text-gray-600 break-words`}>{e.is_property ? '✓ Yes' : '✗ No'}</td>
    if (key === 'expense_type') return <td key={key} className={`${TD} text-gray-600 break-words text-[12px]`}>{e.cf_expense_type ?? '—'}</td>
    if (key === 'vendor') return <td key={key} className={`${TD} text-gray-500 break-words`}>{e.vendor_name ?? '—'}</td>
    if (key === 'source') return <td key={key} className={`${TD} text-gray-400 break-words`}>{e.source_sheet ?? e.source ?? '—'}</td>
    if (key === 'by') return <td key={key} className={`${TD} text-blue-500 break-words`}>{e.entered_by ?? '—'}</td>
    if (key === 'is_related_expense') return <td key={key} className={`${TD} text-gray-600 break-words`}>{e.is_related_expense ? '✓ Yes' : '✗ No'}</td>
    if (key === 'related_property') {
      const propName = relatedItems.find(p => p.id === e.related_to_property_id)?.name
      return <td key={key} className={`${TD} text-gray-600 break-words`}>{propName ?? '—'}</td>
    }
    if (key === 'related_reasons') return <td key={key} className={`${TD} text-gray-600 break-words text-[12px]`}>{e.related_expense_reasons ?? '—'}</td>
    if (key === 'property_status') return <td key={key} className={`${TD} text-gray-600 break-words text-[12px]`}>{e.property_status ?? '—'}</td>
    if (key === 'property_type') return <td key={key} className={`${TD} text-gray-600 break-words`}>{e.property_type ?? '—'}</td>
    if (key === 'availability') return <td key={key} className={`${TD} text-gray-600 break-words`}>{e.availability ? (e.availability === 'available' ? '✓ Available' : '✗ Away') : '—'}</td>
    if (key === 'working') return <td key={key} className={`${TD} text-gray-600 break-words`}>{e.working ? (e.working === 'working' ? '✓ Working' : '✗ Not Working') : '—'}</td>
    if (key === 'location') return <td key={key} className={`${TD} text-gray-600 break-words`}>{e.location ?? '—'}</td>
    if (key === 'reason') return <td key={key} className={`${TD} text-gray-600 break-words text-[12px]`}>{e.not_working_reason ?? e.not_available_reason ?? '—'}</td>
    return <td key={key} className={`${TD} text-gray-500`}>—</td>
  }

  const { compact, wrapRef, zoomFor } = useFitWidth()
  // On a phone the compact widths win over widths saved from an earlier drag.
  const wOf = (k: string) => compact ? (EXPENSES_COL_COMPACT[k] ?? 60) : colPrefs.getWidth(k, EXPENSES_COL_DEFAULTS[k] ?? 100)
  const dateWidth = wOf('date')
  const accountWidth = wOf('account')
  const amtWidth = wOf('amt')
  const tableWidth = dateWidth + accountWidth + amtWidth
    + visibleKeys.reduce((s, k) => s + wOf(k), 0)

  // Pulled out of the tbody's own .map so groupedRows (the By Account/By
  // Vendor views) can share this same row rendering across every group's
  // rows, all inside the ONE table/thead this component now always renders
  // -- rather than each group getting its own separate <ExpenseTable> (and
  // therefore its own repeated column header row).
  function renderRow(e: Expense, i: number) {
    return (
      <Fragment key={e.id}>
        <tr id={`expense-${e.id}`}
          onClick={() => { if (e.amount_hidden) return; if (editId === e.id) onCloseEdit(); else onEdit(e) }}
          className={`transition-colors text-[12px] font-bold leading-tight ${e.amount_hidden ? '' : 'cursor-pointer'} ${highlightId === e.id ? 'bg-yellow-100' : i % 2 === 1 ? 'bg-gray-50' : 'bg-white'} hover:bg-blue-50/60`}>
          <td className="pl-0 pr-1 py-0 sticky left-0 z-10 text-gray-600 break-words bg-inherit">{fmtShort(e.expense_date)}</td>
          {/* Display only -- expense_account/description stay separate
              columns in the database and in the edit form below; this
              just folds the description into what the frozen Account
              column shows, so the account reads as its own full name.
              hideAccount (the By Account grouped view, where every row's
              account already matches the group's own header) drops the
              now-redundant account name and shows just the description. */}
          <td className={`${TD} sticky z-10 text-gray-900 font-semibold break-words border-r bg-inherit`} style={{ left: dateWidth }}>
            {hideAccount ? (e.description ?? '—') : e.description ? `${e.expense_account} — ${e.description}` : e.expense_account}
          </td>
          <td className={`${TD} text-right font-bold text-gray-900`}>{e.amount_hidden ? '🔒 Hidden' : `₵${fmt(e.amount)}`}</td>
          {visibleKeys.map(k => bodyCellFor(k, e))}
        </tr>
        {editId === e.id && (
          <tr className="bg-blue-50/40">
            <td colSpan={3 + visibleKeys.length} className="px-3 py-3">
              <div className="grid grid-cols-2 gap-1 max-w-lg">
                <div>
                  <p className="text-[12px] text-gray-400 mb-0.5">Date</p>
                  <input type="date" value={form.expense_date}
                    onChange={ev => onFormChange({ ...form, expense_date: ev.target.value })} className={inputCls} />
                </div>
                <div>
                  <p className="text-[12px] text-gray-400 mb-0.5">Amount (₵)</p>
                  <input type="number" min="0" step="0.01" inputMode="decimal" value={form.amount}
                    onChange={ev => onFormChange({ ...form, amount: ev.target.value })} className={inputCls} />
                </div>
                <div className="col-span-2">
                  <div className="flex items-center justify-between mb-0.5">
                    <p className="text-[12px] text-gray-400">Account</p>
                    <button onClick={() => { onSetShowAccountsPanel(!showAccountsPanel); if (!showAccountsPanel) onFetchAccountsData() }}
                      className="text-[12px] text-blue-600 hover:text-blue-700 font-semibold">
                      {showAccountsPanel ? '✕ Hide' : '⚙ Manage'}
                    </button>
                  </div>
                  <select value={form.expense_account}
                    onChange={ev => onFormChange({ ...form, expense_account: ev.target.value })} className={inputCls}>
                    <option value="">Select…</option>
                    {accounts.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                  {showAccountsPanel && (
                    <div className="mt-2 p-2 bg-blue-50 rounded border border-blue-200 space-y-2">
                      {accountError && (
                        <div className="text-[12px] text-red-600 p-1 bg-red-50 rounded border border-red-200">
                          {accountError}
                        </div>
                      )}
                      <div>
                        <p className="text-[12px] text-gray-600 mb-1">New Account</p>
                        <div className="flex gap-1">
                          <input type="text" value={newAccountName} onChange={e => onSetNewAccountName(e.target.value)}
                            onKeyPress={ev => ev.key === 'Enter' && onCreateAccount()}
                            placeholder="Account name…" className="flex-1 text-[12px] px-1.5 py-1 border border-gray-200 rounded bg-white focus:ring-1 focus:ring-blue-400 outline-none" />
                          <button onClick={onCreateAccount} disabled={!newAccountName.trim() || accountSaving}
                            className="px-1.5 py-1 bg-green-600 text-white text-[12px] font-semibold rounded hover:bg-green-700 disabled:opacity-50">
                            Add
                          </button>
                        </div>
                      </div>
                      <div>
                        <p className="text-[12px] text-gray-600 mb-1">Manage Accounts</p>
                        <div className="space-y-1 max-h-40 overflow-y-auto">
                          {accountsData.length === 0 ? (
                            <p className="text-[12px] text-gray-400">No accounts</p>
                          ) : (
                            accountsData.map(acc => (
                              <div key={acc.id} className="flex items-center gap-1 p-1 bg-white rounded border border-gray-200 text-[12px]">
                                {editingAccountId === acc.id ? (
                                  <>
                                    <input type="text" value={editingAccountName} onChange={e => onSetEditingAccountName(e.target.value)}
                                      onKeyPress={ev => ev.key === 'Enter' && onRenameAccount()}
                                      className="flex-1 px-1 py-0.5 border border-blue-300 rounded text-[12px] bg-white outline-none" autoFocus />
                                    <button onClick={onRenameAccount} disabled={accountSaving}
                                      className="px-1 py-0.5 bg-green-600 text-white text-[12px] font-semibold rounded hover:bg-green-700 disabled:opacity-50">✓</button>
                                    <button onClick={() => { onSetEditingAccountId(null); onSetEditingAccountName('') }} disabled={accountSaving}
                                      className="px-1 py-0.5 bg-gray-300 text-gray-700 text-[12px] font-semibold rounded hover:bg-gray-400 disabled:opacity-50">✕</button>
                                  </>
                                ) : (
                                  <>
                                    <span className="flex-1 truncate">{acc.name}</span>
                                    <button onClick={() => { onSetEditingAccountId(acc.id); onSetEditingAccountName(acc.name); onSetAccountError(null) }}
                                      className="px-1 py-0.5 bg-blue-100 text-blue-700 text-[12px] hover:bg-blue-200 rounded">Rename</button>
                                    <button onClick={() => onDeleteAccount(acc.id)}
                                      className="px-1 py-0.5 bg-red-100 text-red-700 text-[12px] hover:bg-red-200 rounded">Delete</button>
                                  </>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-[12px] text-gray-400 mb-0.5">Description</p>
                  <input value={form.description}
                    onChange={ev => onFormChange({ ...form, description: ev.target.value })} className={inputCls} />
                </div>
                <div>
                  <p className="text-[12px] text-gray-400 mb-0.5">Vendor</p>
                  <input value={form.vendor_name}
                    onChange={ev => onFormChange({ ...form, vendor_name: ev.target.value })} className={inputCls} />
                </div>
                <div>
                  <p className="text-[12px] text-gray-400 mb-0.5">Type</p>
                  <input value={form.cf_expense_type}
                    onChange={ev => onFormChange({ ...form, cf_expense_type: ev.target.value })} className={inputCls} />
                </div>
              </div>
              <div className="mt-2">
                <p className="text-[12px] text-gray-400 mb-0.5">Property?</p>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input type="radio" name={`is-property-${e.id}`} checked={form.is_property === true}
                      onChange={() => onFormChange({ ...form, is_property: true })}
                      className="w-3 h-3 accent-blue-600" />
                    <span className="text-[12px] text-gray-700">Property</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input type="radio" name={`is-property-${e.id}`} checked={form.is_property === false}
                      onChange={() => onFormChange({ ...form, is_property: false })}
                      className="w-3 h-3 accent-blue-600" />
                    <span className="text-[12px] text-gray-700">Not a property</span>
                  </label>
                </div>
              </div>
              <div className="mt-2">
                <p className="text-[12px] text-gray-400 mb-0.5">Group</p>
                <select value={form.expense_group ?? ''} onChange={ev => onFormChange({ ...form, expense_group: ev.target.value || null })}
                  className={inputCls}>
                  <option value="">Select…</option>
                  {EXPENSE_GROUPS.map(g => <option key={g} value={g}>{g}</option>)}
                </select>
              </div>
              <div className="mt-2">
                <p className="text-[12px] text-gray-400 mb-0.5">Related to another property?</p>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input type="radio" name={`is-related-${e.id}`} checked={form.is_related_expense === false}
                      onChange={() => onFormChange({ ...form, is_related_expense: false, related_to_property_id: null, related_expense_reasons: null })}
                      className="w-3 h-3 accent-blue-600" />
                    <span className="text-[12px] text-gray-700">No</span>
                  </label>
                  <label className="flex items-center gap-1 cursor-pointer">
                    <input type="radio" name={`is-related-${e.id}`} checked={form.is_related_expense === true}
                      onChange={() => { onFormChange({ ...form, is_related_expense: true }); onFetchRelatedItems() }}
                      className="w-3 h-3 accent-blue-600" />
                    <span className="text-[12px] text-gray-700">Yes</span>
                  </label>
                </div>
              </div>
              {form.is_related_expense && (
                <div className="mt-2 space-y-2 p-2 bg-amber-50 rounded border border-amber-200">
                  <div>
                    <p className="text-[12px] text-gray-400 mb-0.5">Select the related property</p>
                    {relatedItemsLoading && (
                      <div className="text-[12px] text-amber-600 mb-1">Loading properties...</div>
                    )}
                    {relatedItemsError && (
                      <div className="text-[12px] text-red-600 mb-1 p-1 bg-red-50 rounded border border-red-200">
                        ⚠️ {relatedItemsError}
                      </div>
                    )}
                    <select value={form.related_to_property_id?.toString() ?? ''} onChange={ev => onFormChange({ ...form, related_to_property_id: ev.target.value ? parseInt(ev.target.value) : null })}
                      className={`${inputCls} text-[12px]`}>
                      <option value="">Choose a property…</option>
                      {relatedItems.length > 0 ? relatedItems.map(item => <option key={item.id} value={String(item.id)}>{item.name}</option>) : null}
                    </select>
                    {relatedItems.length > 0 && (
                      <div className="text-[12px] text-green-600 mt-1">✓ {relatedItems.length} properties available</div>
                    )}
                  </div>
                  <div>
                    <p className="text-[12px] text-gray-400 mb-0.5">Reason(s)</p>
                    <div className="space-y-1">
                      {RELATED_EXPENSE_REASONS.map(reason => {
                        const reasonsArray = form.related_expense_reasons
                          ? form.related_expense_reasons.split(',').map(r => r.trim())
                          : []
                        const isChecked = reasonsArray.includes(reason)
                        return (
                          <label key={reason} className="flex items-center gap-2 cursor-pointer">
                            <input type="checkbox" checked={isChecked}
                              onChange={ev => {
                                if (ev.target.checked) {
                                  const updated = reasonsArray.includes(reason) ? reasonsArray : [...reasonsArray, reason]
                                  onFormChange({ ...form, related_expense_reasons: updated.join(', ') })
                                } else {
                                  const updated = reasonsArray.filter(r => r !== reason)
                                  onFormChange({ ...form, related_expense_reasons: updated.length > 0 ? updated.join(', ') : null })
                                }
                              }}
                              className="w-3 h-3 accent-blue-600" />
                            <span className="text-[12px] text-gray-700">{reason}</span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )}
              {form.is_property && (
                <div className="mt-3 space-y-2 p-2 bg-blue-50 rounded border border-blue-200">
                  <div>
                    <p className="text-[12px] text-gray-400 mb-0.5">Property Group</p>
                    <select value={form.property_type ?? ''} onChange={ev => {
                      const newType = ev.target.value
                      onFormChange({ ...form, property_type: newType, related_item_id: null })
                      if (newType) onFetchItemsForType(newType)
                    }}
                      className={`${inputCls} text-[12px]`}>
                      <option value="">Select…</option>
                      {propertyTypesNow().map(type => <option key={type} value={type}>{type}</option>)}
                    </select>
                  </div>
                  {form.property_type && (
                    <div>
                      <p className="text-[12px] text-gray-400 mb-0.5">Related {form.property_type}</p>
                      <select value={form.related_item_id ?? ''} onChange={ev => onFormChange({ ...form, related_item_id: ev.target.value ? parseInt(ev.target.value) : null })}
                        className={`${inputCls} text-[12px]`}>
                        <option value="">Select a {form.property_type}…</option>
                        {(itemsByType[form.property_type] || []).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                      </select>
                    </div>
                  )}
                  <div>
                    <p className="text-[12px] text-gray-400 mb-0.5">Availability</p>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input type="radio" name={`availability-${e.id}`} checked={form.availability === 'available'}
                          onChange={() => onFormChange({ ...form, availability: 'available', working: null, location: null, not_working_reason: null, not_available_reason: null })}
                          className="w-3 h-3 accent-blue-600" />
                        <span className="text-[12px] text-gray-700">Available</span>
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input type="radio" name={`availability-${e.id}`} checked={form.availability === 'not_available'}
                          onChange={() => onFormChange({ ...form, availability: 'not_available', working: null, location: null, not_working_reason: null, not_available_reason: null })}
                          className="w-3 h-3 accent-blue-600" />
                        <span className="text-[12px] text-gray-700">Not Available</span>
                      </label>
                    </div>
                  </div>
                  {form.availability === 'available' && (
                    <>
                      <div>
                        <p className="text-[12px] text-gray-400 mb-0.5">Condition</p>
                        <div className="flex items-center gap-3">
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input type="radio" name={`working-${e.id}`} checked={form.working === 'working'}
                              onChange={() => onFormChange({ ...form, working: 'working', not_working_reason: null })}
                              className="w-3 h-3 accent-blue-600" />
                            <span className="text-[12px] text-gray-700">Working</span>
                          </label>
                          <label className="flex items-center gap-1 cursor-pointer">
                            <input type="radio" name={`working-${e.id}`} checked={form.working === 'not_working'}
                              onChange={() => onFormChange({ ...form, working: 'not_working' })}
                              className="w-3 h-3 accent-blue-600" />
                            <span className="text-[12px] text-gray-700">Not Working</span>
                          </label>
                        </div>
                      </div>
                      <div>
                        <p className="text-[12px] text-gray-400 mb-0.5">Location</p>
                        <select value={form.location ?? ''} onChange={ev => onFormChange({ ...form, location: ev.target.value })}
                          className={`${inputCls} text-[12px]`}>
                          <option value="">Select…</option>
                          {PROPERTY_LOCATIONS.map(loc => <option key={loc} value={loc}>{loc}</option>)}
                        </select>
                      </div>
                      {form.working === 'not_working' && (
                        <div>
                          <p className="text-[12px] text-gray-400 mb-0.5">Reason</p>
                          <select value={form.not_working_reason ?? ''} onChange={ev => onFormChange({ ...form, not_working_reason: ev.target.value })}
                            className={`${inputCls} text-[12px]`}>
                            <option value="">Select…</option>
                            {NOT_WORKING_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
                          </select>
                        </div>
                      )}
                    </>
                  )}
                  {form.availability === 'not_available' && (
                    <div>
                      <p className="text-[12px] text-gray-400 mb-0.5">Reason / Location</p>
                      <select value={form.not_available_reason ?? ''} onChange={ev => onFormChange({ ...form, not_available_reason: ev.target.value })}
                        className={`${inputCls} text-[12px]`}>
                        <option value="">Select…</option>
                        {NOT_AVAILABLE_REASONS.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              )}
              {saveError && (
                <div className="mt-2 p-2 bg-red-100 border border-red-300 rounded text-red-700 text-[12px]">
                  {saveError}
                </div>
              )}
              <div className="flex items-center gap-1 mt-2">
                <button onClick={onSaveEdit} disabled={saving}
                  className="bg-green-600 text-white text-[12px] font-bold rounded px-3 py-1 disabled:opacity-40">
                  {saving ? 'Saving…' : 'Save'}
                </button>
                <button onClick={onCloseEdit}
                  className="px-3 py-1 bg-gray-100 text-gray-600 text-[12px] font-semibold rounded">Cancel</button>
                <MigrateToBillButton expenseId={e.id} onMigrated={onMigrated} />
                {/* Delete lives here, inside Edit, rather than as its own
                    button on every row -- one extra tap discourages
                    accidental deletes. */}
                {confirmDeleteId === e.id ? (
                  <span className="ml-auto flex items-center gap-1">
                    <button onClick={() => onDeleteConfirm(e.id)} disabled={deleting}
                      className="px-3 py-1 bg-red-600 text-white text-[12px] font-bold rounded disabled:opacity-40">
                      {deleting ? 'Deleting…' : 'Yes, Delete'}
                    </button>
                    <button onClick={onDeleteCancel}
                      className="px-3 py-1 bg-gray-100 text-gray-600 text-[12px] font-semibold rounded">Cancel</button>
                  </span>
                ) : (
                  <button onClick={() => onDeleteStart(e.id)}
                    className="ml-auto px-3 py-1 bg-red-50 text-red-600 text-[12px] font-semibold rounded hover:bg-red-100">
                    Delete
                  </button>
                )}
              </div>
            </td>
          </tr>
        )}
      </Fragment>
    )
  }

  return (
    <div ref={wrapRef} className="bg-white border border-gray-200 rounded-xl overflow-x-auto">
    <table className="border-collapse text-[12px]" style={{ tableLayout: 'fixed', width: tableWidth, zoom: zoomFor(tableWidth) }}>
      <colgroup>
        <col style={{ width: dateWidth }} />
        <col style={{ width: accountWidth }} />
        <col style={{ width: amtWidth }} />
        {visibleKeys.map(k => <col key={k} style={{ width: wOf(k) }} />)}
      </colgroup>
      <thead className="sticky top-0 z-30">
        <tr className="bg-gray-50">
          <ResizableTh
            onResize={d => colPrefs.resizeWidth('date', d, EXPENSES_COL_DEFAULTS.date)}
            onReset={() => colPrefs.resetWidth('date')}
            className="sticky left-0 z-20 bg-gray-50"
            paddingClassName="pl-0 pr-1 py-0.5"
            wrapLabel
          >
            Date Bought
          </ResizableTh>
          {hideAccount ? (
            <ResizableTh
              onResize={d => colPrefs.resizeWidth('account', d, EXPENSES_COL_DEFAULTS.account)}
              onReset={() => colPrefs.resetWidth('account')}
              className="sticky z-20 bg-gray-50"
              style={{ left: dateWidth }}
              paddingClassName="px-1 py-0.5"
              wrapLabel
            >
              Description
            </ResizableTh>
          ) : (
            <FilterHeaderCell
              label="Account"
              options={accounts}
              value={accountFilter}
              onChange={onAccountFilter}
              onResize={d => colPrefs.resizeWidth('account', d, EXPENSES_COL_DEFAULTS.account)}
              onResetWidth={() => colPrefs.resetWidth('account')}
              sticky
              stickyLeftPx={dateWidth}
            />
          )}
          <ResizableTh align="right" wrapLabel paddingClassName="px-1 py-0.5" onResize={d => colPrefs.resizeWidth('amt', d, EXPENSES_COL_DEFAULTS.amt)} onReset={() => colPrefs.resetWidth('amt')}>Amt</ResizableTh>
          {visibleKeys.map((key, i) => headerCellFor(key, i === visibleKeys.length - 1))}
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-300">
        {groupedRows ? (() => { let left = shown; return groupedRows.flatMap(g => { if (left <= 0) return []; const part = g.rows.slice(0, left); left -= part.length; return [
          <tr key={`group-${g.label}`} className="bg-blue-600">
            <td colSpan={3 + visibleKeys.length} className="px-3 py-0.5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-white">{g.label}</p>
                <p className="text-[12px] text-blue-100">
                  {g.rows.length} record{g.rows.length !== 1 ? 's' : ''} · {g.rows.some(r => r.amount_hidden) ? '🔒 Hidden' : `₵${fmtTotal(g.rows)}`}
                </p>
              </div>
            </td>
          </tr>,
          ...part.map((e, i) => renderRow(e, i)),
        ] }) })() : rows.slice(0, shown).map((e, i) => renderRow(e, i))}
        {shown < total && <tr ref={sentinel}><td colSpan={3 + visibleKeys.length} className="py-3 text-center text-[12px] text-gray-400">Loading more…</td></tr>}
      </tbody>
    </table>
    </div>
  )
}

type ExpensesFlag = 'similar' | 'bundled' | 'no_vendor' | 'properties_no_location' | 'delivery_unresolved'

type Props = {
  search: string
  onFlagCountChange?: (n: number) => void
  // History, the four flag filters, groupBy, property filters, and colPrefs
  // all moved up to the parent's own header row (so every one of them
  // renders as part of one mutually-exclusive radio group there, replacing
  // the old embedded Laws & Tasks panel's `flags` list) -- same lift-up
  // treatment Sales/Bills already got. Optional (defaulting to no-ops/
  // local fallbacks below) for any bare embed with no header row of its
  // own to host these controls in.
  showHistory?: boolean
  setShowHistory?: (v: boolean | ((prev: boolean) => boolean)) => void
  activeFlag?: ExpensesFlag | null
  setActiveFlag?: (v: ExpensesFlag | null) => void
  // Reports the four flag counts back up so the parent's radio labels can
  // show live counts, same idea as Sales/Bills' globalFlags-driven counts
  // (these aren't in the shared /api/flags -- they're computed locally
  // from this component's own expenses list).
  onFlagCountsChange?: (counts: Record<ExpensesFlag, number>) => void
  groupBy?: 'none' | 'account' | 'vendor' | 'property_type' | 'related_property'
  setGroupBy?: (v: 'none' | 'account' | 'vendor' | 'property_type' | 'related_property' | ((prev: 'none' | 'account' | 'vendor' | 'property_type' | 'related_property') => 'none' | 'account' | 'vendor' | 'property_type' | 'related_property')) => void
  showProperties?: boolean
  setShowProperties?: (v: boolean) => void
  showNonProperties?: boolean
  setShowNonProperties?: (v: boolean) => void
  propertyAvailabilityFilter?: 'all' | 'available' | 'not_available'
  setPropertyAvailabilityFilter?: (v: 'all' | 'available' | 'not_available') => void
  propertyTypeFilter?: string | null
  setPropertyTypeFilter?: (v: string | null) => void
  // Reports the view-button counts (all/by-account/by-vendor/by-property-
  // type/by-related-property/property views) back up so the parent's radio
  // labels can show live counts.
  onViewCountsChange?: (counts: {
    all_expenses: number; by_account: number; by_vendor: number; by_property_type: number; by_related_property: number
    show_properties: number; show_non_properties: number
    prop_available: number; prop_not_available: number
    printers: number; computers: number
  }) => void
  colPrefs: ColumnPrefs<ColKey>
  showAccountsManager?: boolean
  setShowAccountsManager?: (v: boolean) => void
  // Account filter moved up so the parent's own toolbar can host a plain
  // <select> for it (alongside a Type filter driven by the already-lifted
  // propertyTypeFilter above) instead of it only being reachable by tapping
  // the Account column's own header dropdown. vendorFilter stays local --
  // only Account was asked for.
  accountFilter?: string | null
  setAccountFilter?: (v: string | null) => void
  // Reports the distinct account names back up so the parent's <select>
  // has real options, same idea as onViewCountsChange above.
  onAccountOptionsChange?: (options: string[]) => void
}

type PropTab = 'all' | 'available' | 'away'

export default function ExpensesTab({
  search, onFlagCountChange,
  showHistory = false, setShowHistory = () => {}, activeFlag = null, setActiveFlag = () => {}, onFlagCountsChange,
  groupBy = 'none', setGroupBy = () => {},
  showProperties = true, setShowProperties = () => {},
  showNonProperties = true, setShowNonProperties = () => {},
  propertyAvailabilityFilter = 'all', setPropertyAvailabilityFilter = () => {},
  propertyTypeFilter = null, setPropertyTypeFilter = () => {},
  onViewCountsChange,
  colPrefs,
  showAccountsManager = false, setShowAccountsManager = () => {},
  accountFilter = null, setAccountFilter = () => {},
  onAccountOptionsChange,
}: Props) {
  usePropertyTypes()   // the shop's list of property types (a shop setting)
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  // A phone shows the expenses as cards (see ExpenseCards); a larger screen keeps the table.
  const [phone, setPhone] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)')
    const on = () => setPhone(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const [highlightId, setHighlightId] = useState<number | null>(null)
  const [editId, setEditId] = useState<number | null>(null)
  const [form, setForm] = useState({ ...EMPTY_FORM })
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null)
  const [vendorFilter, setVendorFilter] = useState<string | null>(null)
  const [itemsByType, setItemsByType] = useState<Record<string, { id: number; name: string }[]>>({})
  const [relatedItems, setRelatedItems] = useState<Array<{ id: number; name: string }>>([])
  const [relatedItemsError, setRelatedItemsError] = useState<string | null>(null)
  const [relatedItemsLoading, setRelatedItemsLoading] = useState(false)
  const [accountsData, setAccountsData] = useState<Array<{ id: number; name: string }>>([])
  const [showAccountsPanel, setShowAccountsPanel] = useState(false)
  const [newAccountName, setNewAccountName] = useState('')
  const [editingAccountId, setEditingAccountId] = useState<number | null>(null)
  const [editingAccountName, setEditingAccountName] = useState('')
  const [accountError, setAccountError] = useState<string | null>(null)
  const [accountSaving, setAccountSaving] = useState(false)

  function loadExpenses() {
    fetch('/api/expenses')
      .then(async r => {
        const data = await r.json()
        if (!r.ok) {
          console.error('Expenses API error:', r.status, data)
          setError(typeof data?.error === 'string' ? data.error : `API error: ${r.status}`)
          setExpenses([])
          setLoading(false)
          return
        }
        setExpenses(Array.isArray(data) ? data : [])
        setError(null)
        setLoading(false)
      })
      .catch(err => {
        console.error('Expenses fetch failed:', err)
        setError(`Connection error: ${err instanceof Error ? err.message : String(err)}`)
        setExpenses([])
        setLoading(false)
      })
  }

  useEffect(() => {
    loadExpenses()
    fetchRelatedItems()
  }, [])
  usePolling(loadExpenses, 600000, editId === null)

  const accountOptions = useMemo(() =>
    Array.from(new Set(expenses.map(e => e.expense_account).filter(Boolean))).sort()
  , [expenses])
  const vendorOptions = useMemo(() =>
    Array.from(new Set(expenses.map(e => e.vendor_name).filter((v): v is string => !!v))).sort()
  , [expenses])

  useEffect(() => {
    onAccountOptionsChange?.(accountOptions)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountOptions, onAccountOptionsChange])

  // Account names close enough to each other (but not identical) that they
  // probably mean the same account entered two different ways.
  const similarAccountNames = useMemo(() => {
    const flagged = new Set<string>()
    for (let i = 0; i < accountOptions.length; i++) {
      for (let j = i + 1; j < accountOptions.length; j++) {
        const a = accountOptions[i], b = accountOptions[j]
        if (a.toLowerCase() === b.toLowerCase()) continue
        if (levenshtein(a.toLowerCase(), b.toLowerCase()) <= 2) { flagged.add(a); flagged.add(b) }
      }
    }
    return flagged
  }, [accountOptions])

  const flagCounts = useMemo(() => ({
    similar: expenses.filter(e => similarAccountNames.has(e.expense_account)).length,
    bundled: expenses.filter(e => looksBundled(e.description)).length,
    no_vendor: expenses.filter(e => !e.vendor_name).length,
    properties_no_location: expenses.filter(e => e.is_property && e.availability === 'available' && !e.location).length,
    delivery_unresolved: expenses.filter(e => looksLikeDelivery(e) && !e.is_related_expense).length,
  }), [expenses, similarAccountNames])

  const viewCounts = useMemo(() => ({
    all_expenses: expenses.length,
    by_account: expenses.length,
    by_vendor: expenses.length,
    // Grouping by property type only makes sense for property expenses
    // (non-properties have no property_type at all), so this counts just
    // those, same as show_properties -- not the full expenses.length like
    // by_account/by_vendor, which don't narrow anything.
    by_property_type: expenses.filter(e => e.is_property).length,
    // Same narrowing idea -- grouping by related property only makes sense
    // for expenses actually marked as related to one.
    by_related_property: expenses.filter(e => e.is_related_expense && e.related_to_property_id != null).length,
    show_properties: expenses.filter(e => e.is_property).length,
    show_non_properties: expenses.filter(e => !e.is_property).length,
    prop_available: expenses.filter(e => e.is_property && e.availability === 'available').length,
    prop_not_available: expenses.filter(e => e.is_property && e.availability === 'not_available').length,
    printers: expenses.filter(e => e.is_property && e.property_type === 'Printer').length,
    computers: expenses.filter(e => e.is_property && e.property_type === 'Computer').length,
  }), [expenses])

  // Reports this page's own flag total up to item/page.tsx's pane badge --
  // these are local to Expenses (never went through the centralized
  // violations system other pages' pane badges read from), so the count on
  // the Expenses pane row never showed them until this existed.
  useEffect(() => {
    onFlagCountChange?.(flagCounts.similar + flagCounts.bundled + flagCounts.no_vendor + flagCounts.properties_no_location + flagCounts.delivery_unresolved)
    onFlagCountsChange?.(flagCounts)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flagCounts, onFlagCountChange])

  // Reports the nine view-button counts up so item/page.tsx's radio labels
  // can show live counts, same idea as flagCounts above.
  useEffect(() => {
    onViewCountsChange?.(viewCounts)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewCounts, onViewCountsChange])

  // activeFlag/showHistory/groupBy/property filters are all now selected
  // from the parent's own mutually-exclusive radio row -- whenever the
  // active view changes, clear this component's own local account/vendor
  // column-filter dropdowns the same way picking a new view used to reset
  // them when this was all one local click handler.
  useEffect(() => {
    setAccountFilter(null)
    setVendorFilter(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFlag, showHistory, groupBy, showProperties, showNonProperties, propertyAvailabilityFilter, propertyTypeFilter])

  const filtered = useMemo(() => {
    let list = expenses
    if (activeFlag === 'similar') list = list.filter(e => similarAccountNames.has(e.expense_account))
    else if (activeFlag === 'bundled') list = list.filter(e => looksBundled(e.description))
    else if (activeFlag === 'no_vendor') list = list.filter(e => !e.vendor_name)
    else if (activeFlag === 'properties_no_location') list = list.filter(e => e.is_property && e.availability === 'available' && !e.location)
    else if (activeFlag === 'delivery_unresolved') list = list.filter(e => looksLikeDelivery(e) && !e.is_related_expense)
    if (accountFilter) list = list.filter(e => e.expense_account === accountFilter)
    if (vendorFilter)  list = list.filter(e => e.vendor_name === vendorFilter)
    if (!showProperties || !showNonProperties) {
      list = list.filter(e => e.is_property ? showProperties : showNonProperties)
    }
    if (propertyAvailabilityFilter === 'available') list = list.filter(e => e.is_property && e.availability === 'available')
    else if (propertyAvailabilityFilter === 'not_available') list = list.filter(e => e.is_property && e.availability === 'not_available')
    if (propertyTypeFilter) list = list.filter(e => e.is_property && e.property_type === propertyTypeFilter)
    const q = search.toLowerCase()
    if (!q) return list
    return list.filter(e =>
      e.expense_account.toLowerCase().includes(q) ||
      (e.description ?? '').toLowerCase().includes(q)
    )
  }, [expenses, search, accountFilter, vendorFilter, showProperties, showNonProperties, propertyAvailabilityFilter, propertyTypeFilter, activeFlag, similarAccountNames])

  const grouped = useMemo(() => {
    if (groupBy === 'none') return []
    const map = new Map<string, Expense[]>()
    for (const e of filtered) {
      // By Related Property only makes sense for expenses actually marked
      // related to one -- skip the rest rather than lumping them into a
      // meaningless "not related" bucket.
      if (groupBy === 'related_property' && !(e.is_related_expense && e.related_to_property_id != null)) continue
      const key = groupBy === 'account' ? (e.expense_account || 'Uncategorised')
        : groupBy === 'vendor' ? (e.vendor_name || 'No Vendor')
        : groupBy === 'property_type' ? (e.property_type || 'Uncategorised')
        : (relatedItems.find(p => p.id === e.related_to_property_id)?.name || 'Unknown Property')
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(e)
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]))
  }, [filtered, groupBy, relatedItems])

  const properties = useMemo(() => expenses.filter(e => e.is_property), [expenses])
  const propertiesWithoutLocation = useMemo(() =>
    properties.filter(p => p.availability === 'available' && !p.location),
    [properties]
  )

  async function fetchItemsForType(propType: string) {
    if (!propType || !itemsByType[propType]) {
      try {
        const res = await fetch(`/api/items/by-type?type=${encodeURIComponent(propType)}`)
        if (res.ok) {
          const items = await res.json()
          setItemsByType(prev => ({ ...prev, [propType]: items }))
        }
      } catch (e) {
        console.error('Failed to fetch items for type:', e)
      }
    }
  }

  async function fetchRelatedItems() {
    if (relatedItems.length === 0) {
      setRelatedItemsLoading(true)
      setRelatedItemsError(null)
      try {
        const res = await fetch('/api/properties?minimal=1')
        if (res.ok) {
          const properties = await res.json()
          setRelatedItems(properties)
          if (properties.length === 0) {
            setRelatedItemsError('No properties found in database')
          }
        } else {
          const error = await res.text()
          setRelatedItemsError(`Error ${res.status}: ${error || res.statusText}`)
        }
      } catch (e) {
        setRelatedItemsError(`Connection error: ${e instanceof Error ? e.message : String(e)}`)
      } finally {
        setRelatedItemsLoading(false)
      }
    }
  }

  async function fetchAccountsData() {
    try {
      const res = await fetch('/api/accounts')
      if (res.ok) {
        const data = await res.json()
        setAccountsData(data)
      }
    } catch (e) {
      console.error('Failed to fetch accounts:', e)
    }
  }

  async function handleCreateAccount(formData: typeof EMPTY_FORM, updateForm: (f: typeof EMPTY_FORM) => void) {
    if (!newAccountName.trim()) {
      setAccountError('Account name cannot be empty')
      return
    }
    setAccountSaving(true)
    setAccountError(null)
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newAccountName.trim() }),
      })
      if (res.ok) {
        const account = await res.json()
        setAccountsData(prev => [...prev, account].sort((a, b) => a.name.localeCompare(b.name)))
        setNewAccountName('')
        updateForm({ ...formData, expense_account: account.name })
      } else {
        const data = await res.json()
        setAccountError(data.error || 'Failed to create account')
      }
    } catch (e) {
      setAccountError(`Error: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setAccountSaving(false)
    }
  }

  async function handleRenameAccount(formData: typeof EMPTY_FORM, updateForm: (f: typeof EMPTY_FORM) => void) {
    if (!editingAccountId || !editingAccountName.trim()) {
      setAccountError('Account name cannot be empty')
      return
    }
    setAccountSaving(true)
    setAccountError(null)
    try {
      const res = await fetch(`/api/accounts/${editingAccountId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editingAccountName.trim() }),
      })
      if (res.ok) {
        const updated = await res.json()
        setAccountsData(prev => prev.map(a => a.id === editingAccountId ? updated : a).sort((a, b) => a.name.localeCompare(b.name)))
        if (formData.expense_account === accountsData.find(a => a.id === editingAccountId)?.name) {
          updateForm({ ...formData, expense_account: updated.name })
        }
        setEditingAccountId(null)
        setEditingAccountName('')
      } else {
        const data = await res.json()
        setAccountError(data.error || 'Failed to rename account')
      }
    } catch (e) {
      setAccountError(`Error: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setAccountSaving(false)
    }
  }

  async function handleDeleteAccount(id: number) {
    if (!confirm('Delete this account?')) return
    setAccountSaving(true)
    setAccountError(null)
    try {
      const res = await fetch(`/api/accounts/${id}`, { method: 'DELETE' })
      if (res.ok) {
        setAccountsData(prev => prev.filter(a => a.id !== id))
      } else {
        const data = await res.json()
        setAccountError(data.error || 'Failed to delete account')
      }
    } catch (e) {
      setAccountError(`Error: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setAccountSaving(false)
    }
  }

  function openEdit(e: Expense) {
    if (e.amount_hidden) return
    setForm({
      expense_date: e.expense_date?.slice(0, 10) ?? '',
      expense_account: e.expense_account,
      description: e.description ?? '',
      vendor_name: e.vendor_name ?? '',
      amount: e.amount != null ? parseFloat(e.amount).toString() : '',
      cf_expense_type: e.cf_expense_type ?? '',
      is_property: e.is_property,
      property_type: e.property_type ?? null,
      related_item_id: e.related_item_id ?? null,
      expense_group: e.expense_group ?? null,
      availability: e.availability ?? null,
      working: e.working ?? null,
      location: e.location ?? null,
      not_working_reason: e.not_working_reason ?? null,
      not_available_reason: e.not_available_reason ?? null,
      is_related_expense: e.is_related_expense ?? false,
      related_to_property_id: e.related_to_property_id ?? null,
      related_expense_reasons: e.related_expense_reasons ?? null,
    })
    if (e.property_type) {
      fetchItemsForType(e.property_type)
    }
    setEditId(e.id)
    setConfirmDeleteId(null)
  }

  async function saveEdit() {
    if (!editId) return
    setSaving(true)
    setSaveError(null)
    const body = {
      expense_date: form.expense_date || undefined,
      expense_account: form.expense_account,
      description: form.description || null,
      vendor_name: form.vendor_name || null,
      amount: parseFloat(form.amount),
      cf_expense_type: form.cf_expense_type || null,
      is_property: form.is_property,
      propertyType: form.property_type || null,
      relatedItemId: form.related_item_id || null,
      expense_group: form.expense_group || null,
      availability: form.availability || null,
      working: form.working || null,
      location: form.location || null,
      notWorkingReason: form.not_working_reason || null,
      notAvailableReason: form.not_available_reason || null,
      is_related_expense: form.is_related_expense || false,
      related_to_property_id: form.related_to_property_id || null,
      related_expense_reasons: form.related_expense_reasons || null,
    }
    console.log('Saving expense:', body)
    const res = await fetch(`/api/expenses/${editId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    setSaving(false)
    console.log('Save response status:', res.status)
    if (res.ok) {
      const updated: Expense = await res.json()
      console.log('Updated expense:', updated)
      setExpenses(prev => prev.map(e => e.id === editId ? { ...e, ...updated } : e))
      setEditId(null)
      setSaveError(null)
    } else {
      const error = await res.text()
      console.error('Save error:', error)
      setSaveError(`Save failed: ${res.status} ${error || res.statusText}`)
    }
  }

  async function deleteExpense(id: number) {
    setDeleting(true)
    const res = await fetch(`/api/expenses/${id}`, { method: 'DELETE' })
    setDeleting(false)
    if (res.ok) {
      setExpenses(prev => prev.filter(e => e.id !== id))
      setConfirmDeleteId(null)
      setEditId(null)
    }
  }

  // The migrate API already deletes the expenses row server-side -- this
  // just drops it from local state, same shape as a successful delete.
  function migrateExpense(id: number) {
    setExpenses(prev => prev.filter(e => e.id !== id))
    setConfirmDeleteId(null)
    setEditId(null)
  }

  const tableProps = {
    highlightId, editId, confirmDeleteId, deleting, saving, form, saveError,
    onEdit: openEdit,
    onCloseEdit: () => { setEditId(null); setConfirmDeleteId(null); setSaveError(null) },
    onFormChange: setForm,
    onSaveEdit: saveEdit,
    onDeleteStart: (id: number) => setConfirmDeleteId(id),
    onDeleteConfirm: deleteExpense,
    onDeleteCancel: () => setConfirmDeleteId(null),
    onMigrated: migrateExpense,
    colPrefs,
    accounts: accountOptions,
    vendors: vendorOptions,
    accountFilter,
    vendorFilter,
    onAccountFilter: setAccountFilter,
    onVendorFilter: setVendorFilter,
    itemsByType,
    onFetchItemsForType: fetchItemsForType,
    relatedItems,
    onFetchRelatedItems: fetchRelatedItems,
    relatedItemsLoading,
    relatedItemsError,
    accountsData,
    showAccountsPanel,
    newAccountName,
    editingAccountId,
    editingAccountName,
    accountError,
    accountSaving,
    onSetShowAccountsPanel: setShowAccountsPanel,
    onSetNewAccountName: setNewAccountName,
    onSetEditingAccountId: setEditingAccountId,
    onSetEditingAccountName: setEditingAccountName,
    onSetAccountError: setAccountError,
    onFetchAccountsData: fetchAccountsData,
    onCreateAccount: () => handleCreateAccount(form, setForm),
    onRenameAccount: () => handleRenameAccount(form, setForm),
    onDeleteAccount: handleDeleteAccount,
  }

  if (loading) return <div className="py-20 text-center text-gray-400 text-xs">Loading…</div>

  if (error) return (
    <div className="p-4 m-4 bg-red-50 border border-red-200 rounded-lg">
      <p className="text-sm font-semibold text-red-900 mb-2">Unable to Load Expenses</p>
      <p className="text-xs text-red-700 font-mono bg-red-100 p-2 rounded mb-2">{error}</p>
      <button onClick={() => { setError(null); setLoading(true); loadExpenses() }}
        className="px-3 py-1 text-xs font-semibold bg-red-600 text-white rounded hover:bg-red-700">
        Retry
      </button>
    </div>
  )

  return (
    <div className="flex flex-col h-full min-h-0">
      {showHistory && <HistoryPanel keywords={['expense']} onEntryClick={log => {
        // "added expense": "account · ₵200 on 2024-01-15"
        const dateMatch = log.details?.match(/on (\d{4}-\d{2}-\d{2})/)
        const accountMatch = log.details?.match(/^(.+?) ·/)
        const date = dateMatch?.[1]
        const account = accountMatch?.[1]
        const target = expenses.find(e =>
          (date ? e.expense_date?.startsWith(date) : true) &&
          (account ? e.expense_account === account : true)
        )
        setShowHistory(false)
        if (target) {
          setHighlightId(target.id)
          setTimeout(() => {
            document.getElementById(`expense-${target.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }, 50)
        }
      }} />}

      {showAccountsManager && (
        <AccountsManager
          onClose={() => setShowAccountsManager(false)}
          onAccountCreated={loadExpenses}
        />
      )}

      {!showHistory && <div className="flex-1 overflow-y-auto min-h-0 pt-2 pr-2 pb-2 flex flex-col">
        {phone ? (
          <ExpenseCards rows={filtered} groups={groupBy !== 'none' ? grouped.map(([label, rows]) => ({ label, rows })) : undefined} highlightId={highlightId}
            onOpen={id => { const e = expenses.find(x => x.id === id); if (e) openEdit(e) }} />
        ) : groupBy !== 'none' ? (
          grouped.length === 0
            ? <p className="text-xs text-gray-400 text-center py-10">No expenses</p>
            // One shared table (one header row) for the whole grouped
            // listing -- each group gets its own spanning label+total row
            // ahead of its own rows, instead of a separate <ExpenseTable>
            // (and therefore a separate, repeated header row) per group.
            : <ExpenseTable groupedRows={grouped.map(([label, rows]) => ({ label, rows }))} {...tableProps}
                hideAccount={groupBy === 'account'}
                hideVendor={groupBy === 'vendor'}
                hidePropertyType={groupBy === 'property_type'}
                hideRelatedProperty={groupBy === 'related_property'}
                hidePropertyColumns={!showProperties && showNonProperties} />
        ) : (
          <>
            <ExpenseTable rows={filtered} {...tableProps} hidePropertyColumns={!showProperties && showNonProperties} />
            {filtered.length === 0 && <p className="text-xs text-gray-400 text-center py-10">No expenses</p>}
          </>
        )}
      </div>}
      {/* Phone: tapping a card opens that expense's own edit form (the table's, for one row) full screen. */}
      {phone && editId != null && (() => {
        const e = expenses.find(x => x.id === editId)
        return e ? (
          <div className="fixed inset-0 z-[70] flex flex-col bg-white">
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2">
              <p className="min-w-0 truncate text-[15px] font-bold text-[#14213D]">Edit expense</p>
              <button type="button" onClick={tableProps.onCloseEdit} className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-bold text-gray-700">Close</button>
            </div>
            <div className="expense-sheet min-h-0 flex-1 overflow-auto p-3"><ExpenseTable rows={[e]} {...tableProps} /></div>
          </div>
        ) : null
      })()}
    </div>
  )
}
