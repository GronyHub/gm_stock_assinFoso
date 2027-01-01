'use client'
import { useMemo, useState } from 'react'
import { dropJson, useJson } from '../item/_hub/HubListKit'
import ExpenseHistory from '../item/_hub/ExpenseHistory'
import SplitParts from './SplitParts'

// One short form for adding an expense or changing one: amount, account (an existing one, or a new one), what it was for, who was paid, the date,
// and (only for equipment) its kind, whether it is available, and where it is kept.
export const PROPERTY_TYPES = ['Printer', 'Computer', 'Banners', 'Seating', 'Tables', 'Lamination']
export type ExpenseRow = {
  id: number; expense_date: string; expense_account: string; description: string | null; vendor_name: string | null; amount: string | number | null
  is_property?: boolean; property_type?: string | null; availability?: string | null; location?: string | null; is_related_expense?: boolean
  expense_group?: string | null; cf_expense_type?: string | null; property_status?: string | null; working?: string | null; not_working_reason?: string | null; not_available_reason?: string | null
  related_to_property_id?: number | null; related_expense_reasons?: string | null; related_group?: string | null; entered_by?: string | null; source?: string | null; source_sheet?: string | null
}
const NEW = '__new__'
const box = 'w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-base text-gray-900 placeholder-gray-400 outline-none focus:ring-2 focus:ring-blue-400'
const lab = 'mb-1 block text-sm font-semibold text-gray-700'

