'use client'
import { useEffect, useState } from 'react'
import SnoozeChips from '@/components/SnoozeChips'
import { isSnoozed } from '@/lib/snooze'

const KEY = 'waitingBarSnooze'
// The ONE reminder that something is waiting (laws to sign, clock times, CCTV reviews, approvals, questions...). It is a small bar, never a pop-up over the work,
// and "Open" goes to "Waiting for me", where each thing is done. It can be put off from 30 minutes to 12 hours.
// It is a nudge, not a permanent bar (1 Dec 2026): it shows once a day, and again only when the urgent count goes UP, then fades after 15 seconds.
// The constant reminder is the red number on the Waiting tab at the bottom.
export default function WaitingBar() {
  const [total, setTotal] = useState(0)
  const [now, setNow] = useState(0)
  const [later, setLater] = useState(false)
  const [choose, setChoose] = useState(false)
  const [show, setShow] = useState(false)
  // Hidden while Waiting for me or Waiting for team is open: the page already says what is waiting.
  const [onPage, setOnPage] = useState(false)
  // Inside a page the hub shows in its right pane (a frame) the hub's own bar is the one to use: a second bar there could only reload the hub inside the frame.
  const [framed, setFramed] = useState(false)
  useEffect(() => { try { setFramed(window.self !== window.top) } catch { setFramed(true) } }, [])
  useEffect(() => { const h = (e: Event) => setOnPage(!!(e as CustomEvent).detail); window.addEventListener('waiting-view', h); return () => window.removeEventListener('waiting-view', h) }, [])
  useEffect(() => {
    if (window.location.pathname.startsWith('/login')) return
    let live = true
    const load = () => fetch('/api/my-day?count=1', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => {
      if (!live || !d) return
      const t = Number(d.total ?? 0), n = Number(d.now ?? 0)
      setTotal(t); setNow(n)
      try {
        const seen = Number(localStorage.getItem('waitingSeenUrgent') ?? '0'), day = new Date().toISOString().slice(0, 10)
        if (t > 0 && (n > seen || localStorage.getItem('waitingNudgeDay') !== day)) { setShow(true); localStorage.setItem('waitingNudgeDay', day) }
        localStorage.setItem('waitingSeenUrgent', String(n))
      } catch { /* ignore */ }
    }).catch(() => {})
    const tick = () => setLater(isSnoozed(KEY))
    load(); tick()
    const a = setInterval(load, 5 * 60 * 1000), b = setInterval(tick, 60000)
    return () => { live = false; clearInterval(a); clearInterval(b) }
  }, [])
  function open() {
    const ev = { path: '/my-day', handled: false }
    window.dispatchEvent(new CustomEvent('hub-open', { detail: ev }))
    if (!ev.handled) window.location.href = '/item?open=' + encodeURIComponent('/my-day')
  }
  useEffect(() => { if (!show) return; const t = setTimeout(() => setShow(false), 15000); return () => clearTimeout(t) }, [show, total, now])
  if (total <= 0 || later || onPage || framed || !show) return null
  return (
    <div className="fixed bottom-[3.75rem] left-2 right-0 z-[60] sm:bottom-3 sm:left-24 flex justify-center px-3 print:hidden">
      <div className={`w-full max-w-sm rounded-xl border bg-white p-2 shadow-xl ${now ? 'border-red-300' : 'border-amber-300'}`}>
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-xs font-bold text-gray-900">📋 {total} waiting{now ? <span className="text-red-700"> · {now} urgent</span> : null}</p>
          <button type="button" onClick={() => { setShow(false); open() }} className="shrink-0 rounded-lg bg-green-600 px-2.5 py-1 text-xs font-bold text-white">Open</button>
          <button type="button" onClick={() => setChoose(c => !c)} className="shrink-0 rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-bold text-gray-700">Later</button>
        </div>
        {choose && <div className="mt-2"><SnoozeChips storageKey={KEY} title="Remind me in" onDone={() => { setLater(true); setChoose(false) }} /></div>}
      </div>
    </div>
  )
}
