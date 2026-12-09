'use client'
import { useState } from 'react'
import { c2, dShort, useJson } from './HubListKit'

// One bill, opened from the Bills list: change its vendor or date, correct a line's quantity or price, record or remove the expenses paid for it (transport, bank charges), or delete it.
// Everything the classic Bills page did for a bill, except attachments (photos and scans).
export type BillSheetLine = { id: number; name: string; qty: number | null; price: number | null; total: number }
export type BillSheetBill = { id: number; vendor: string; date: string; number: string; total: number; status: string; by: string; missing?: string; lines: BillSheetLine[] }
type BillExpense = { id: number; bill_id: number; description: string | null; amount: string | number }
type Vendor = { display_name?: string; name?: string }

const input = 'w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-[14px] text-gray-900 focus:outline-none focus:ring-1 focus:ring-blue-400'
async function call(url: string, method: string, body?: unknown): Promise<string | null> {
  try {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    if (r.ok) return null
    const d = await r.json().catch(() => ({}))
    return d.error || 'Could not save. Try again.'
  } catch { return 'Could not save. Check the connection and try again.' }
}

export default function HubBillSheet({ bill, onChanged, onClose }: { bill: BillSheetBill; onChanged: () => void; onClose: () => void }) {
  const { data: vendors } = useJson<Vendor[]>('/api/vendors', [])
  const { data: allExp, reload: reloadExp } = useJson<BillExpense[]>('/api/bills/expenses', [])
  const [vendor, setVendor] = useState(bill.vendor)
  const [date, setDate] = useState(bill.date)
  const [qty, setQty] = useState<Record<number, string>>({})
  const [price, setPrice] = useState<Record<number, string>>({})
  const [desc, setDesc] = useState('')
  const [amt, setAmt] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const exps = (Array.isArray(allExp) ? allExp : []).filter(e => e.bill_id === bill.id)
  const names = Array.from(new Set((Array.isArray(vendors) ? vendors : []).map(v => v.display_name ?? v.name ?? '').filter(Boolean)))
  const run = async (f: () => Promise<string | null>, done?: () => void) => {
    setBusy(true); setMsg('')
    const err = await f()
    setBusy(false)
    if (err) { setMsg(err); return }
    done?.(); onChanged()
  }
  const headChanged = vendor !== bill.vendor || date !== bill.date
  return (
    <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={onClose}>
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="mb-2 flex items-start justify-between gap-2">
          <div className="min-w-0"><p className="truncate text-[16px] font-bold text-gray-900">{bill.vendor || 'No vendor'}</p><p className="text-[13px] text-gray-600">Bill {bill.number || bill.id} · {dShort(bill.date)} · {c2(bill.total)} · {bill.status || '—'}{bill.by ? ` · by ${bill.by}` : ''}</p></div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
        </div>
        {bill.missing && <p className="mb-2 rounded-lg bg-amber-50 px-2 py-1 text-[13px] text-amber-800">Missing: {bill.missing}</p>}
        {msg && <p className="mb-2 rounded-lg bg-red-50 px-2 py-1 text-[13px] text-red-700">{msg}</p>}

        <p className="mt-2 text-[11px] font-bold uppercase tracking-wide text-gray-500">Vendor and date</p>
        <div className="mt-1 grid grid-cols-2 gap-2">
          <div><input list="bill-vendors" value={vendor} onChange={e => setVendor(e.target.value)} placeholder="Vendor" aria-label="Vendor" className={input} /><datalist id="bill-vendors">{names.map(n => <option key={n} value={n} />)}</datalist></div>
          <input type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="Bill date" className={input} />
        </div>
        {headChanged && <button type="button" disabled={busy || !date} onClick={() => run(() => call(`/api/bills/${bill.id}`, 'PUT', { bill_date: date, vendor_name: vendor.trim() || null }))} className="mt-2 w-full rounded-lg bg-blue-600 py-2 text-[14px] font-bold text-white disabled:opacity-50">Save vendor and date</button>}

        <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-gray-500">Items ({bill.lines.length})</p>
        {bill.lines.length === 0 && <p className="mt-1 text-[13px] text-gray-500">No item lines on this bill.</p>}
        <ul className="mt-1 divide-y divide-gray-100">
          {bill.lines.map(l => {
            const q = qty[l.id] ?? String(l.qty ?? ''), p = price[l.id] ?? String(l.price ?? '')
            const changed = q !== String(l.qty ?? '') || p !== String(l.price ?? '')
            return (
              <li key={l.id} className="py-2">
                <p className="text-[13px] font-semibold text-gray-800">{l.name || 'Item'} <span className="font-normal text-gray-500">· {c2(l.total)}</span></p>
                <div className="mt-1 flex items-center gap-2">
                  <label className="flex flex-1 items-center gap-1 text-[12px] text-gray-500">Qty<input inputMode="decimal" value={q} onChange={e => setQty(s => ({ ...s, [l.id]: e.target.value }))} className={input} /></label>
                  <label className="flex flex-1 items-center gap-1 text-[12px] text-gray-500">Price<input inputMode="decimal" value={p} onChange={e => setPrice(s => ({ ...s, [l.id]: e.target.value }))} className={input} /></label>
                  {changed && <button type="button" disabled={busy} onClick={() => run(() => call(`/api/bill-lines/${l.id}`, 'PUT', { quantity: Number(q), unit_price: Number(p) }))} className="shrink-0 rounded-lg bg-blue-600 px-3 py-1.5 text-[13px] font-bold text-white disabled:opacity-50">Save</button>}
                </div>
              </li>
            )
          })}
        </ul>

        <p className="mt-4 text-[11px] font-bold uppercase tracking-wide text-gray-500">Expenses paid for this bill</p>
        {exps.length === 0 && <p className="mt-1 text-[13px] text-gray-500">None recorded. A bill with no expense is marked to fix.</p>}
        <ul className="mt-1 divide-y divide-gray-100">
          {exps.map(e => (
            <li key={e.id} className="flex items-center justify-between gap-2 py-1.5 text-[13px]">
              <span className="min-w-0 truncate text-gray-800">{e.description || 'Expense'}</span>
              <span className="flex shrink-0 items-center gap-2"><span className="font-semibold text-gray-900">{c2(Number(e.amount))}</span>
                <button type="button" disabled={busy} onClick={() => { if (confirm('Remove this expense from the bill?')) run(() => call(`/api/bills/expenses/${e.id}`, 'DELETE'), reloadExp) }} className="rounded-md bg-red-50 px-2 py-0.5 text-[12px] font-semibold text-red-700">Remove</button></span>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex items-center gap-2">
          <input value={desc} onChange={e => setDesc(e.target.value)} placeholder="What (transport, bank charge…)" aria-label="Expense description" className={input} />
          <input inputMode="decimal" value={amt} onChange={e => setAmt(e.target.value)} placeholder="₵" aria-label="Expense amount" className={`${input} !w-24 shrink-0`} />
          <button type="button" disabled={busy || !(Number(amt) > 0)} onClick={() => run(() => call('/api/bills/expenses', 'POST', { billId: bill.id, description: desc.trim() || 'Bill expense', amount: Number(amt) }), () => { setDesc(''); setAmt(''); reloadExp() })} className="shrink-0 rounded-lg bg-green-600 px-3 py-1.5 text-[13px] font-bold text-white disabled:opacity-50">Add</button>
        </div>

        <button type="button" disabled={busy} onClick={() => { if (confirm(`Delete this bill and its ${bill.lines.length} item line${bill.lines.length === 1 ? '' : 's'}? This cannot be undone.`)) run(() => call(`/api/bills/${bill.id}`, 'DELETE'), onClose) }} className="mt-5 w-full rounded-xl bg-red-50 py-2.5 text-[14px] font-semibold text-red-700 disabled:opacity-50">Delete this bill</button>
        <p className="mt-2 text-center text-[11px] text-gray-400">Photos and scans (attachments) are still added in the classic Bills page.</p>
      </div>
    </div>
  )
}
