'use client'
import { useEffect, useState } from 'react'

type Info = { can: boolean; idle?: number; eligible?: boolean; last?: string }
const cap = (n: string) => n.charAt(0).toUpperCase() + n.slice(1)

// On a staff member's page, to their supervisor: the person is clocked in, not on break, and has done nothing at the shop for more than 30 minutes.
// Press Break puts them on break from now (the time is never backdated), counts it as no hours worked, and records a violation against them for not pressing Break.
export default function SupervisorBreak({ staffName }: { staffName: string }) {
  const [info, setInfo] = useState<Info | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [done, setDone] = useState('')
  const load = () => fetch(`/api/clock/supervisor-break?staff=${encodeURIComponent(staffName.toLowerCase())}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => setInfo(d?.data ?? d)).catch(() => {})
  useEffect(() => { setDone(''); setMsg(''); void load() }, [staffName]) // eslint-disable-line react-hooks/exhaustive-deps
  if (done) return <p className="mx-3 mt-2 rounded-xl bg-green-50 p-2 text-xs font-bold text-green-800">{done}</p>
  if (!info?.can || !info.eligible) return null
  async function go() {
    setBusy(true); setMsg('')
    const r = await fetch('/api/clock/supervisor-break', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ staff: staffName.toLowerCase() }) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setMsg(d.error ?? 'Could not put them on break.'); return }
    setDone(`${cap(staffName)} is on break from now. A violation was recorded for not pressing Break, and they were told.`); void load()
  }
  return (
    <div className="mx-3 mt-2 space-y-1.5 rounded-xl border-2 border-blue-300 bg-blue-50 p-2.5">
      <p className="text-xs font-extrabold text-blue-900">{cap(staffName)} has been away from the shop for {info.idle} minutes (last action {info.last}) and has not pressed Break.</p>
      <p className="text-[12px] text-gray-700">Break starts now: you cannot set the time they went out. The time on break is not counted as hours worked, and a violation is recorded against {cap(staffName)} for not pressing Break.</p>
      {msg && <p className="text-xs font-bold text-red-700">{msg}</p>}
      <button type="button" disabled={busy} onClick={() => void go()} className="w-full rounded-xl bg-blue-600 py-2 text-xs font-bold text-white disabled:opacity-40">{busy ? '…' : `Put ${cap(staffName)} on break`}</button>
    </div>
  )
}
