'use client'
import { useCallback, useEffect, useState } from 'react'

// The shop notice board (137, 2 Jan 2027): shown at the top of Tasks and notices. Everyone reads it. The owner and Joe write a notice and take it down.
type Notice = { id: number; title: string; body: string | null; created_by: string | null; created_at: string; show_until: string | null }
const inp = 'rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-[13px]'
const when = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
export default function NoticeBoard() {
  const [rows, setRows] = useState<Notice[] | null>(null)
  const [mgr, setMgr] = useState(false)
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState(''), [body, setBody] = useState(''), [until, setUntil] = useState('')
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const j = await fetch('/api/notices', { cache: 'no-store' }).then(r => r.json()).catch(() => null)
    setRows(j?.rows ?? []); setMgr(!!j?.mgr)
  }, [])
  useEffect(() => { void load() }, [load])
  const save = async () => {
    const r = await fetch('/api/notices', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, body, show_until: until || null }) }).catch(() => null)
    if (!r?.ok) { setErr((await r?.json().catch(() => null))?.error ?? 'Could not save.'); return }
    setTitle(''); setBody(''); setUntil(''); setAdding(false); setErr(''); void load()
  }
  const take = async (id: number) => {
    if (!confirm('Take this notice down?')) return
    await fetch('/api/notices?id=' + id, { method: 'DELETE' }).catch(() => null); void load()
  }
  if (!rows) return null
  return (
    <section className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-2.5">
      <div className="mb-1 flex items-center justify-between">
        <p className="text-[12px] font-extrabold uppercase tracking-wide text-amber-900">📌 Notices</p>
        {mgr && !adding && <button type="button" onClick={() => setAdding(true)} className="rounded-full bg-amber-600 px-2.5 py-0.5 text-[12px] font-bold text-white">+ Notice</button>}
      </div>
      {rows.length === 0 && !adding && <p className="text-[12px] text-amber-900/70">No notices.</p>}
      <ul className="space-y-1.5">{rows.map(n => (
        <li key={n.id} className="rounded-lg bg-white px-2.5 py-1.5">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-bold text-gray-900">{n.title}</p>
              {n.body && <p className="whitespace-pre-line text-[12px] text-gray-700">{n.body}</p>}
              <p className="text-[11px] text-gray-500">{when(n.created_at)}{n.created_by ? ` · ${n.created_by.charAt(0).toUpperCase() + n.created_by.slice(1)}` : ''}{n.show_until ? ` · until ${when(n.show_until)}` : ''}</p>
            </div>
            {mgr && <button type="button" onClick={() => take(n.id)} className="shrink-0 rounded border border-red-200 px-1.5 text-[11px] font-semibold text-red-700">Remove</button>}
          </div>
        </li>))}</ul>
      {mgr && adding && (
        <div className="mt-2 space-y-1.5 rounded-lg border border-amber-300 bg-white p-2">
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder="The notice (short)" className={inp + ' w-full'} />
          <textarea value={body} onChange={e => setBody(e.target.value)} rows={2} placeholder="More detail (optional)" className={inp + ' w-full'} />
          <label className="block text-[12px] text-gray-700">Show until (optional) <input type="date" value={until} onChange={e => setUntil(e.target.value)} className={inp + ' ml-1'} /></label>
          {err && <p className="text-[12px] font-semibold text-red-600">{err}</p>}
          <div className="flex gap-2"><button type="button" onClick={() => { setAdding(false); setErr('') }} className="flex-1 rounded-lg border border-gray-300 py-1.5 text-[13px]">Cancel</button><button type="button" disabled={!title.trim()} onClick={save} className="flex-1 rounded-lg bg-amber-600 py-1.5 text-[13px] font-bold text-white disabled:opacity-40">Post notice</button></div>
        </div>
      )}
    </section>
  )
}
