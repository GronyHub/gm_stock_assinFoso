'use client'
import { useState, useEffect, useRef } from 'react'
import { useSession } from 'next-auth/react'
import { usePolling } from '@/lib/usePolling'

type LogRow = { id: number; staff_name: string; action: string; details: string | null; created_at: string }

export default function ActivityToaster() {
  const { data: session, status } = useSession()
  const username = ((session?.user as any)?.username ?? session?.user?.name ?? '').toLowerCase()
  const lastIdRef = useRef<number | null>(null)
  const seededRef = useRef(false)
  const [toasts, setToasts] = useState<LogRow[]>([])
  const seenRef = useRef<Map<string, number>>(new Map())   // the same message shown a minute ago is not shown again (22 Dec 2026: three identical toasts stacked)

  async function poll() {
    try {
      const url = lastIdRef.current != null ? `/api/logs/recent?after=${lastIdRef.current}` : '/api/logs/recent'
      const res = await fetch(url)
      if (!res.ok) return
      const rows: LogRow[] = await res.json()
      if (!rows.length) return

      if (!seededRef.current) {
        // First call just establishes the baseline -- don't toast existing history.
        lastIdRef.current = rows[0].id
        seededRef.current = true
        return
      }

      lastIdRef.current = rows[rows.length - 1].id
      const now = Date.now(), fromOthers: LogRow[] = []
      for (const r of rows) {
        if ((r.staff_name ?? '').toLowerCase() === username) continue
        const k = `${(r.staff_name ?? '').toLowerCase()}|${r.action}|${r.details ?? ''}`, at = seenRef.current.get(k)
        if (at && now - at < 5 * 60000) continue
        seenRef.current.set(k, now); fromOthers.push(r)
      }
      if (fromOthers.length) {
        setToasts(prev => [...prev, ...fromOthers].slice(-3))
        fromOthers.forEach(r => {
          setTimeout(() => setToasts(prev => prev.filter(t => t.id !== r.id)), 6000)
        })
      }
    } catch {
      // silent -- a missed poll just means a delayed notification, not worth surfacing
    }
  }

  useEffect(() => { if (status === 'authenticated') poll() }, [status, username])
  // Mounted app-wide in the root layout, same story as LivePresence -- was
  // running unguarded on every open tab all day regardless of visibility.
  // 90s is well under Neon's 5-minute auto-suspend window, and since this
  // runs on literally every open tab app-wide, it alone could keep the
  // database from ever sleeping during a quiet moment. Bumped to the same
  // 10-minute "background data" tier used everywhere else in the app.
  usePolling(poll, 600000, status === 'authenticated')

  if (!toasts.length) return null

  return (
    <div className="fixed bottom-36 md:bottom-16 left-1/2 -translate-x-1/2 z-[300] flex flex-col gap-2 w-[92%] max-w-sm px-2">
      {toasts.map(t => (
        <div key={t.id}
          onClick={() => setToasts(prev => prev.filter(x => x.id !== t.id))}
          className="bg-gray-900/95 text-white text-xs rounded-xl px-3 py-2.5 shadow-lg flex items-start gap-2 cursor-pointer">
          <span className="text-base leading-none">🔔</span>
          <span className="min-w-0">
            <span className="font-semibold capitalize">{t.staff_name}</span>
            <span className="text-gray-300"> {t.action}</span>
            {t.details && <span className="text-gray-400"> — {t.details}</span>}
          </span>
        </div>
      ))}
    </div>
  )
}
