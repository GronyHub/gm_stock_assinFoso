'use client'
import { useEffect, useState } from 'react'
import { reloadJson } from '../_hub/HubListKit'

// The staff list (139, 2 Jan 2027): who is active, the order they show in, and who has left. The owner keeps it here. Changes apply to the server at once and to the phones on their next open.
type L = { active: string[]; former: string[] }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export default function StaffListEditor() {
  const [list, setList] = useState<L | null>(null)
  const [draft, setDraft] = useState<L | null>(null)
  const [add, setAdd] = useState(''), [msg, setMsg] = useState<string | null>(null), [busy, setBusy] = useState(false)
  useEffect(() => { fetch('/api/staff-list', { cache: 'no-store' }).then(r => r.json()).then((j: L) => { setList(j); setDraft(j) }).catch(() => setMsg('Could not read the staff list.')) }, [])
  if (!draft) return null
  const move = (i: number, d: number) => setDraft(x => { if (!x) return x; const a = [...x.active], j = i + d; if (j < 0 || j >= a.length) return x; [a[i], a[j]] = [a[j], a[i]]; return { ...x, active: a } })
  const leave = (n: string) => setDraft(x => x && { active: x.active.filter(v => v !== n), former: [...x.former.filter(v => v !== n), n] })
  const back = (n: string) => setDraft(x => x && { former: x.former.filter(v => v !== n), active: [...x.active, n] })
  const addNew = () => { const n = add.trim().toLowerCase(); if (!n) return; setDraft(x => x && (x.active.includes(n) ? x : { former: x.former.filter(v => v !== n), active: [...x.active, n] })); setAdd('') }
  const dirty = !!list && JSON.stringify(list) !== JSON.stringify(draft)
  const save = async () => {
    setBusy(true); setMsg(null)
    const r = await fetch('/api/staff-list', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) }).catch(() => null)
    const j = await r?.json().catch(() => ({}))
    setBusy(false)
    if (!r?.ok) { setMsg(j?.error ?? 'Could not save.'); return }
    setList(j); setDraft(j); setMsg('Saved. Phones will show the new list the next time they open the app.')
    reloadJson('/api/flag-owners')
  }
  return (
    <div className="mt-2 rounded-xl border border-gray-200 bg-white p-2">
      <p className="text-[13px] font-bold text-gray-900">👥 Staff list</p>
      <p className="text-[12px] text-gray-500">The people who work here, in the order they show on every page. Grony and Joe must stay in the list.</p>
      <ul className="mt-1.5 divide-y divide-gray-100 rounded-lg border border-gray-200">{draft.active.map((n, i) => (
        <li key={n} className="flex items-center gap-1.5 px-2 py-1.5 text-[13px]">
          <span className="min-w-0 flex-1 font-semibold text-gray-900">{cap(n)}</span>
          <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${n} up`} className="rounded border border-gray-300 px-1.5 text-[12px] disabled:opacity-30">↑</button>
          <button type="button" onClick={() => move(i, 1)} disabled={i === draft.active.length - 1} aria-label={`Move ${n} down`} className="rounded border border-gray-300 px-1.5 text-[12px] disabled:opacity-30">↓</button>
          <button type="button" onClick={() => leave(n)} className="rounded border border-red-200 px-1.5 text-[11px] font-semibold text-red-700">Left</button>
        </li>))}</ul>
      {draft.former.length > 0 && <div className="mt-1.5"><p className="text-[12px] font-semibold text-gray-600">Left (their records stay in the history)</p><div className="mt-1 flex flex-wrap gap-1.5">{draft.former.map(n => <button key={n} type="button" onClick={() => back(n)} className="rounded-full border border-gray-300 px-2 py-0.5 text-[12px] text-gray-700">{cap(n)} · back</button>)}</div></div>}
      <div className="mt-1.5 flex gap-1.5"><input value={add} onChange={e => setAdd(e.target.value)} placeholder="Add a person (first name)" className="h-8 min-w-0 flex-1 rounded border border-gray-300 px-2 text-[13px]" /><button type="button" onClick={addNew} disabled={!add.trim()} className="rounded bg-slate-800 px-2.5 text-[12px] font-bold text-white disabled:opacity-40">Add</button></div>
      {msg && <p className="mt-1.5 text-[12px] font-semibold text-gray-800">{msg}</p>}
      <button type="button" onClick={save} disabled={!dirty || busy} className="mt-2 w-full rounded-lg bg-blue-600 py-2 text-[13px] font-bold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save the staff list'}</button>
    </div>
  )
}
