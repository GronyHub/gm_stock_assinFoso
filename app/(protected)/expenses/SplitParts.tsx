'use client'
import { useMemo, useState } from 'react'
import { dropJson, useJson } from '../item/_hub/HubListKit'

// Split an expense into parts, each with its own description, amount and account. Each part starts in the expense's account;
// the owner picks the account for each part. The parts must add up to the total. The first part stays as the expense (and its property).
const box = 'w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 outline-none focus:ring-2 focus:ring-blue-400'

export default function SplitParts({ expenseId, amount, description, account, onDone, onCancel }: { expenseId: number; amount: number | string | null; description: string; account: string; onDone: () => void; onCancel: () => void }) {
  const { data: exps } = useJson<{ expense_account: string }[]>('/api/expenses', [])
  const accounts = useMemo(() => Array.from(new Set((Array.isArray(exps) ? exps : []).map(e => (e.expense_account ?? '').trim()).filter(Boolean))).sort((x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' })), [exps])
  const origAmt = Math.round(Number(amount ?? 0) * 100) / 100
  const [parts, setParts] = useState<{ description: string; amount: string; account: string }[]>([{ description, amount: String(origAmt), account }])
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const sum = Math.round(parts.reduce((t, x) => t + (Number(x.amount) || 0), 0) * 100) / 100
  const remaining = Math.round((origAmt - sum) * 100) / 100
  const ok = parts.length >= 2 && parts.every(x => Number(x.amount) > 0 && x.account.trim()) && sum === origAmt
  const set = (i: number, patch: Partial<{ description: string; amount: string; account: string }>) => setParts(ps => ps.map((x, k) => (k === i ? { ...x, ...patch } : x)))

  async function save() {
    setSaving(true); setErr('')
    const r = await fetch(`/api/expenses/${expenseId}/split`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ parts: parts.map(x => ({ description: x.description, amount: Number(x.amount), account: x.account.trim() })) }) })
    const d = await r.json().catch(() => ({}))
    setSaving(false)
    if (!r.ok) { setErr(d.error || 'Could not split it.'); return }
    dropJson('/api/expenses'); dropJson('/api/properties'); onDone()
  }

  return (
    <div className="space-y-2 rounded-xl bg-gray-50 p-3">
      <p className="text-sm font-bold text-gray-900">Split into parts (each part goes to the account you choose)</p>
      {parts.map((x, i) => (
        <div key={i} className="space-y-1.5 rounded-lg bg-white p-2">
          <div className="flex gap-2">
            <input value={x.description} onChange={e => set(i, { description: e.target.value })} placeholder="What for" className={box} />
            <input type="number" inputMode="decimal" value={x.amount} onChange={e => set(i, { amount: e.target.value })} placeholder="₵" className={`${box} w-28`} />
          </div>
          <div className="flex gap-2">
            <input list="split-parts-accounts" value={x.account} onChange={e => set(i, { account: e.target.value })} placeholder="Account" className={box} />
            {parts.length > 2 && <button type="button" onClick={() => setParts(ps => ps.filter((_, k) => k !== i))} className="shrink-0 rounded-xl bg-red-50 px-3 text-sm font-semibold text-red-700">Remove</button>}
          </div>
        </div>
      ))}
      <datalist id="split-parts-accounts">{accounts.map(a => <option key={a} value={a} />)}</datalist>
      <p className={`text-center text-sm font-semibold ${remaining === 0 ? 'text-emerald-700' : 'text-red-600'}`}>{remaining === 0 ? 'The parts add up to the total.' : `₵${remaining.toFixed(2)} ${remaining > 0 ? 'still to share out' : 'too much'} (total ₵${origAmt.toFixed(2)})`}</p>
      <button type="button" onClick={() => setParts(ps => [...ps, { description: '', amount: '', account: '' }])} className="w-full rounded-xl bg-white py-2 text-sm font-semibold text-gray-800 ring-1 ring-gray-300">＋ Add a part</button>
      {err && <p className="text-center text-sm font-medium text-red-600">{err}</p>}
      <button type="button" disabled={!ok || saving} onClick={() => void save()} className="w-full rounded-xl bg-purple-600 py-2.5 text-base font-semibold text-white disabled:opacity-40">{saving ? 'Saving…' : 'Save the split'}</button>
      <button type="button" onClick={onCancel} className="w-full text-sm font-semibold text-gray-600">Cancel the split</button>
    </div>
  )
}
