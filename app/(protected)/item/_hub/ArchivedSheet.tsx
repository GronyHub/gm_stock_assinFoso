'use client'
import { useState } from 'react'
import { dropJson, useJson } from './HubListKit'
import { canEditPropertyTypesNow } from '@/lib/usePropertyTypes'

// Moved to Non Prop. Exp.: the properties that are not properties any more. They are kept here as history only:
// they are not on the Properties list, and their expenses are on Non Prop. Exp. The owner and Joe can move one back, under a property account.
type Gone = { id: number; name: string; expense_account: string | null; archived_at: string; archive_reason: string | null; property_type: string | null; amount: string | null; expense_date: string | null }
type Ev = { id: number; at: string; kind: string; note: string | null; by: string | null }

const when = (at: string) => { const d = new Date(at); return isNaN(d.getTime()) ? String(at) : d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) }
const box = 'w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-[14px] text-gray-900 outline-none focus:ring-2 focus:ring-blue-400'

export default function ArchivedSheet({ onClose, onChanged }: { onClose: () => void; onChanged: () => void }) {
  const owner = canEditPropertyTypesNow()
  const { data, loading } = useJson<Gone[]>('/api/properties?archived=1', [])
  const { data: accRaw } = useJson<{ accounts?: { name: string; properties: number }[]; listed?: string[] }>('/api/property-accounts', {})
  const accounts = Array.from(new Set([...(accRaw?.accounts ?? []).filter(a => a.properties > 0).map(a => a.name), ...(accRaw?.listed ?? [])])).sort((a, b) => a.localeCompare(b))
  const [open, setOpen] = useState<number | null>(null)
  const [events, setEvents] = useState<Record<number, Ev[]>>({})
  const [acct, setAcct] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const rows = Array.isArray(data) ? data : []

  function toggle(g: Gone) {
    if (open === g.id) { setOpen(null); return }
    setOpen(g.id); setErr('')
    setAcct(a => ({ ...a, [g.id]: a[g.id] ?? g.expense_account ?? '' }))
    if (!events[g.id]) fetch(`/api/properties/${g.id}/events`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : [])).then(d => setEvents(e => ({ ...e, [g.id]: Array.isArray(d) ? d : [] }))).catch(() => setEvents(e => ({ ...e, [g.id]: [] })))
  }

  async function back(g: Gone) {
    const account = (acct[g.id] ?? '').trim()
    if (!account) { setErr('Choose the property account it goes under.'); return }
    if (!window.confirm(`Move "${g.name}" back to Properties, under ${account}? Its expense becomes a property again.`)) return
    setBusy(true); setErr('')
    const r = await fetch(`/api/properties/${g.id}/move`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: 'property', account }) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setErr(d.error || 'Could not move it back.'); return }
    dropJson('/api/expenses'); onChanged()
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Moved to Non Prop. Exp." className="mx-auto flex max-h-[88vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="space-y-1 border-b border-gray-200 px-3 py-2">
          <p className="text-[15px] font-bold">Moved to Non Prop. Exp.</p>
          <p className="text-[12px] text-gray-600">Kept as history only. They are not on the Properties list, and their expenses are on Non Prop. Exp.{owner ? ' Tap one to see its history, or move it back.' : ' Tap one to see its history.'}</p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && rows.length === 0 && <p className="p-4 text-center text-[13px] text-gray-500">Loading…</p>}
          {!loading && rows.length === 0 && <p className="p-4 text-center text-[13px] text-gray-500">Nothing has been moved to Non Prop. Exp.</p>}
          {rows.map(g => (
            <div key={g.id} className="border-b border-gray-100">
              <button type="button" onClick={() => toggle(g)} className="flex w-full items-center gap-2 px-3 py-2 text-left">
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-gray-900">{g.name}</span>
                <span className="shrink-0 text-right text-[11px] leading-tight text-gray-500">{g.expense_account ?? ''}<br />{when(g.archived_at)} · {g.archive_reason === 'rule' ? 'by a rule' : 'by hand'}</span>
              </button>
              {open === g.id && (
                <div className="space-y-2 bg-gray-50 px-3 py-2">
                  <p className="text-[12px] font-bold uppercase text-gray-500">History</p>
                  {events[g.id] === undefined && <p className="text-[12px] text-gray-400">Loading…</p>}
                  <ul className="space-y-1">
                    {(events[g.id] ?? []).map(e => (
                      <li key={e.id} className="rounded border border-gray-200 bg-white px-2 py-1">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-gray-500"><span className="font-bold text-gray-800">{e.kind}</span><span>{when(e.at)}{e.by ? ` · ${e.by}` : ''}</span></div>
                        {e.note && <p className="text-[12px] text-gray-800">{e.note}</p>}
                      </li>
                    ))}
                  </ul>
                  {owner && (
                    <div className="space-y-1.5 border-t border-gray-200 pt-2">
                      <label className="block text-[12px] font-bold text-gray-700">Property account it goes under</label>
                      <select value={acct[g.id] ?? ''} onChange={e => setAcct(a => ({ ...a, [g.id]: e.target.value }))} className={box}>
                        <option value="">Choose…</option>
                        {accounts.map(a => <option key={a} value={a}>{a}</option>)}
                      </select>
                      <button type="button" disabled={busy} onClick={() => void back(g)} className="w-full rounded-lg bg-slate-800 py-2 text-[14px] font-bold text-white disabled:opacity-40">Move back to Properties</button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
        {err && <p className="px-3 py-1 text-[13px] font-semibold text-red-600">{err}</p>}
        <button type="button" onClick={onClose} className="border-t border-gray-200 py-2.5 text-[15px] font-bold text-gray-700">Close</button>
      </div>
    </div>
  )
}
