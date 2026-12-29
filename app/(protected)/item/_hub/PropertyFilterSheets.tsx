'use client'
import { useCallback, useEffect, useState } from 'react'
import { canEditPropertyTypesNow } from '@/lib/usePropertyTypes'

// Two sheets for the Properties list (30 Dec 2026): a standalone Type filter, and the Account manager (owner and Joe: merge, delete, create).
export function TypeFilterSheet({ counts, value, onPick, onClose }: { counts: [string, number][]; value: string; onPick: (t: string) => void; onClose: () => void }) {
  const total = counts.reduce((s, [, n]) => s + n, 0)
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Filter by type" className="mx-auto flex max-h-[80vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <p className="border-b border-gray-200 px-3 py-2 text-[15px] font-bold">Filter by type</p>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <button type="button" onClick={() => onPick('')} className={`flex w-full items-center justify-between border-b border-gray-100 px-3 py-2.5 text-left text-[15px] ${!value ? 'font-bold text-blue-700' : ''}`}><span>All types</span><span className="text-[13px] text-gray-500">{total}</span></button>
          {counts.map(([t, n]) => (
            <button key={t} type="button" onClick={() => onPick(t)} className={`flex w-full items-center justify-between border-b border-gray-100 px-3 py-2.5 text-left text-[15px] ${value === t ? 'font-bold text-blue-700' : ''}`}><span>{t}</span><span className="text-[13px] text-gray-500">{n}</span></button>
          ))}
        </div>
        <button type="button" onClick={onClose} className="border-t border-gray-200 py-2.5 text-[15px] font-bold text-gray-700">Close</button>
      </div>
    </div>
  )
}

type Acc = { name: string; properties: number; expenses: number }
export function AccountsSheet({ value, onPick, onChanged, onClose }: { value: string; onPick: (a: string) => void; onChanged: () => void; onClose: () => void }) {
  const owner = canEditPropertyTypesNow()   // the same people who edit property types: the owner and Joe
  const [rows, setRows] = useState<Acc[]>([]), [listed, setListed] = useState<string[]>([])
  const [q, setQ] = useState(''), [err, setErr] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const [newName, setNewName] = useState(''), [mergeInto, setMergeInto] = useState<Record<string, string>>({})
  const load = useCallback(() => { fetch('/api/property-accounts', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { if (j) { setRows(j.accounts ?? []); setListed(j.listed ?? []) } }).catch(() => setErr('Could not load the accounts.')) }, [])
  useEffect(load, [load])
  const send = async (b: Record<string, unknown>) => {
    setBusy(true); setErr(''); setNote('')
    const r = await fetch('/api/property-accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).catch(() => null)
    const j = await r?.json().catch(() => ({})) ?? {}; setBusy(false)
    if (!r || !r.ok) { setErr(j.error ?? 'Could not save.'); return false }
    load(); onChanged(); return true
  }
  const shown = rows.filter(r => r.name.toLowerCase().includes(q.trim().toLowerCase()))
  const unused = listed.filter(n => !rows.some(r => r.name === n))
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Accounts" className="mx-auto flex max-h-[88vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="space-y-2 border-b border-gray-200 px-3 py-2">
          <div className="flex items-center justify-between"><p className="text-[15px] font-bold">Accounts</p>{value && <button type="button" onClick={() => onPick('')} className="text-[13px] font-bold text-blue-700">Show all</button>}</div>
          <p className="text-[12px] text-gray-600">Tap an account to show only its properties. {owner ? 'Merge two accounts into one, delete one nothing uses, or create a new one.' : ''}</p>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find an account" className="w-full rounded-lg border border-gray-300 px-2 py-1.5 text-[14px]" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {shown.map(a => (
            <div key={a.name} className={`space-y-1 border-b border-gray-100 px-3 py-2 ${value === a.name ? 'bg-blue-50' : ''}`}>
              <button type="button" onClick={() => onPick(a.name)} className="flex w-full items-center justify-between gap-2 text-left">
                <span className="min-w-0 truncate text-[15px] font-semibold">{a.name}</span>
                <span className="shrink-0 text-[12px] text-gray-500">{a.properties} {a.properties === 1 ? 'property' : 'properties'} · {a.expenses} exp.</span>
              </button>
              {owner && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <select value={mergeInto[a.name] ?? ''} onChange={e => setMergeInto(m => ({ ...m, [a.name]: e.target.value }))} className="min-w-0 flex-1 rounded border border-gray-300 px-1 py-1 text-[13px]">
                    <option value="">Merge into…</option>
                    {rows.filter(r => r.name !== a.name).map(r => <option key={r.name} value={r.name}>{r.name}</option>)}
                  </select>
                  <button type="button" disabled={busy || !mergeInto[a.name]} onClick={async () => { const to = mergeInto[a.name]; if (!window.confirm(`Merge "${a.name}" into "${to}"? Its ${a.expenses} expense${a.expenses === 1 ? '' : 's'} will move to "${to}". This cannot be undone easily.`)) return; if (await send({ action: 'merge', from: a.name, to })) setMergeInto(m => ({ ...m, [a.name]: '' })) }} className="rounded bg-[#14213D] px-2 py-1 text-[12px] font-bold text-white disabled:opacity-40">Merge</button>
                  {a.expenses === 0 && <button type="button" disabled={busy} onClick={() => void send({ action: 'delete', name: a.name })} className="rounded bg-red-600 px-2 py-1 text-[12px] font-bold text-white disabled:opacity-40">Delete</button>}
                </div>
              )}
            </div>
          ))}
          {shown.length === 0 && <p className="p-4 text-center text-[13px] text-gray-500">No account matches.</p>}
          {owner && unused.length > 0 && <div className="px-3 py-2"><p className="text-[12px] font-bold uppercase text-gray-500">In the pick-list, not used yet</p>{unused.map(n => <div key={n} className="flex items-center justify-between py-1 text-[14px]"><span>{n}</span><button type="button" disabled={busy} onClick={() => void send({ action: 'delete', name: n })} className="rounded bg-red-600 px-2 py-0.5 text-[12px] font-bold text-white">Delete</button></div>)}</div>}
        </div>
        {err && <p className="px-3 text-[13px] font-semibold text-red-600">{err}</p>}
        {note && <p className="px-3 text-[13px] text-emerald-700">{note}</p>}
        {owner && (
          <div className="flex gap-2 border-t border-gray-200 p-2">
            <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="New account, for example: CCTV" className="min-w-0 flex-1 rounded border border-gray-300 px-2 py-1.5 text-[14px]" />
            <button type="button" disabled={busy || newName.trim().length < 2} onClick={async () => { if (await send({ action: 'create', name: newName })) { setNewName(''); setNote('Added to the pick-list.') } }} className="rounded-xl bg-green-600 px-3 py-1.5 text-[14px] font-bold text-white disabled:opacity-40">Add</button>
          </div>
        )}
        <button type="button" onClick={onClose} className="border-t border-gray-200 py-2.5 text-[15px] font-bold text-gray-700">Close</button>
      </div>
    </div>
  )
}
