'use client'
import { useCallback, useEffect, useState } from 'react'

// A person's HR record: induction checklist, ID and contract expiry dates, and (owner and Joe only) reviews and one-to-one notes.
type R = { id: number; kind: string; day: string | null; title: string; body: string | null; expires: string | null; rating: number | null; done: boolean }
const inp = 'rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-[13px]'
const daysTo = (d: string) => Math.ceil((new Date(d + 'T12:00:00').getTime() - Date.now()) / 86400000)

export default function HrRecords({ person }: { person: string }) {
  const [rows, setRows] = useState<R[] | null>(null)
  const [mgr, setMgr] = useState(false)
  const [add, setAdd] = useState<'review' | 'oneone' | 'document' | null>(null)
  const [title, setTitle] = useState(''); const [body, setBody] = useState(''); const [expires, setExpires] = useState(''); const [rating, setRating] = useState('')
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const j = await fetch('/api/staff-hr?staff=' + encodeURIComponent(person), { cache: 'no-store' }).then(x => x.json()).catch(() => null)
    setRows(j?.rows ?? []); setMgr(!!j?.mgr)
  }, [person])
  useEffect(() => { void load() }, [load])
  // The Starter checklist (lib/starter.ts): enrolled or not, and which induction items must be ticked before the person can clock in.
  const [st, setSt] = useState<{ enrolled: boolean; mandatory: string[]; missing: string[]; mgr: boolean; all: string[] } | null>(null)
  const loadStarter = useCallback(async () => {
    const j = await fetch('/api/starter?staff=' + encodeURIComponent(person), { cache: 'no-store' }).then(x => x.json()).catch(() => null)
    setSt(j && !j.error ? j : null)
  }, [person])
  useEffect(() => { void loadStarter() }, [loadStarter])
  const starterStart = async () => { await post({ kind: 'starter-start' }); void loadStarter() }
  const setFirstShift = async (title: string, on: boolean) => {
    const cur = st?.mandatory ?? []
    const next = on ? [...cur.filter(t => t !== title), title] : cur.filter(t => t !== title)
    const r = await fetch('/api/starter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mandatory: next }) }).catch(() => null)
    if (!r?.ok) setErr(((await r?.json().catch(() => null))?.error as string) || 'Could not save.'); else setErr('')
    void loadStarter()
  }
  const post = async (b: object) => { const r = await fetch('/api/staff-hr', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ staff: person, ...b }) }).catch(() => null); if (!r?.ok) setErr(((await r?.json().catch(() => null))?.error as string) || 'Could not save.'); else setErr(''); await load(); return !!r?.ok }
  const del = async (id: number) => { if (!confirm('Delete this record?')) return; await fetch('/api/staff-hr?id=' + id, { method: 'DELETE' }).catch(() => null); void load() }
  const ind = (rows ?? []).filter(r => r.kind === 'induction'), docs = (rows ?? []).filter(r => r.kind === 'document'), revs = (rows ?? []).filter(r => r.kind === 'review'), ones = (rows ?? []).filter(r => r.kind === 'oneone')
  const doneN = ind.filter(r => r.done).length
  const save = async () => { if (await post({ kind: add, title, body, expires, rating })) { setAdd(null); setTitle(''); setBody(''); setExpires(''); setRating('') } }
  const head = (t: string, k?: 'review' | 'oneone' | 'document') => <div className="mb-1 mt-3 flex items-center justify-between"><p className="text-[12px] font-bold uppercase text-gray-500">{t}</p>{mgr && k && <button type="button" onClick={() => { setAdd(add === k ? null : k); setErr('') }} className="rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white">{add === k ? 'Close' : '＋ Add'}</button>}</div>
  const form = (k: 'review' | 'oneone' | 'document') => add === k && (
    <div className="mb-1 space-y-1.5 rounded-xl border border-blue-200 bg-blue-50 p-2">
      <input value={title} onChange={e => setTitle(e.target.value)} placeholder={k === 'document' ? 'Document (Ghana card, contract, guarantor form)' : k === 'review' ? 'Review period (e.g. 3-month review)' : 'Topic'} className={inp + ' w-full'} />
      {k === 'document' && <label className="block text-[11px] text-gray-600">Expires<input type="date" value={expires} onChange={e => setExpires(e.target.value)} className={inp + ' ml-2'} /></label>}
      {k === 'review' && <select value={rating} onChange={e => setRating(e.target.value)} className={inp + ' w-full'}><option value="">Rating (1 to 5)</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select>}
      <textarea value={body} onChange={e => setBody(e.target.value)} rows={3} placeholder={k === 'document' ? 'Notes (optional)' : 'What was said, agreed, or decided'} className={inp + ' w-full'} />
      {err && <p className="text-[12px] font-semibold text-red-600">{err}</p>}
      <button type="button" disabled={!title.trim()} onClick={save} className="w-full rounded-lg bg-blue-600 py-2 text-[14px] font-bold text-white disabled:opacity-40">Save</button>
    </div>)
  const box = 'divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white'
  const note = (r: R) => (
    <div key={r.id} className="flex items-start gap-2 px-2.5 py-1.5"><div className="min-w-0 flex-1"><p className="text-[13px] font-semibold text-gray-900">{r.title}{r.rating ? <span className="ml-1 text-amber-600">{'★'.repeat(r.rating)}</span> : null}</p><p className="text-[11px] text-gray-500">{r.day}</p>{r.body && <p className="whitespace-pre-line text-[12px] text-gray-700">{r.body}</p>}</div>{mgr && <button type="button" onClick={() => del(r.id)} className="text-[12px] font-bold text-red-500" aria-label="Delete">✕</button>}</div>)
  if (!rows) return <p className="p-4 text-center text-[13px] text-gray-400">Loading…</p>
  return (
    <div className="p-2">
      {st && (
        <div className="mb-2 space-y-2 rounded-xl border border-gray-200 bg-white p-2.5">
          <p className="text-[12px] font-bold uppercase text-gray-500">Starter checklist</p>
          {!st.enrolled ? (
            <div className="flex items-center justify-between gap-2"><p className="text-[12px] text-gray-600">Not started. Clocking in is open.</p>{st.mgr && <button type="button" onClick={starterStart} className="shrink-0 rounded-full bg-blue-600 px-2.5 py-1 text-[12px] font-bold text-white">Start the Starter checklist</button>}</div>
          ) : st.missing.length ? (
            <p className="text-[12px] font-semibold text-orange-700">{st.missing.length} first-shift item{st.missing.length === 1 ? '' : 's'} to tick before clocking in: {st.missing.join(', ')}.</p>
          ) : (
            <p className="text-[12px] font-semibold text-emerald-700">Every first-shift item is ticked. Clocking in is open.</p>
          )}
          {st.mgr && (
            <details>
              <summary className="cursor-pointer text-[12px] font-bold text-blue-700">Choose the first-shift items ({st.mandatory.length})</summary>
              <p className="mt-1 text-[11px] text-gray-500">Ticked items must be done before this person can clock in. Applies to every new starter.</p>
              <div className="mt-1 divide-y divide-gray-100 rounded-lg border border-gray-200">{st.all.map(t => (
                <label key={t} className="flex items-center gap-2 px-2 py-1.5 text-[12px]"><input type="checkbox" checked={st.mandatory.includes(t)} onChange={e => setFirstShift(t, e.target.checked)} className="h-4 w-4" />{t}</label>
              ))}</div>
            </details>
          )}
        </div>
      )}
      <div className="flex items-center justify-between"><p className="text-[12px] font-bold uppercase text-gray-500">Induction{ind.length ? ` · ${doneN}/${ind.length}` : ''}</p>{mgr && !ind.length && <button type="button" onClick={() => post({ kind: 'induction-start' })} className="rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white">Start checklist</button>}</div>
      {ind.length === 0 ? <p className="py-2 text-[12px] text-gray-400">No induction checklist yet.</p> : (
        <div className={box + ' mt-1'}>{ind.map(r => (
          <label key={r.id} className="flex items-center gap-2 px-2.5 py-1.5"><input type="checkbox" checked={r.done} disabled={!mgr} onChange={e => post({ id: r.id, done: e.target.checked })} className="h-4 w-4" /><span className={`text-[13px] ${r.done ? 'text-gray-400 line-through' : 'text-gray-900'}`}>{r.title}</span>{st?.mandatory.includes(r.title) && <span className="ml-auto shrink-0 rounded bg-orange-100 px-1 text-[10px] font-bold text-orange-800">first shift</span>}</label>))}</div>)}
      {head('ID and contract dates', 'document')}{form('document')}
      {docs.length === 0 ? <p className="py-1 text-[12px] text-gray-400">Nothing recorded.</p> : <div className={box}>{docs.map(r => { const d = r.expires ? daysTo(r.expires) : null; return (
        <div key={r.id} className="flex items-start gap-2 px-2.5 py-1.5"><div className="min-w-0 flex-1"><p className="text-[13px] font-semibold text-gray-900">{r.title}</p><p className={`text-[11px] ${d != null && d < 0 ? 'font-bold text-red-600' : d != null && d <= 30 ? 'font-bold text-orange-600' : 'text-gray-500'}`}>{r.expires ? (d! < 0 ? `Expired ${r.expires}` : `Expires ${r.expires} (${d} days)`) : 'No expiry'}</p>{r.body && <p className="text-[12px] text-gray-700">{r.body}</p>}</div>{mgr && <button type="button" onClick={() => del(r.id)} className="text-[12px] font-bold text-red-500" aria-label="Delete">✕</button>}</div>) })}</div>}
      {mgr && <>
        {head('Reviews', 'review')}{form('review')}{revs.length ? <div className={box}>{revs.map(note)}</div> : <p className="py-1 text-[12px] text-gray-400">No reviews yet.</p>}
        {head('One-to-one notes', 'oneone')}{form('oneone')}{ones.length ? <div className={box}>{ones.map(note)}</div> : <p className="py-1 text-[12px] text-gray-400">No notes yet.</p>}
        <p className="mt-2 text-[11px] text-gray-500">Reviews and notes are private: only the owner and Joe see them.</p>
      </>}
    </div>
  )
}
