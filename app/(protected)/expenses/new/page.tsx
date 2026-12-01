'use client'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { usePresenceReporter } from '@/lib/usePresenceReporter'
import { dropJson, useJson } from '../../item/_hub/HubListKit'

// One short form: amount, account (an existing one, or a new one), what it was for, who was paid, the date, and (only if it bought equipment) what kind.
const PROPERTY_TYPES = ['Printer', 'Computer', 'Banners', 'Seating', 'Tables', 'Lamination']
const NEW = '__new__'
type Past = { expense_account: string | null; vendor_name: string | null }
const box = 'w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-base text-gray-900 placeholder-gray-400 outline-none focus:ring-2 focus:ring-blue-400'
const lab = 'mb-1 block text-sm font-semibold text-gray-700'

export default function NewExpensePage({ onSuccess }: { onSuccess?: () => void } = {}) {
  usePresenceReporter('entering an expense')
  const { data: past } = useJson<Past[]>('/api/expenses', [])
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
  const [amount, setAmount] = useState('')
  const [pick, setPick] = useState('')          // an existing account, or NEW
  const [newAccount, setNewAccount] = useState('')
  const [description, setDescription] = useState('')
  const [vendor, setVendor] = useState('')
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10))
  const [isProp, setIsProp] = useState(false)
  const [propType, setPropType] = useState('')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const router = useRouter()
  const account = (pick === NEW ? newAccount : pick).trim()
  const ready = !!amount && Number(amount) > 0 && !!account && !!description.trim() && (!isProp || !!propType)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!ready) return
    setSaving(true); setError('')
    try {
      const res = await fetch('/api/expenses', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expense_date: date, expense_account: account, description: description.trim(), vendor_name: vendor.trim() || null, amount: Number(amount) }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { setSaving(false); setError(d.error || 'Could not save the expense. Please try again.'); return }
      // Equipment: record it as a property of that kind (the same step the Expenses edit makes).
      if (isProp && d?.id) {
        const r2 = await fetch(`/api/expenses/${d.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ is_property: true, propertyType: propType }) })
        if (!r2.ok) { setSaving(false); setError('The expense was saved, but it could not be marked as equipment. Open it in Expenses and set the type.'); return }
      }
      dropJson('/api/expenses')
      setSaving(false); setDone(true)
      setTimeout(() => (onSuccess ? onSuccess() : router.push('/dashboard')), 1200)
    } catch {
      setSaving(false); setError('Network error: could not reach the server. Please try again.')
    }
  }

  if (done) return (
    <div className="py-20 text-center">
      <p className="mb-4 text-5xl">✅</p>
      <p className="text-lg font-semibold text-gray-900">Expense saved</p>
    </div>
  )

  return (
    <div className="max-w-lg space-y-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">New expense</h1>
        {onSuccess && <button type="button" onClick={onSuccess} className="rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-semibold text-gray-700">Cancel</button>}
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className={lab} htmlFor="ne-amount">Amount (₵)</label>
          <input id="ne-amount" type="number" min="0" step="0.01" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00" className={`${box} text-xl font-bold`} />
        </div>
        <div>
          <label className={lab} htmlFor="ne-account">Account</label>
          <select id="ne-account" value={pick} onChange={e => setPick(e.target.value)} className={box}>
            <option value="">Choose an account…</option>
            {accounts.map(a => <option key={a} value={a}>{a}</option>)}
            <option value={NEW}>+ A new account…</option>
          </select>
          {pick === NEW && <input value={newAccount} onChange={e => setNewAccount(e.target.value)} placeholder="Name of the new account" autoFocus className={`${box} mt-2`} />}
        </div>
        <div>
          <label className={lab} htmlFor="ne-desc">What was it for?</label>
          <input id="ne-desc" value={description} onChange={e => setDescription(e.target.value)} placeholder="For example: toner for the large printer" className={box} />
        </div>
        <div>
          <label className={lab} htmlFor="ne-vendor">Paid to <span className="font-normal text-gray-400">(optional)</span></label>
          <input id="ne-vendor" list="ne-vendors" value={vendor} onChange={e => setVendor(e.target.value)} placeholder="Pick a past vendor or type a name" className={box} />
          <datalist id="ne-vendors">{vendors.slice(0, 60).map(v => <option key={v} value={v} />)}</datalist>
        </div>
        <div>
          <label className={lab} htmlFor="ne-date">Date</label>
          <input id="ne-date" type="date" value={date} onChange={e => setDate(e.target.value)} className={box} />
        </div>
        <div className="rounded-xl bg-gray-50 p-3">
          <label className="flex items-center gap-3 text-base font-semibold text-gray-800">
            <input type="checkbox" checked={isProp} onChange={e => { setIsProp(e.target.checked); if (!e.target.checked) setPropType('') }} className="h-5 w-5" />
            This bought equipment (a printer, a computer…)
          </label>
          {isProp && (
            <select value={propType} onChange={e => setPropType(e.target.value)} aria-label="Type of equipment" className={`${box} mt-2`}>
              <option value="">What kind?</option>
              {PROPERTY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
        </div>
        {error && <p className="text-center text-sm font-medium text-red-600">{error}</p>}
        <button type="submit" disabled={!ready || saving} className="w-full rounded-xl bg-purple-600 py-4 text-base font-semibold text-white transition active:bg-purple-700 disabled:opacity-40">
          {saving ? 'Saving…' : 'Save expense'}
        </button>
      </form>
    </div>
  )
}
