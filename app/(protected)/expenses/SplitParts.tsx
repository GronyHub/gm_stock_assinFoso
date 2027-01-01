'use client'
import { useMemo, useState } from 'react'
import { dropJson, useJson } from '../item/_hub/HubListKit'

// Split an expense into parts, each with its own description, amount and account. Each part starts in the expense's account;
// a new part also starts there, and the owner changes it if needed. The parts must add up to the total. The first part stays as the expense (and its property).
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

  const cell = 'h-7 w-full min-w-0 rounded border border-gray-300 bg-white px-1.5 text-[12px] text-gray-900 outline-none focus:ring-1 focus:ring-blue-400'
  return (
    <div className="rounded-lg bg-gray-50 p-2 text-[12px]">
      <div className="mb-1 flex items-center justify-between">
        <p className="font-bold text-gray-900">Split into parts</p>
        <p className={`font-semibold ${remaining === 0 ? 'text-emerald-700' : 'text-red-600'}`}>{remaining === 0 ? `Adds up to ₵${origAmt.toFixed(2)}` : `₵${remaining.toFixed(2)} ${remaining > 0 ? 'to share' : 'too much'} of ₵${origAmt.toFixed(2)}`}</p>
      </div>
      <div className="grid grid-cols-[1fr_64px_1fr_22px] gap-1 px-0.5 pb-0.5 text-[10px] font-bold uppercase text-gray-500">
        <span>What for</span><span>₵</span><span>Account</span><span />
      </div>
      <div className="space-y-1">
        {parts.map((x, i) => (
          <div key={i} className="grid grid-cols-[1fr_64px_1fr_22px] items-center gap-1">
            <input value={x.description} onChange={e => set(i, { description: e.target.value })} placeholder="What for" className={cell} />
            <input type="number" inputMode="decimal" value={x.amount} onChange={e => set(i, { amount: e.target.value })} placeholder="0" className={cell} />
            <input list="split-parts-accounts" value={x.account} onChange={e => set(i, { account: e.target.value })} placeholder="Account" className={cell} />
            {parts.length > 2 && i > 0 ? <button type="button" aria-label="Remove this part" onClick={() => setParts(ps => ps.filter((_, k) => k !== i))} className="h-7 w-[22px] rounded bg-red-50 text-[13px] font-bold leading-none text-red-700">×</button> : <span />}
          </div>
        ))}
      </div>
      <datalist id="split-parts-accounts">{accounts.map(a => <option key={a} value={a} />)}</datalist>
      <div className="mt-1 flex items-center gap-1">
        <button type="button" onClick={() => setParts(ps => [...ps, { description: '', amount: '', account }])} className="h-7 rounded bg-white px-2 text-[12px] font-semibold text-gray-800 ring-1 ring-gray-300">＋ Part</button>
        <button type="button" onClick={onCancel} className="h-7 rounded px-2 text-[12px] font-semibold text-gray-600">Cancel</button>
        <button type="button" disabled={!ok || saving} onClick={() => void save()} className="h-7 flex-1 rounded bg-purple-600 text-[12px] font-bold text-white disabled:opacity-40">{saving ? 'Saving…' : 'Save split'}</button>
      </div>
      {err && <p className="mt-1 text-[11px] font-medium text-red-600">{err}</p>}
    </div>
  )
}
