'use client'
import { useState } from 'react'
import { shrinkPhoto } from '@/lib/shrinkPhoto'
import { BASE_KIND } from '@/lib/propertyKinds'

// A check of one property (21 Dec 2026): OK or Faulty, a note (needed when faulty) and a photo. It is saved in the property's history; a faulty one also marks the property as needing repair.
export type CheckProp = { id: number; name: string; last_check_at?: string | null; last_check_by?: string | null; last_check_result?: string | null; last_check_photo?: string | null; last_check_note?: string | null }
const stamp = (iso: string) => { const d = new Date(iso); return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)} ${d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(' ', '')}` }
type KindCheck = Record<string, { at: string; by: string | null; result: string | null }>
export default function PropertyCheckSheet({ p, kinds, kindChecks, onClose, onSaved }: { p: CheckProp; kinds: string[]; kindChecks: KindCheck; onClose: () => void; onSaved: () => void }) {
  const [result, setResult] = useState<'ok' | 'faulty'>('ok')
  const all = kinds.length ? kinds : [BASE_KIND]
  const [picked, setPicked] = useState<string[]>(all.length === 1 ? all : [])   // more than one kind: say which you checked
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState('')
  const [up, setUp] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  async function pick(f: File) {
    setUp(true); setErr('')
    try {
      const fd = new FormData(); fd.append('file', await shrinkPhoto(f))
      const r = await fetch('/api/announcements/upload', { method: 'POST', body: fd }), d = await r.json()
      if (!r.ok) throw new Error(d.error ?? 'Upload failed'); setPhoto(d.url)
    } catch (e) { setErr((e as Error).message) }
    setUp(false)
  }
  async function save() {
    if (!picked.length) { setErr('Choose what you checked.'); return }
    if (result === 'faulty' && note.trim().length < 3) { setErr('Say what is wrong with it.'); return }
    setBusy(true); setErr('')
    const head = { 'Content-Type': 'application/json' }
    // Faulty: the property is marked as needing repair first (its own history line says so), then the check is recorded with the photo.
    // Only an Equipment check says whether it works; dirt or bad arrangement does not make it need repair.
    const works = picked.includes(BASE_KIND)
    if (works && result === 'faulty') {
      const r = await fetch(`/api/properties/${p.id}`, { method: 'PATCH', headers: head, body: JSON.stringify({ availability: 'available', working: 'not_working', notWorkingReason: note.trim().slice(0, 120), confirm: 'both' }) })
      if (!r.ok) { const d = await r.json().catch(() => ({})); setBusy(false); setErr(d.error || 'Could not mark it as needing repair.'); return }
    } else if (works) {
      await fetch(`/api/properties/${p.id}`, { method: 'PATCH', headers: head, body: JSON.stringify({ availability: 'available', working: 'working', notWorkingReason: null, confirm: 'both' }) }).catch(() => null)
    }
    for (const k of picked) {
      const r = await fetch(`/api/properties/${p.id}/events`, { method: 'POST', headers: head, body: JSON.stringify({ kind: 'checked', result, note: note.trim(), photo_url: photo, check_kind: k }) }).catch(() => null)
      if (!r || !r.ok) { const d = await r?.json().catch(() => ({})); setBusy(false); setErr(`${k}: ${d?.error || 'could not save the check.'}`); setPicked(x => x.slice(x.indexOf(k))); return }   // the kinds before it are saved: only the rest stay ticked
    }
    setBusy(false)
    onSaved()
  }
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div className="max-h-[92vh] w-full space-y-3 overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2"><p className="min-w-0 truncate text-[17px] font-bold text-gray-900">Check: {p.name}</p><button type="button" onClick={onClose} className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-semibold text-gray-700">Close</button></div>
        {p.last_check_at && (
          <div className="rounded-xl bg-gray-50 p-2 text-[12px] text-gray-700">
            <p>Last check: <b className={p.last_check_result === 'faulty' ? 'text-red-700' : 'text-emerald-700'}>{p.last_check_result === 'faulty' ? 'Faulty' : 'OK'}</b> · {stamp(p.last_check_at)}{p.last_check_by ? ` · ${p.last_check_by}` : ''}{p.last_check_note && p.last_check_note !== 'OK' ? ` · ${p.last_check_note}` : ''}</p>
            {p.last_check_photo && <img src={p.last_check_photo} alt="" className="mt-1 h-20 w-20 rounded-lg border border-gray-200 object-cover" />}
          </div>)}
        <div>
          <p className="mb-1 text-sm font-semibold text-gray-700">What did you check?</p>
          <div className="flex flex-wrap gap-1.5">{all.map(k => { const on = picked.includes(k), c = kindChecks[k]; return (
            <button key={k} type="button" aria-pressed={on} onClick={() => setPicked(x => (on ? x.filter(y => y !== k) : [...x, k]))} className={`rounded-xl border px-3 py-1.5 text-left text-[13px] font-semibold ${on ? 'border-[#14213D] bg-[#14213D] text-white' : 'border-gray-300 bg-white text-gray-800'}`}>{k}<span className={`block text-[11px] font-normal ${on ? 'text-white/80' : c?.result === 'faulty' ? 'text-red-700' : 'text-gray-500'}`}>{c ? `${c.result === 'faulty' ? 'Faulty' : 'OK'} ${stamp(c.at)}` : 'never checked'}</span></button>) })}</div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setResult('ok')} className={`rounded-xl py-3 text-base font-bold ${result === 'ok' ? 'bg-emerald-600 text-white' : 'bg-gray-100 text-gray-700'}`}>✓ It is OK</button>
          <button type="button" onClick={() => setResult('faulty')} className={`rounded-xl py-3 text-base font-bold ${result === 'faulty' ? 'bg-red-600 text-white' : 'bg-gray-100 text-gray-700'}`}>⚠ Not OK</button>
        </div>
        <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} placeholder={result === 'faulty' ? 'What is wrong with it? (needed)' : 'A note (optional)'} className="w-full rounded-xl border border-gray-300 p-3 text-base text-gray-900 outline-none focus:ring-2 focus:ring-blue-400" />
        <div className="flex items-center gap-2">
          <label className="cursor-pointer rounded-xl bg-gray-100 px-3 py-2 text-sm font-semibold text-gray-700">{up ? 'Uploading…' : photo ? 'Change photo' : '📷 Photo'}
            <input type="file" accept="image/*" capture="environment" className="hidden" disabled={up} onChange={e => { const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = '' }} /></label>
          {photo && <img src={photo} alt="" className="h-12 w-12 rounded-lg border border-gray-200 object-cover" />}
        </div>
        {err && <p className="text-sm font-medium text-red-600">{err}</p>}
        <button type="button" disabled={busy || up} onClick={() => void save()} className="w-full rounded-xl bg-[#14213D] py-3.5 text-base font-bold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save the check'}</button>
      </div>
    </div>
  )
}
