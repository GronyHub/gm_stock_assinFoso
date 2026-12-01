'use client'
import { useMemo, useState } from 'react'
import { dropJson, useJson } from '../item/_hub/HubListKit'

// One short form for adding an expense or changing one: amount, account (an existing one, or a new one), what it was for, who was paid, the date,
// and (only for equipment) its kind, whether it is available, and where it is kept.
export const PROPERTY_TYPES = ['Printer', 'Computer', 'Banners', 'Seating', 'Tables', 'Lamination']
export type ExpenseRow = {
  id: number; expense_date: string; expense_account: string; description: string | null; vendor_name: string | null; amount: string | number | null
  is_property?: boolean; property_type?: string | null; availability?: string | null; location?: string | null; is_related_expense?: boolean
}
const NEW = '__new__'
const box = 'w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-base text-gray-900 placeholder-gray-400 outline-none focus:ring-2 focus:ring-blue-400'
const lab = 'mb-1 block text-sm font-semibold text-gray-700'

export default function ExpenseForm({ expense, template, onSaved, onCancel, onRepeat }: { expense?: ExpenseRow; template?: Partial<ExpenseRow> & { expense_account: string }; onSaved: () => void; onCancel?: () => void; onRepeat?: () => void }) {
  const editing = !!expense
  const base = expense ?? template   // a new expense can start from an earlier one (same account, description, paid to and amount); the date is today
  const { data: past } = useJson<ExpenseRow[]>('/api/expenses', [])
  // The accounts already in use (most used first) and the vendors already paid, so nothing has to be typed twice.
  const { accounts, vendors } = useMemo(() => {
    const a = new Map<string, number>(), v = new Map<string, number>()
    for (const e of Array.isArray(past) ? past : []) {
      if (e.expense_account) a.set(e.expense_account, (a.get(e.expense_account) ?? 0) + 1)
      if (e.vendor_name) v.set(e.vendor_name, (v.get(e.vendor_name) ?? 0) + 1)
    }
    const top = (m: Map<string, number>) => Array.from(m.entries()).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0])).map(([k]) => k)
    return { accounts: top(a), vendors: top(v) }
  }, [past])
  const [amount, setAmount] = useState(base?.amount != null && base.amount !== '' ? String(Number(base.amount)) : '')
  const [pick, setPick] = useState(base?.expense_account ?? '')
  const [newAccount, setNewAccount] = useState('')
  const [description, setDescription] = useState(base?.description ?? '')
  const [vendor, setVendor] = useState(base?.vendor_name ?? '')
  const [date, setDate] = useState(expense ? String(expense.expense_date).slice(0, 10) : new Date().toISOString().slice(0, 10))
  const [isProp, setIsProp] = useState(!!expense?.is_property)
  const [propType, setPropType] = useState(expense?.property_type ?? '')
  const [avail, setAvail] = useState(expense?.availability ?? '')
  const [loc, setLoc] = useState(expense?.location ?? '')
  const [related, setRelated] = useState(!!expense?.is_related_expense)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const account = (pick === NEW ? newAccount : pick).trim()
  const ready = !!amount && Number(amount) > 0 && !!account && !!description.trim() && (!isProp || !!propType)
  // An account that exists on this expense but not in the list yet (the list is still loading) must still be selectable.
  const accountOptions = accounts.includes(pick) || !pick || pick === NEW ? accounts : [pick, ...accounts]

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!ready) return
    setSaving(true); setError('')
    try {
      const fields = { expense_date: date, expense_account: account, description: description.trim(), vendor_name: vendor.trim() || null, amount: Number(amount) }
      const propFields = isProp ? { is_property: true, propertyType: propType, availability: avail || null, location: avail === 'not_available' ? null : loc.trim() || null } : { is_property: false }
      let id = expense?.id
      if (!editing) {
        const res = await fetch('/api/expenses', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) })
        const d = await res.json().catch(() => ({}))
        if (!res.ok) { setSaving(false); setError(d.error || 'Could not save the expense. Please try again.'); return }
        id = d?.id
        // Equipment is recorded with a second step (the same one an edit uses).
        if (isProp && id) {
          const r2 = await fetch(`/api/expenses/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...fields, ...propFields }) })
          if (!r2.ok) { setSaving(false); setError('The expense was saved, but it could not be marked as equipment. Open it and set the type.'); dropJson('/api/expenses'); return }
        }
      } else {
        const res = await fetch(`/api/expenses/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...fields, ...propFields, is_related_expense: related }) })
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
        <label className={lab} htmlFor="ef-account">Account</label>
        <select id="ef-account" value={pick} onChange={e => setPick(e.target.value)} className={box}>
          <option value="">Choose an account…</option>
          {accountOptions.map(a => <option key={a} value={a}>{a}</option>)}
          <option value={NEW}>+ A new account…</option>
        </select>
        {pick === NEW && <input value={newAccount} onChange={e => setNewAccount(e.target.value)} placeholder="Name of the new account" autoFocus className={`${box} mt-2`} />}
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
      <div className="space-y-2 rounded-xl bg-gray-50 p-3">
        <label className="flex items-center gap-3 text-base font-semibold text-gray-800">
          <input type="checkbox" checked={isProp} onChange={e => { setIsProp(e.target.checked); if (!e.target.checked) { setPropType(''); setAvail(''); setLoc('') } }} className="h-5 w-5" />
          This bought equipment (a printer, a computer…)
        </label>
        {isProp && (<>
          <select value={propType} onChange={e => setPropType(e.target.value)} aria-label="Type of equipment" className={box}>
            <option value="">What kind?</option>
            {PROPERTY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
          <select value={avail} onChange={e => setAvail(e.target.value)} aria-label="Is it available" className={box}>
            <option value="">Available?</option>
            <option value="available">Available</option>
            <option value="not_available">Not available</option>
          </select>
          {avail === 'available' && <input value={loc} onChange={e => setLoc(e.target.value)} placeholder="Where is it kept?" className={box} />}
        </>)}
      </div>
      {editing && (
        <label className="flex items-center gap-3 rounded-xl bg-gray-50 p-3 text-base font-semibold text-gray-800">
          <input type="checkbox" checked={related} onChange={e => setRelated(e.target.checked)} className="h-5 w-5" />
          This is a related expense (a delivery that belongs to a bill or a property)
        </label>
      )}
      {error && <p className="text-center text-sm font-medium text-red-600">{error}</p>}
      <button type="submit" disabled={!ready || saving} className="w-full rounded-xl bg-purple-600 py-4 text-base font-semibold text-white transition active:bg-purple-700 disabled:opacity-40">
        {saving ? 'Saving…' : editing ? 'Save changes' : 'Save expense'}
      </button>
      {editing && <button type="button" disabled={saving} onClick={() => void remove()} className="w-full rounded-xl bg-red-50 py-3 text-base font-semibold text-red-700 disabled:opacity-40">Delete this expense</button>}
    </form>
  )
}
