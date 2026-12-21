'use client'
import { useEffect, useState } from 'react'

// The cover of the app (21 Dec 2026): a task the owner set to be done within N hours of clocking in, with "Blocks the app", is overdue and not done.
// Phone only for now: it covers the screen until the task is done. A person can open the task (the cover steps aside for three minutes) or tick a plain tap task right here.
type Item = { lawId: number; tileId: number; label: string; kind: string; dueMin: number; hours: number }
const SNOOZE = 'appBlockSnoozeUntil'
const hm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export default function AppBlock() {
  const [items, setItems] = useState<Item[]>([])
  const [busy, setBusy] = useState(false)
  const check = () => {
    if (window.location.pathname.startsWith('/login')) return
    let until = 0
    try { until = Number(sessionStorage.getItem(SNOOZE) ?? 0) } catch { /* private mode */ }
    if (Date.now() < until) return
    fetch('/api/app-block', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setItems((((j?.data ?? j)?.blocked) as Item[] | undefined) ?? [])).catch(() => {})
  }
  useEffect(() => {
    check()
    const t = setInterval(check, 60000), v = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', v); window.addEventListener('focus', v)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', v); window.removeEventListener('focus', v) }
  }, [])
  if (!items.length) return null
  const open = (i: Item) => {
    try { sessionStorage.setItem(SNOOZE, String(Date.now() + 3 * 60000)) } catch { /* private mode */ }
    setItems([])
    const d = { path: `/todo?tile=${i.tileId}`, handled: false }
    window.dispatchEvent(new CustomEvent('hub-open', { detail: d }))
    if (!d.handled) window.location.href = `/item?open=${encodeURIComponent(d.path)}`
  }
  const tick = async (i: Item) => {
    setBusy(true)
    await fetch('/api/daily-checks/tap', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tile_id: i.tileId, value: 'Done' }) }).catch(() => null)
    setBusy(false); check()
  }
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-red-950/90 p-4 print:hidden">
      <div className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-3xl bg-white p-4">
        <p className="text-lg font-extrabold text-red-700">⛔ The app is locked</p>
        <p className="text-sm text-gray-700">{items.length === 1 ? 'This task was due' : 'These tasks were due'} within {items[0].hours} hour{items[0].hours === 1 ? '' : 's'} of clocking in and {items.length === 1 ? 'is' : 'are'} not done. Do {items.length === 1 ? 'it' : 'them'} to carry on.</p>
        <ul className="space-y-2">{items.map(i => (
          <li key={i.lawId} className="rounded-xl bg-gray-50 p-2">
            <p className="text-sm font-bold text-[#14213D]">{i.label}</p>
            <p className="text-[12px] text-red-700">Was due at {hm(i.dueMin)}</p>
            <div className="mt-1.5 flex gap-2">
              {i.kind === 'tap' && <button type="button" disabled={busy} onClick={() => void tick(i)} className="flex-1 rounded-xl bg-green-600 py-2 text-sm font-bold text-white disabled:opacity-40">✓ Done</button>}
              <button type="button" onClick={() => open(i)} className="flex-1 rounded-xl bg-[#14213D] py-2 text-sm font-bold text-white">Open the task</button>
            </div>
          </li>))}</ul>
      </div>
    </div>
  )
}
