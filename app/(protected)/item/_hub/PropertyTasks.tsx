'use client'
import { useCallback, useEffect, useState } from 'react'
import { FormSheet, type FField } from './ListEngine'
import { staffLabel } from '@/lib/staffList'

// The one-off tasks of one property (24 Dec 2026): the open ones, each with Done, Change and Delete, and a button to add one.
// Finishing one that sent the property out marks it Away and makes the task to bring it back (see lib/propertyTasks.ts).
type T = { id: number; title: string; notes: string | null; assigned_to: string | null; due: string | null; due_time: string | null; remind_min: number | null; vendor: string | null; after_done: string | null; back_on: string | null; canEdit: boolean; canTick: boolean }
type D = { tasks: T[]; staff: string[]; vendors: string[] }
const REMIND: [string, string][] = [['0', 'At the time'], ['15', '15 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before'], ['120', '2 hours before'], ['-1', 'No reminder']]
const AFTER: [string, string][] = [['', 'Nothing changes'], ['away', 'It has left the shop: mark it Away'], ['back', 'It is back: mark it Available']]
const nice = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

export default function PropertyTasks({ id, name, onChanged, onStateChanged }: { id: number; name: string; onChanged: () => void; onStateChanged: () => void }) {
  const [d, setD] = useState<D | null>(null)
  const [form, setForm] = useState<T | 'new' | null>(null)
  const [err, setErr] = useState(''), [busy, setBusy] = useState(0)
  const load = useCallback(() => { fetch(`/api/property-tasks?property=${id}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { if (j?.tasks) setD(j); else setErr('Could not load its tasks.') }).catch(() => setErr('Could not load its tasks.')) }, [id])
  useEffect(load, [load])
  const send = async (method: string, body?: unknown, q = ''): Promise<string | null> => {
    const r = await fetch('/api/property-tasks' + q, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }).catch(() => null)
    if (!r || !r.ok) return (await r?.json().catch(() => null))?.error ?? 'Could not save.'
    window.dispatchEvent(new Event('my-day-changed'))
    return null
  }
  const act = async (t: T, go: () => Promise<string | null>, state: boolean) => { setBusy(t.id); setErr(''); const e = await go(); setBusy(0); if (e) { setErr(e); return } if (state) onStateChanged(); else { load(); onChanged() } }
  const now = new Date().toISOString(), late = (t: T) => !!t.due && (t.due < now.slice(0, 10) || (t.due === now.slice(0, 10) && !!t.due_time && t.due_time <= now.slice(11, 16)))
  const t = form && form !== 'new' ? form : null
  const fields: FField[] = [
    { key: 'title', label: 'What to do', kind: 'text', value: t?.title ?? '', hint: 'For example: Call Dela to come and fix it' },
    { key: 'who', label: 'Who does it', kind: 'select', value: t?.assigned_to ?? '', options: [['', 'Choose'], ...(d?.staff ?? []).map(n => [n, staffLabel(n)] as [string, string])] },
    { key: 'day', label: 'Day', kind: 'date', value: t?.due ?? now.slice(0, 10) },
    { key: 'time', label: 'Time (optional)', kind: 'time', value: t?.due_time ?? '' },
    { key: 'remind', label: 'Remind them', kind: 'select', value: String(t?.remind_min ?? 0), options: REMIND, hint: 'A card on their screen while the app is open. It needs a time.' },
    { key: 'vendor', label: 'Vendor or repairer (optional)', kind: 'text', value: t?.vendor ?? '', list: d?.vendors ?? [], hint: 'Pick a vendor or type a name.' },
    { key: 'after', label: 'When it is done', kind: 'select', value: t?.after_done ?? '', options: AFTER },
    { key: 'back', label: 'Bring it back on (if it leaves the shop)', kind: 'date', value: t?.back_on ?? '', hint: 'A task to bring it back is made for this day. Empty: 7 days after it left.' },
    { key: 'notes', label: 'Notes (optional)', kind: 'area', value: t?.notes ?? '' },
  ]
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
      {form && <FormSheet title={t ? `Change: ${t.title}` : `Task for ${name}`} fields={fields} onClose={() => setForm(null)}
        onSave={async v => { const e = await send(t ? 'PATCH' : 'POST', { ...v, ...(t ? { id: t.id } : { property: id }) }); if (!e) { load(); onChanged() } return e }} />}
    </div>
  )
}
