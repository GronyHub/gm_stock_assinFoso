'use client'
import { useState } from 'react'
import { shrinkPhoto } from '@/lib/shrinkPhoto'
import { useJson } from './HubListKit'

// The property history and photo for an expense that bought equipment the shop keeps.
// Shows every recorded change (state changes are written automatically, with date and time),
// lets the owner add earlier history with its own date and time, and holds a photo taken like the live check page.
type Ev = { id: number; at: string; kind: string; note: string; by: string | null; result: string | null; photo_url: string | null; check_kind: string | null }
type Hist = { property: { id: number; photo_url: string | null } | null; events: Ev[] }

const KIND_LABEL: Record<string, string> = {
  change: 'State changed', checked: 'Checked', note: 'Note', repair_sent: 'Sent for repair', repaired: 'Repaired', moved: 'Moved',
  lost: 'Lost', found: 'Found', sold: 'Sold', other: 'Other', task: 'Task', task_done: 'Task done',
}
const ADD_KINDS = ['note', 'repair_sent', 'repaired', 'moved', 'lost', 'found', 'sold', 'other']
const box = 'w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-base text-gray-900 outline-none focus:ring-2 focus:ring-blue-400'
const lab = 'mb-1 block text-sm font-semibold text-gray-700'

function when(at: string) {
  const d = new Date(at)
  return isNaN(d.getTime()) ? at : d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function ExpenseHistory({ expenseId }: { expenseId: number }) {
  const { data, loading, failed, reload } = useJson<Hist>(`/api/expense-history?expense=${expenseId}`, { property: null, events: [] })
  const prop = data.property
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [kind, setKind] = useState('note')
  const [note, setNote] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [photoOpen, setPhotoOpen] = useState(false)

  async function sendPhoto(f: File) {
    if (!prop) return
    setBusy(true); setErr('')
    try {
      const fd = new FormData(); fd.append('file', await shrinkPhoto(f))
      const up = await fetch('/api/announcements/upload', { method: 'POST', body: fd }), ud = await up.json()
      if (!up.ok) throw new Error(ud.error ?? 'Upload failed')
      const r = await fetch(`/api/properties/${prop.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photo_url: ud.url }) })
      if (!r.ok) throw new Error('The photo could not be saved.')
      reload()
    } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }

  async function removePhoto() {
    if (!prop || !window.confirm('Remove this photo?')) return
    setBusy(true); setErr('')
    const r = await fetch(`/api/properties/${prop.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photo_url: null }) })
    if (!r.ok) setErr('The photo could not be removed.')
    reload(); setBusy(false)
  }

  async function addEntry() {
    if (!prop) return
    setBusy(true); setErr('')
    const at = date ? (time ? `${date}T${time}` : date) : undefined
    const r = await fetch(`/api/properties/${prop.id}/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, note, at }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) { setErr(d.error ?? 'Could not add the entry.'); setBusy(false); return }
    setNote(''); setDate(''); setTime(''); setKind('note')
    reload(); setBusy(false)
  }

  return (
    <section className="space-y-3 rounded-xl bg-gray-50 p-3">
      <h3 className="text-base font-bold text-gray-900">Property history and photo</h3>
      {loading && !prop && <p className="text-sm text-gray-500">Loading…</p>}
      {failed && <p className="text-sm font-medium text-red-600">The history could not be loaded. Try again later.</p>}
      {!loading && !failed && !prop && (
        <p className="text-sm text-gray-600">This expense is not a property yet, so it has no history or photo. Tick “Property” above and save; its history and photo appear here after that.</p>
      )}
      {prop && (<>
        <div className="space-y-2">
          <p className={lab}>Photo</p>
          {prop.photo_url ? (
            <div className="flex items-start gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={prop.photo_url} alt="Photo of the property" className="h-28 w-28 rounded-lg border border-gray-200 object-cover" />
              <div className="flex flex-col gap-2">
                <label className="cursor-pointer rounded-lg bg-white px-3 py-2 text-sm font-semibold text-gray-800 ring-1 ring-gray-300">
                  Change photo
                  <input type="file" accept="image/*" capture="environment" className="hidden" disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) void sendPhoto(f); e.target.value = '' }} />
                </label>
                <button type="button" disabled={busy} onClick={() => void removePhoto()} className="rounded-lg bg-white px-3 py-2 text-sm font-semibold text-red-700 ring-1 ring-gray-300 disabled:opacity-40">Remove photo</button>
              </div>
            </div>
          ) : (
            <label className="inline-flex cursor-pointer items-center rounded-xl bg-white px-4 py-3 text-base font-semibold text-gray-800 ring-1 ring-gray-300">
              {busy ? 'Saving photo…' : '📷 Take or add a photo'}
              <input type="file" accept="image/*" capture="environment" className="hidden" disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) void sendPhoto(f); e.target.value = '' }} />
            </label>
          )}
        </div>

        <div className="space-y-2">
          <p className={lab}>History (newest first)</p>
          {data.events.length === 0 && <p className="text-sm text-gray-500">No history yet.</p>}
          <ul className="divide-y divide-gray-200 rounded-lg bg-white">
            {data.events.map(ev => (
              <li key={ev.id} className="space-y-1 p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold text-gray-900">{KIND_LABEL[ev.kind] ?? ev.kind}{ev.result ? ` · ${ev.result === 'faulty' ? 'Faulty' : 'OK'}` : ''}</span>
                  <span className="text-xs text-gray-500">{when(ev.at)}{ev.by ? ` · ${ev.by}` : ''}</span>
                </div>
                {ev.note && <p className="text-sm text-gray-800">{ev.note}</p>}
                {ev.photo_url && <img src={ev.photo_url} alt="" className="h-20 w-20 rounded-md border border-gray-200 object-cover" />}
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2">
          <button type="button" onClick={() => setPhotoOpen(o => !o)} className="text-sm font-semibold text-sky-800 underline">{photoOpen ? 'Hide adding earlier history' : '＋ Add earlier history'}</button>
          {photoOpen && (
            <div className="space-y-2 rounded-lg bg-white p-3">
              <select value={kind} onChange={e => setKind(e.target.value)} aria-label="Kind of history" className={box}>
                {ADD_KINDS.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </select>
              <textarea value={note} onChange={e => setNote(e.target.value)} placeholder="What happened? For example: went for repair to the shop in town" rows={2} className={box} />
              <div className="grid grid-cols-2 gap-2">
                <input type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="When it happened (date, optional)" className={box} />
                <input type="time" value={time} onChange={e => setTime(e.target.value)} aria-label="When it happened (time, optional)" disabled={!date} className={box} />
              </div>
              <p className="text-xs text-gray-500">Leave the date empty to record it as now. Pick a date (and time) for something that happened earlier.</p>
              <button type="button" disabled={busy || note.trim().length < 3} onClick={() => void addEntry()} className="w-full rounded-xl bg-sky-600 py-3 text-base font-semibold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Add to history'}</button>
            </div>
          )}
        </div>
        {err && <p className="text-sm font-medium text-red-600">{err}</p>}
      </>)}
    </section>
  )
}
