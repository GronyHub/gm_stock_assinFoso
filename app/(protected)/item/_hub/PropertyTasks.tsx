'use client'
import { useCallback, useEffect, useState } from 'react'
import { FormSheet } from './ListEngine'
import { staffLabel } from '@/lib/staffList'
import { propTaskFields, propTaskLate as late, sendPropTask as send, type PropTask as T, type PropTaskData as D } from '@/lib/propertyTaskForm'

// The one-off tasks of one property (24 Dec 2026): the open ones, each with Done, Change and Delete, and a button to add one.
// Finishing one that sent the property out marks it Away and makes the task to bring it back (see lib/propertyTasks.ts).
const nice = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

export default function PropertyTasks({ id, name, onChanged, onStateChanged }: { id: number; name: string; onChanged: () => void; onStateChanged: () => void }) {
  const [d, setD] = useState<D | null>(null)
  const [form, setForm] = useState<T | 'new' | null>(null)
  const [err, setErr] = useState(''), [busy, setBusy] = useState(0)
  const load = useCallback(() => { fetch(`/api/property-tasks?property=${id}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { if (j?.tasks) setD(j); else setErr('Could not load its tasks.') }).catch(() => setErr('Could not load its tasks.')) }, [id])
  useEffect(load, [load])
  const act = async (t: T, go: () => Promise<string | null>, state: boolean) => { setBusy(t.id); setErr(''); const e = await go(); setBusy(0); if (e) { setErr(e); return } if (state) onStateChanged(); else { load(); onChanged() } }
  const t = form && form !== 'new' ? form : null
  return (
    <div className="space-y-2 border-t border-gray-200 pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-gray-900">Tasks for it{d ? ` (${d.tasks.length})` : ''}</p>
        <button type="button" disabled={!d} onClick={() => setForm('new')} className="rounded-full bg-[#14213D] px-3 py-1 text-[13px] font-bold text-white disabled:opacity-40">＋ Task</button>
      </div>
      {err && <p className="text-[13px] font-semibold text-red-600">{err}</p>}
      {d?.tasks.map(x => (
        <div key={x.id} className={`space-y-1 rounded-lg border p-2 ${late(x) ? 'border-red-300 bg-red-50' : 'border-gray-200'}`}>
          <p className="text-[14px] font-semibold text-gray-900">{x.title}</p>
          <p className={`text-[12px] ${late(x) ? 'font-semibold text-red-700' : 'text-gray-600'}`}>{x.assigned_to ? staffLabel(x.assigned_to) : 'Nobody'}{x.due ? ` · ${nice(x.due)}` : ''}{x.due_time ? ` ${x.due_time}` : ''}{late(x) ? ' · late' : ''}{x.vendor ? ` · ${x.vendor}` : ''}</p>
          {x.after_done && <p className="text-[12px] text-gray-500">When done: {x.after_done === 'away' ? 'marked Away, and a task to bring it back is made' : 'marked Available'}</p>}
          {x.notes && <p className="text-[12px] text-gray-600">{x.notes}</p>}
          <div className="flex gap-1.5">
            {x.canTick && <button type="button" disabled={busy === x.id} onClick={() => void act(x, () => send('PATCH', { id: x.id, done: true }), !!x.after_done)} className="rounded-lg bg-emerald-600 px-3 py-1 text-[13px] font-bold text-white disabled:opacity-40">✓ Done</button>}
            {x.canEdit && <button type="button" onClick={() => setForm(x)} className="rounded-lg bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-800">Change</button>}
            {x.canEdit && <button type="button" disabled={busy === x.id} onClick={() => { if (confirm(`Delete "${x.title}"?`)) void act(x, () => send('DELETE', undefined, `?id=${x.id}`), false) }} className="rounded-lg bg-gray-100 px-3 py-1 text-[13px] font-semibold text-red-700">Delete</button>}
          </div>
        </div>
      ))}
      {form && <FormSheet title={t ? `Change: ${t.title}` : `Task for ${name}`} fields={d ? propTaskFields(d, t) : []} onClose={() => setForm(null)}
        onSave={async v => { const e = await send(t ? 'PATCH' : 'POST', { ...v, ...(t ? { id: t.id } : { property: id }) }); if (!e) { load(); onChanged() } return e }} />}
    </div>
  )
}
