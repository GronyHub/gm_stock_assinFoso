'use client'
import { useState } from 'react'
import { shrinkPhoto } from '@/lib/shrinkPhoto'

// A photo of a property, taken with the camera like the live check page. Saved on the property (PATCH photo_url), so the
// Properties sheet and the expense sheet show the same picture. Change and Remove are there once a photo exists.
export default function PropertyPhoto({ id, url, onChanged }: { id: number; url: string | null; onChanged: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function save(photo_url: string | null) {
    const r = await fetch(`/api/properties/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ photo_url }) })
    if (!r.ok) throw new Error(photo_url ? 'The photo could not be saved.' : 'The photo could not be removed.')
  }

  async function sendPhoto(f: File) {
    setBusy(true); setErr('')
    try {
      const fd = new FormData(); fd.append('file', await shrinkPhoto(f))
      const up = await fetch('/api/announcements/upload', { method: 'POST', body: fd }), ud = await up.json()
      if (!up.ok) throw new Error(ud.error ?? 'Upload failed')
      await save(ud.url)
      onChanged()
    } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }

  async function remove() {
    if (!window.confirm('Remove this photo?')) return
    setBusy(true); setErr('')
    try { await save(null); onChanged() } catch (e) { setErr((e as Error).message) }
    setBusy(false)
  }

  const pick = (
    <input type="file" accept="image/*" capture="environment" className="hidden" disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) void sendPhoto(f); e.target.value = '' }} />
  )

  return (
    <div className="space-y-2">
      <p className="text-[13px] font-semibold text-gray-700">Photo</p>
      {url ? (
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="Photo of the property" className="h-24 w-24 rounded-lg border border-gray-200 object-cover" />
          <div className="flex flex-col gap-2">
            <label className="cursor-pointer rounded-lg bg-white px-3 py-1.5 text-[13px] font-semibold text-gray-800 ring-1 ring-gray-300">Change photo{pick}</label>
            <button type="button" disabled={busy} onClick={() => void remove()} className="rounded-lg bg-white px-3 py-1.5 text-[13px] font-semibold text-red-700 ring-1 ring-gray-300 disabled:opacity-40">Remove photo</button>
          </div>
        </div>
      ) : (
        <label className="inline-flex cursor-pointer items-center rounded-xl bg-white px-4 py-2.5 text-[14px] font-semibold text-gray-800 ring-1 ring-gray-300">{busy ? 'Saving photo…' : '📷 Take or add a photo'}{pick}</label>
      )}
      {err && <p className="text-[12px] font-medium text-red-600">{err}</p>}
    </div>
  )
}
