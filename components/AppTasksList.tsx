'use client'
import { useEffect, useState } from 'react'

// Guide > App tasks (15 Dec 2026): the app's own build list for the owner (parts unfinished, untested on a phone, or with a known limit).
// These are not shop work, so they are kept off the Tasks page. Tick one when it is dealt with.
type T = { id: number; title: string; notes: string | null; done: boolean; created_at: string; task_type: string | null; completed_at: string | null }
export default function AppTasksList() {
  const [rows, setRows] = useState<T[] | null>(null)
  const [show, setShow] = useState<'open' | 'done'>('open')
  const [openId, setOpenId] = useState<number | null>(null)
  const load = () => fetch('/api/tasks', { cache: 'no-store' }).then(r => (r.ok ? r.json() : [])).then(d => setRows((Array.isArray(d) ? d : d?.data ?? []).filter((t: T) => t.task_type === 'App task'))).catch(() => setRows([]))
  useEffect(() => { void load() }, [])
  async function tick(t: T) {
    await fetch(`/api/tasks/${t.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ done: !t.done }) }).catch(() => null)
    void load()
  }
  const list = (rows ?? []).filter(t => (show === 'done') === !!t.done).sort((a, b) => b.id - a.id)
  return (
    <div>
      <div className="flex items-center gap-1 border-b border-gray-200 bg-gray-50 px-1.5 py-0.5">
        {(['open', 'done'] as const).map(k => <button key={k} type="button" onClick={() => setShow(k)} className={`rounded-full px-2 text-[11px] font-bold leading-5 ${show === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{k === 'open' ? 'Open' : 'Dealt with'} {(rows ?? []).filter(t => (k === 'done') === !!t.done).length}</button>)}
      </div>
      {rows === null && <p className="px-2 py-3 text-[13px] text-gray-400">Loading…</p>}
      {rows && list.length === 0 && <p className="px-2 py-3 text-[13px] text-gray-500">Nothing here.</p>}
      {list.map(t => (
        <div key={t.id} className="border-b border-gray-100 px-1.5 py-0.5">
          <div className="flex items-center gap-1">
            <input type="checkbox" checked={!!t.done} onChange={() => void tick(t)} title="Dealt with" className="h-3.5 w-3.5 shrink-0" />
            <button type="button" onClick={() => setOpenId(o => (o === t.id ? null : t.id))} className="min-w-0 flex-1 truncate text-left text-[12px] text-gray-900">{t.title}</button>
            <span className="shrink-0 text-[10px] tabular-nums text-gray-400">#{t.id} · {new Date(t.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
          </div>
          {openId === t.id && t.notes && <p className="pb-1 pl-5 text-[11px] leading-snug text-gray-600">{t.notes}</p>}
        </div>
      ))}
    </div>
  )
}
