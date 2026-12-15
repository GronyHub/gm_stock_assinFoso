'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import SubPages from '@/app/(protected)/item/_hub/SubPages'
import { ADS } from '@/app/(protected)/item/_components/AdvertVideos'
import AdvertStatusPanel from '@/app/(protected)/item/_components/AdvertStatusPanel'
import ItemPhotoFinder from '@/app/(protected)/item/_components/ItemPhotoFinder'

// Advert files (14 Dec 2026): the shop's finished advert files in one place, for every staff member: Audio, Photos and Videos to play, view,
// download and send on WhatsApp; and the Google Drive folders that hold the Photoshop masters (On Drive). Grony, Joe and Bino add files;
// Grony and Joe delete them and set the Drive links. Big photos are shrunk on the phone before they are sent, so the page stays quick.
type F = { id: number; kind: 'audio' | 'photo' | 'video'; name: string; url: string; size: number | null; uploaded_by: string | null; created_at: string; content_type: string | null }
type Link = { label: string; url: string }
const mb = (b: number | null) => (b ? (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`) : '')
const day = (s: string) => new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
const btn = 'shrink-0 rounded px-1.5 text-[11px] font-bold leading-5'

// A photo over 3 MB is redrawn at 2400 px on its long side as a JPEG: an 80 MB banner becomes about 1 MB and still prints a good A4.
async function shrink(f: File): Promise<File> {
  if (!f.type.startsWith('image/') || f.size < 3 * 1048576 || f.type === 'image/gif') return f
  try {
    const bmp = await createImageBitmap(f)
    const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height))
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k)
    c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
    const blob: Blob | null = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85))
    return blob ? new File([blob], f.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }) : f
  } catch { return f }
}
async function shareFile(url: string, name: string, type: string, setMsg: (s: string) => void) {
  try {
    const blob = await (await fetch(url)).blob()
    const file = new File([blob], name, { type: type || blob.type })
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
    if (nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], title: name }); return }
    setMsg('Sending a file is not available on this device. Use ⬇ Download, then send it from WhatsApp.')
  } catch { /* cancelled */ }
}

export default function AdvertFilesPage() {
  const [files, setFiles] = useState<F[] | null>(null)
  const [drive, setDrive] = useState<Link[]>([])
  const [canAdd, setCanAdd] = useState(false)
  const [canDelete, setCanDelete] = useState(false)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const say = (t: string) => { setMsg(t); setTimeout(() => setMsg(''), 5000) }
  const load = useCallback(() => {
    fetch('/api/advert-files', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => {
      const d = j?.data ?? j; setFiles(d?.files ?? []); setDrive(d?.drive ?? []); setCanAdd(!!d?.canAdd); setCanDelete(!!d?.canDelete)
    }).catch(() => setFiles([]))
  }, [])
  useEffect(load, [load])

  async function upload(list: FileList | null) {
    if (!list?.length) return
    const all = Array.from(list)
    for (let i = 0; i < all.length; i++) {
      setBusy(`Sending ${i + 1} of ${all.length}…`)
      const fd = new FormData(); fd.append('file', await shrink(all[i]))
      const r = await fetch('/api/advert-files', { method: 'POST', body: fd }).catch(() => null)
      if (!r || !r.ok) { const j = await r?.json().catch(() => null); say(j?.error ?? `${all[i].name} could not be sent.`); break }
    }
    setBusy(''); load()
  }
  async function rename(f: F) {
    const name = window.prompt('Name it by the service it advertises:', f.name)?.trim(); if (!name || name === f.name) return
    const r = await fetch('/api/advert-files', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: f.id, name }) }).catch(() => null)
    if (!r?.ok) say('Could not rename it.'); load()
  }
  async function remove(f: F) {
    if (!window.confirm(`Delete "${f.name}" for everyone?`)) return
    const r = await fetch(`/api/advert-files?id=${f.id}`, { method: 'DELETE' }).catch(() => null)
    if (!r?.ok) say('Could not delete it.'); load()
  }
  async function editDrive() {
    const text = window.prompt('Drive folders, one per line as: Name | link', drive.map(d => `${d.label} | ${d.url}`).join('\n'))
    if (text == null) return
    const list = text.split('\n').map(l => l.split('|').map(x => x.trim())).filter(x => x[0] && x[1]).map(([label, url]) => ({ label, url }))
    const r = await fetch('/api/advert-files', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ drive: list }) }).catch(() => null)
    if (!r?.ok) say('Links must be Google Drive links.'); load()
  }

  const list = (kind: F['kind']) => {
    const rows = (files ?? []).filter(f => f.kind === kind)
    const accept = kind === 'audio' ? 'audio/*' : kind === 'photo' ? 'image/*' : 'video/*'
    return (
      <div>
        {canAdd && <AddRow accept={accept} busy={busy} onPick={upload} hint={kind === 'photo' ? 'Big photos are made smaller before sending.' : 'Up to 60 MB each.'} />}
        {files === null && <p className="px-2 py-3 text-[13px] text-gray-400">Loading…</p>}
        {files && rows.length === 0 && kind !== 'video' && <p className="px-2 py-3 text-[13px] text-gray-500">No {kind === 'audio' ? 'audio' : 'photo'} adverts yet.{canAdd ? ' Add them with the button above (from your phone or Google Drive).' : ''}</p>}
        {rows.map(f => (
          <div key={f.id} className="border-b border-gray-100 px-1.5 py-1">
            <div className="flex items-center gap-1">
              <p className="min-w-0 flex-1 truncate text-[12px] font-semibold text-gray-900" title={f.name}>{f.name}</p>
              <span className="shrink-0 text-[10px] text-gray-400">{mb(f.size)} · {day(f.created_at)}</span>
              <a href={f.url} download={f.name} className={`${btn} bg-gray-100 text-gray-700`} title="Download">⬇</a>
              <button type="button" onClick={() => void shareFile(f.url, f.name, f.content_type ?? '', say)} className={`${btn} bg-green-600 text-white`} title="Send on WhatsApp">Send</button>
              {canAdd && <button type="button" onClick={() => void rename(f)} className={`${btn} bg-gray-100 text-gray-700`} title="Rename">✎</button>}
              {canDelete && <button type="button" onClick={() => void remove(f)} className={`${btn} bg-red-50 text-red-600`} title="Delete">✕</button>}
            </div>
            {kind === 'audio' && <audio controls preload="none" src={f.url} className="mt-0.5 h-8 w-full" />}
            {kind === 'photo' && <a href={f.url} target="_blank" rel="noreferrer"><img src={f.url} alt={f.name} loading="lazy" className="mt-0.5 max-h-40 w-auto rounded border border-gray-200" /></a>}
            {kind === 'video' && <video controls preload="none" src={f.url} className="mt-0.5 max-h-56 w-full rounded bg-black" />}
          </div>
        ))}
        {kind === 'video' && (<>
          <p className="bg-gray-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-gray-500">The shop's ready-made advert videos</p>
          {ADS.map(a => (
            <div key={a.key} className="flex items-center gap-1 border-b border-gray-100 px-1.5 py-1">
              <p className="min-w-0 flex-1 truncate text-[12px] text-gray-900">{a.icon} {a.title}</p>
              <a href={`/adverts/${a.file}`} target="_blank" rel="noreferrer" className={`${btn} bg-gray-100 text-gray-700`} title="Play">▶</a>
              <a href={`/adverts/${a.file}`} download className={`${btn} bg-gray-100 text-gray-700`} title="Download">⬇</a>
              <button type="button" onClick={() => void shareFile(`/adverts/${a.file}`, a.file, 'video/mp4', say)} className={`${btn} bg-green-600 text-white`}>Send</button>
            </div>))}
        </>)}
      </div>
    )
  }
  const n = (k: F['kind']) => (files ?? []).filter(f => f.kind === k).length
  return (
    <div>
      {msg && <p className="mx-1.5 my-1 rounded bg-gray-900 px-2 py-1 text-[12px] text-white">{msg}</p>}
      <SubPages pages={[
        { key: 'audio', label: `Audio ${n('audio') || ''}`.trim(), node: list('audio') },
        { key: 'photo', label: `Photos ${n('photo') || ''}`.trim(), node: list('photo') },
        { key: 'video', label: `Videos ${n('video') + ADS.length}`, node: list('video') },
        { key: 'status', label: 'Status', node: <div className="p-1"><AdvertStatusPanel /></div> },
        { key: 'itemphotos', label: 'Item photos', node: <div className="p-1"><ItemPhotoFinder /></div> },
        { key: 'drive', label: 'On Drive', node: (
          <div>
            <p className="px-1.5 py-1 text-[11px] text-gray-500">The Photoshop masters and the full-size originals stay on Google Drive. These open only for Google accounts the folder is shared with.</p>
            {drive.map(d => <a key={d.url} href={d.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 border-b border-gray-100 px-1.5 py-1.5 text-[12px] font-semibold text-blue-700">📁 <span className="min-w-0 flex-1 truncate">{d.label}</span><span aria-hidden="true">↗</span></a>)}
            {canDelete && <button type="button" onClick={() => void editDrive()} className="m-1.5 rounded bg-gray-100 px-2 py-1 text-[11px] font-bold text-gray-700">✎ Change the Drive links</button>}
          </div>) },
      ]} />
    </div>
  )
}

function AddRow({ accept, busy, onPick, hint }: { accept: string; busy: string; onPick: (l: FileList | null) => void; hint: string }) {
  const input = useRef<HTMLInputElement | null>(null)
  return (
    <div className="flex items-center gap-2 border-b border-gray-200 bg-gray-50 px-1.5 py-1">
      <button type="button" disabled={!!busy} onClick={() => input.current?.click()} className="rounded bg-[#14213D] px-2 py-0.5 text-[11px] font-bold text-white disabled:opacity-40">＋ Add</button>
      <span className="min-w-0 flex-1 truncate text-[10px] text-gray-500">{busy || hint}</span>
      <input ref={input} type="file" accept={accept} multiple hidden onChange={e => { onPick(e.target.files); e.target.value = '' }} />
    </div>
  )
}
