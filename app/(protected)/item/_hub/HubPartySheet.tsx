'use client'
import { useEffect, useState } from 'react'
import { c2, dShort } from './HubListKit'
import LocationField from '@/components/LocationField'

// A customer or a vendor opened from its list: change the details (or add a new vendor), and for a customer see their receipts or delete them.
// Everything the classic Customers and Vendors pages did.
export type Party = { id: number; display_name?: string | null; company_name?: string | null; phone?: string | null; email?: string | null; location?: string | null; notes?: string | null; last_visited?: string | null; service_goods?: string | null; whatsapp_group_added?: boolean | null }
type CustReceipt = { id: number; invoice_number: string; invoice_date: string; total: string; lines: { item: string; qty: number | string }[] }
const input = 'w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-[14px] text-gray-900 focus:outline-none focus:ring-1 focus:ring-blue-400'
const lab = 'mt-2 block text-[11px] font-bold uppercase tracking-wide text-gray-500'

export default function HubPartySheet({ kind, rec, onChanged, onClose }: { kind: 'vendor' | 'customer'; rec: Party | null; onChanged: () => void; onClose: () => void }) {
  const isNew = rec == null
  const [f, setF] = useState({ name: rec?.display_name ?? '', company: rec?.company_name ?? '', phone: rec?.phone ?? '', email: rec?.email ?? '', location: rec?.location ?? '', notes: rec?.notes ?? '', last: (rec?.last_visited ?? '').slice(0, 10), goods: rec?.service_goods ?? '', wa: !!rec?.whatsapp_group_added })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [rcpts, setRcpts] = useState<CustReceipt[] | null>(null)
  const [all, setAll] = useState(false)
  const set = (k: keyof typeof f, v: string | boolean) => setF(s => ({ ...s, [k]: v }))
  useEffect(() => {
    if (kind !== 'customer' || !rec) return
    let live = true
    fetch(`/api/receipts?customerId=${rec.id}`).then(r => r.json()).then(d => { if (live) setRcpts(Array.isArray(d) ? d : []) }).catch(() => { if (live) setRcpts([]) })
    return () => { live = false }
  }, [kind, rec])
  const save = async () => {
    if (isNew && !f.name.trim()) { setMsg('Give the vendor a name.'); return }
    setBusy(true); setMsg('')
    const body: Record<string, unknown> = { company_name: f.company.trim() || null, phone: f.phone.trim() || null, email: f.email.trim() || null, location: f.location.trim() || null, notes: f.notes.trim() || null }
    if (kind === 'customer') Object.assign(body, { last_visited: f.last || null, service_goods: f.goods.trim() || null, whatsapp_group_added: f.wa })
    if (isNew) body.display_name = f.name.trim()
    try {
      const r = await fetch(isNew ? '/api/vendors' : `/api/${kind === 'vendor' ? 'vendors' : 'customers'}/${rec!.id}`, { method: isNew ? 'POST' : 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!r.ok) { const d = await r.json().catch(() => ({})); setMsg(d.error || 'Could not save. Try again.'); setBusy(false); return }
      onChanged(); onClose()
    } catch { setMsg('Could not save. Check the connection and try again.'); setBusy(false) }
  }
  const del = async () => {
    if (!rec || !confirm(`Delete ${rec.display_name || 'this customer'}? This cannot be undone.`)) return
    setBusy(true); setMsg('')
    const r = await fetch(`/api/customers/${rec.id}`, { method: 'DELETE' })
    if (r.ok) { onChanged(); onClose(); return }
    const d = await r.json().catch(() => ({})); setMsg(d.error || 'Could not delete. A customer with receipts or invoices cannot be deleted.'); setBusy(false)
  }
  const shown = rcpts ? (all ? rcpts : rcpts.slice(0, 5)) : []
  return (
    <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={onClose}>
      <div className="max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="mb-1 flex items-start justify-between gap-2">
          <p className="min-w-0 truncate text-[16px] font-bold text-gray-900">{isNew ? 'New vendor' : rec!.display_name || rec!.company_name || (kind === 'vendor' ? 'Vendor' : 'Customer')}</p>
          <button type="button" onClick={onClose} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
        </div>
        {msg && <p className="mb-1 rounded-lg bg-red-50 px-2 py-1 text-[13px] text-red-700">{msg}</p>}
        {isNew && (<><label className={lab}>Name</label><input value={f.name} onChange={e => set('name', e.target.value)} className={input} autoFocus /></>)}
        <label className={lab}>Company</label><input value={f.company} onChange={e => set('company', e.target.value)} className={input} />
        <div className="grid grid-cols-2 gap-2">
          <div><label className={lab}>Phone</label><input inputMode="tel" value={f.phone} onChange={e => set('phone', e.target.value)} className={input} /></div>
          <div><label className={lab}>Email</label><input inputMode="email" value={f.email} onChange={e => set('email', e.target.value)} className={input} /></div>
        </div>
        <div className="mt-2"><LocationField label="Location" value={f.location} onChange={v => set('location', v)} /></div>
        {kind === 'customer' && (<>
          <div className="grid grid-cols-2 gap-2">
            <div><label className={lab}>Last visit</label><input type="date" value={f.last} onChange={e => set('last', e.target.value)} className={input} /></div>
            <div><label className={lab}>Buys</label><input value={f.goods} onChange={e => set('goods', e.target.value)} placeholder="Services / goods" className={input} /></div>
          </div>
          <label className="mt-3 flex items-center gap-2 text-[14px] text-gray-800"><input type="checkbox" checked={f.wa} onChange={e => set('wa', e.target.checked)} className="h-4 w-4" />In the WhatsApp group</label>
        </>)}
        <label className={lab}>Notes</label><textarea value={f.notes} onChange={e => set('notes', e.target.value)} rows={2} className={input} />
        <button type="button" disabled={busy} onClick={save} className="mt-3 w-full rounded-xl bg-blue-600 py-2.5 text-[14px] font-bold text-white disabled:opacity-50">{isNew ? 'Add vendor' : 'Save changes'}</button>
        {kind === 'customer' && rec && (<>
          <p className={`${lab} mt-4`}>Receipts {rcpts ? `(${rcpts.length})` : ''}</p>
          {rcpts === null ? <p className="text-[13px] text-gray-400">Loading…</p> : rcpts.length === 0 ? <p className="text-[13px] text-gray-500">No receipts yet.</p> : (
            <div className="divide-y divide-gray-100">{shown.map(r => (
              <div key={r.id} className="flex items-center gap-2 py-1.5 text-[12px]">
                <span className="w-14 shrink-0 text-gray-500">{dShort(r.invoice_date)}</span>
                <span className="min-w-0 flex-1 truncate"><span className="font-semibold text-gray-900">{r.invoice_number}</span><span className="text-gray-500"> · {r.lines.map(l => l.item).join(', ')}</span></span>
                <span className="shrink-0 font-semibold text-gray-900">{c2(Number(r.total))}</span>
                <a href={`/receipts/${r.id}/print`} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 text-[12px] font-bold text-blue-700">View / print</a>
              </div>))}</div>
          )}
          {rcpts && rcpts.length > 5 && <button type="button" onClick={() => setAll(v => !v)} className="mt-1 text-[12px] font-semibold text-blue-600">{all ? 'Show fewer' : `Show all ${rcpts.length}`}</button>}
          <button type="button" disabled={busy} onClick={del} className="mt-4 w-full rounded-xl bg-red-50 py-2.5 text-[14px] font-semibold text-red-700 disabled:opacity-50">Delete this customer</button>
        </>)}
      </div>
    </div>
  )
}