export default function ExpenseForm({ expense, template, onSaved, onCancel, onRepeat }: { expense?: ExpenseRow; template?: Partial<ExpenseRow> & { expense_account: string }; onSaved: () => void; onCancel?: () => void; onRepeat?: () => void }) {
  const editing = !!expense
  const base = expense ?? template   // a new expense can start from an earlier one (same account, description, paid to and amount); the date is today
  const { data: past } = useJson<ExpenseRow[]>('/api/expenses', [])
  const { data: props } = useJson<{ id: number; name: string; account?: string | null; acquired_date?: string | null }[]>('/api/properties?minimal=1', [])
  // The related property, grouped by its account; each name shows its date, so two with the same name can be told apart.
  const propGroups = useMemo(() => { const m = new Map<string, { id: number; label: string }[]>(); for (const pr of Array.isArray(props) ? props : []) { const a = pr.account?.trim() || '(no account)'; const d = pr.acquired_date ? new Date(String(pr.acquired_date).slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' }) : 'no date'; m.set(a, [...(m.get(a) ?? []), { id: pr.id, label: `${pr.name} · ${d}` }]) } return Array.from(m.entries()).sort((x, y) => x[0].localeCompare(y[0])) }, [props])
  // The accounts already in use (most used first) and the vendors already paid, so nothing has to be typed twice.
  const { accounts, vendors, groups, types } = useMemo(() => {
    const a = new Map<string, number>(), v = new Map<string, number>(), g = new Map<string, number>(), t = new Map<string, number>()
    for (const e of Array.isArray(past) ? past : []) {
      if (e.expense_account) a.set(e.expense_account, (a.get(e.expense_account) ?? 0) + 1)
      if (e.vendor_name) v.set(e.vendor_name, (v.get(e.vendor_name) ?? 0) + 1)
      if (e.expense_group) g.set(e.expense_group, (g.get(e.expense_group) ?? 0) + 1)
      if (e.cf_expense_type) t.set(e.cf_expense_type, (t.get(e.cf_expense_type) ?? 0) + 1)
    }
    const top = (m: Map<string, number>) => Array.from(m.entries()).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([k]) => k)
    return { accounts: Array.from(a.keys()).sort((x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' })), vendors: top(v), groups: top(g), types: top(t) }
  }, [past])
  const [amount, setAmount] = useState(base?.amount != null && base.amount !== '' ? String(Number(base.amount)) : '')
  const [pick, setPick] = useState(base?.expense_account ?? '')
  const [newAccount, setNewAccount] = useState('')
  const [description, setDescription] = useState(base?.description ?? '')
  const [vendor, setVendor] = useState(base?.vendor_name ?? '')
  const [date, setDate] = useState(expense ? String(expense.expense_date).slice(0, 10) : new Date().toISOString().slice(0, 10))
  const [isProp, setIsProp] = useState(!!expense?.is_property)
  const { data: shopSet } = useJson<{ propertiesSeparate?: boolean; data?: { propertiesSeparate?: boolean } }>('/api/shop-settings', {})
  const separate = (shopSet?.propertiesSeparate ?? shopSet?.data?.propertiesSeparate ?? true) && !expense?.is_property   // properties are entered on the Properties page
  const [related, setRelated] = useState(!!expense?.is_related_expense)
  const [relProp, setRelProp] = useState(expense?.related_to_property_id != null ? String(expense.related_to_property_id) : '')
  const [relWhy, setRelWhy] = useState(expense?.related_expense_reasons ?? '')
  const [relGroup, setRelGroup] = useState(expense?.related_group ?? '')   // the group a related expense belongs to (required)
  const [group, setGroup] = useState(expense?.expense_group ?? '')
  const [newGroup, setNewGroup] = useState('')
  const [expType, setExpType] = useState(expense?.cf_expense_type ?? '')
  const [saving, setSaving] = useState(false)
  // Split: an ordinary expense in several parts, each with its own description, amount and account.
  const [splitOn, setSplitOn] = useState(false)
  const [error, setError] = useState('')
  const account = (pick === NEW ? newAccount : pick).trim()
  // A new expense needs what it was for. An old one may not have it (a property converted from its record can be saved without).
  const ready = !!amount && Number(amount) > 0 && !!account && (!!expense || !!description.trim()) && (!related || !relProp || !!relGroup.trim())
  // The groups already used for this property, so a repeat is picked rather than typed again.
  const groupsForProp = useMemo(() => { const set = new Set<string>(); for (const e of Array.isArray(past) ? past : []) if (relProp && Number(e.related_to_property_id) === Number(relProp) && e.related_group) set.add(e.related_group); return Array.from(set).sort((x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' })) }, [past, relProp])
  // An account that exists on this expense but not in the list yet (the list is still loading) must still be selectable.
  // A property is kept under a property account (the account it is paid from, Accounts on Properties). Ticking Property shows only those.
  const { data: propAccRaw } = useJson<{ accounts?: { name: string; properties: number }[]; listed?: string[] }>('/api/property-accounts', {})
  const propAccounts = useMemo(() => Array.from(new Set([...(propAccRaw?.accounts ?? []).filter(a => a.properties > 0).map(a => a.name), ...(propAccRaw?.listed ?? [])])).sort((x, y) => x.localeCompare(y)), [propAccRaw])
  const accountOptions = isProp ? propAccounts : accounts.includes(pick) || !pick || pick === NEW ? accounts : [pick, ...accounts]

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!ready) return
    setSaving(true); setError('')
    try {
      const groupName = (group === NEW ? newGroup : group).trim()
      const fields = {
        expense_date: date, expense_account: account, description: description.trim(), vendor_name: vendor.trim() || null, amount: Number(amount),
        expense_group: groupName || null, cf_expense_type: expType.trim() || null,
        is_related_expense: related, related_to_property_id: related && relProp ? Number(relProp) : null, related_expense_reasons: related ? relWhy.trim() || null : null, related_group: related && relProp ? (relGroup.trim() || null) : null,
      }
      // Only whether it is a property. Its kind, status, availability and place are kept on the Properties page.
      const propFields = { is_property: isProp }
      let id = expense?.id
      if (!editing) {
        const res = await fetch('/api/expenses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) })
        const d = await res.json().catch(() => ({}))
        if (!res.ok) { setSaving(false); setError(d.error || 'Could not save the expense. Please try again.'); return }
        id = d?.id
        // Equipment is recorded with a second step (the same one an edit uses).
        if (isProp && id) {
          const r2 = await fetch(`/api/expenses/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...fields, ...propFields }) })
          if (!r2.ok) { setSaving(false); setError('The expense was saved, but it could not be marked as a property. Open it and tick Property again.'); dropJson('/api/expenses'); return }
        }
      } else {
        const res = await fetch(`/api/expenses/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...fields, ...propFields }) })
        const d = await res.json().catch(() => ({}))
        if (!res.ok) { setSaving(false); setError(d.error || 'Could not save the changes. Please try again.'); return }
      }
      dropJson('/api/expenses')
      setSaving(false); onSaved()
    } catch {
      setSaving(false); setError('Network error: could not reach the server. Please try again.')
    }
  }
  async function remove() {
    if (!expense || !window.confirm('Delete this expense? This cannot be undone.')) return
    setSaving(true); setError('')
    const res = await fetch(`/api/expenses/${expense.id}`, { method: 'DELETE' })
    const d = await res.json().catch(() => ({}))
    setSaving(false)
    if (!res.ok) { setError(d.error || 'Could not delete it.'); return }
    dropJson('/api/expenses'); onSaved()
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold">{editing ? 'Expense' : template ? `New ${template.expense_account}` : 'New expense'}</h2>
        {onCancel && <button type="button" onClick={onCancel} className="rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-semibold text-gray-700">{editing ? 'Close' : 'Cancel'}</button>}
      </div>
      {template && !editing && <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-900">Started from the latest {template.expense_account} expense{template.expense_date ? ` (${String(template.expense_date).slice(0, 10)})` : ''}. Change the amount or anything else, then save.</p>}
      {editing && onRepeat && <button type="button" onClick={onRepeat} className="w-full rounded-xl bg-sky-100 py-3 text-base font-semibold text-sky-900">＋ Repeat this as a new expense (today)</button>}
      <div>
        <label className={lab} htmlFor="ef-amount">Amount (₵)</label>
        <input id="ef-amount" type="number" min="0" step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" className={`${box} text-xl font-bold`} />
      </div>
      <div>
        <label className={lab} htmlFor="ef-account">{isProp ? 'Property account (the property goes under it)' : 'Account'}</label>
        <input id="ef-account" list="ef-account-list" value={pick === NEW ? newAccount : pick} onChange={e => setPick(e.target.value)} autoComplete="off" placeholder={isProp ? 'Type or pick a property account…' : 'Type or pick an account…'} className={box} />
        <datalist id="ef-account-list">{[...accountOptions].sort((x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' })).map(a => <option key={a} value={a} />)}</datalist>
      </div>
      <div>
        <label className={lab} htmlFor="ef-desc">What was it for?</label>
        <input id="ef-desc" value={description} onChange={e => setDescription(e.target.value)} placeholder="For example: toner for the large printer" className={box} />
      </div>
      <div>
        <label className={lab} htmlFor="ef-vendor">Paid to <span className="font-normal text-gray-400">(optional)</span></label>
        <input id="ef-vendor" list="ef-vendors" value={vendor} onChange={e => setVendor(e.target.value)} placeholder="Pick a past vendor or type a name" className={box} />
        <datalist id="ef-vendors">{vendors.slice(0, 60).map(v => <option key={v} value={v} />)}</datalist>
      </div>
      <div>
        <label className={lab} htmlFor="ef-date">Date</label>
        <input id="ef-date" type="date" value={date} onChange={e => setDate(e.target.value)} className={box} />
      </div>
      <label className="flex items-center gap-3 rounded-xl bg-gray-50 p-3 text-base font-semibold text-gray-800">
        <input type="checkbox" checked={isProp} onChange={e => setIsProp(e.target.checked)} className="h-5 w-5" />
        <span>Property: this bought equipment the shop keeps<span className="block text-[12px] font-normal text-gray-500">Tick it to move this expense to Properties. Its kind, state and place are set there.</span></span>
      </label>
      <div className="space-y-2 rounded-xl bg-gray-50 p-3">
        <label className="flex items-center gap-3 text-base font-semibold text-gray-800">
          <input type="checkbox" checked={related} onChange={e => setRelated(e.target.checked)} className="h-5 w-5" />
          Related: a delivery or cost that belongs to a property
        </label>
        {related && (<>
          <select value={relProp} onChange={e => setRelProp(e.target.value)} aria-label="Related property" className={box}>
            <option value="">Which property?</option>
            {propGroups.map(([a, items]) => <optgroup key={a} label={a}>{items.map(it => <option key={it.id} value={String(it.id)}>{it.label}</option>)}</optgroup>)}
          </select>
          <input list="ef-groups" value={relGroup} onChange={e => setRelGroup(e.target.value)} placeholder="Group (required): pick one or type a new one" className={box} />
          <datalist id="ef-groups">{groupsForProp.map(g => <option key={g} value={g} />)}</datalist>
          <input value={relWhy} onChange={e => setRelWhy(e.target.value)} placeholder="Why is it related?" className={box} />
        </>)}
      </div>
      {editing && expense && !isProp && (
        <div>
          {!splitOn
            ? <button type="button" onClick={() => setSplitOn(true)} className="w-full rounded-xl bg-white py-2.5 text-base font-semibold text-gray-800 ring-1 ring-gray-300">Split this into parts</button>
            : <SplitParts expenseId={expense.id} amount={expense.amount} description={description} account={pick} onDone={() => { setSplitOn(false); dropJson('/api/expenses'); onSaved() }} onCancel={() => setSplitOn(false)} />}
        </div>
      )}
      {editing && expense && <ExpenseHistory expenseId={expense.id} />}
      {editing && expense && (expense.entered_by || expense.source_sheet || expense.source) && (
        <p className="text-center text-xs text-gray-500">Entered by {expense.entered_by || 'unknown'} · source {expense.source_sheet ?? expense.source ?? 'app'}</p>
      )}
      {error && <p className="text-center text-sm font-medium text-red-600">{error}</p>}
      {!ready && !saving && <p className="text-center text-sm font-semibold text-red-600">To save, fill in: {[!(Number(amount) > 0) && 'amount', !account && 'account', !expense && !description.trim() && 'what it was for', related && relProp && !relGroup.trim() && 'group'].filter(Boolean).join(', ')}</p>}
      <button type="submit" disabled={!ready || saving} className="w-full rounded-xl bg-purple-600 py-4 text-base font-semibold text-white transition active:bg-purple-700 disabled:opacity-40">
        {saving ? 'Saving…' : editing ? 'Save changes' : 'Save expense'}
      </button>
      {editing && <button type="button" disabled={saving} onClick={() => void remove()} className="w-full rounded-xl bg-red-50 py-3 text-base font-semibold text-red-700 disabled:opacity-40">Delete this expense</button>}
    </form>
  )
}
