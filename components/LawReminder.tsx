'use client'
import { SNOOZE_OPTIONS } from '@/components/SnoozeChips'
import { snooze } from '@/lib/snooze'
import { useEffect, useState } from 'react'
import { useFeatures } from '@/lib/useFeatures'

type Item = { aloud?: boolean; id: number; code: string | null; title: string | null; violation: string; message?: string; confirm?: 'tick' | 'ok' | 'sign'; place?: 'popup' | 'banner'; snooze?: boolean }
const SNOOZE = 'lawReminderSnoozeUntil'
// The laws must be confirmed before the day ends (the app checks at 19:25), so a snooze never runs past 19:15 Ghana time (UTC).
const LAST_MIN = 19 * 60 + 15
const snoozeChoices = () => { const d = new Date(), now = d.getUTCHours() * 60 + d.getUTCMinutes(); return SNOOZE_OPTIONS.filter(o => now + o.minutes <= LAST_MIN) }

// Standing orders as reminders: the ones needed before work starts show after login; the ones about selling show after the person's first sale
// of the day. The laws are statutory (nobody signs them): this is the moment they apply, and the tick only says they were read.
export default function LawReminder() {
  const features = useFeatures()   // Settings > Switches
  const [data, setData] = useState<{ stage: 'login' | 'first_sale' | 'midday' | 'time' | 'overdue'; laws: Item[] } | null>(null)
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [signed, setSigned] = useState('')
  // Read aloud (2 Jan 2027): a reminder the owner set to be read aloud is spoken when it shows.
  useEffect(() => {
    if (!data || typeof window === 'undefined' || !('speechSynthesis' in window)) return
    for (const l of data.laws) if (l.aloud) window.speechSynthesis.speak(new SpeechSynthesisUtterance(`${l.title ?? ''}. ${l.violation ?? ''}`.trim()))
  }, [data])
  useEffect(() => {
    if (window.location.pathname.startsWith('/login')) return
    let live = true
    const check = () => {
      let until = 0
      try { until = Number(localStorage.getItem(SNOOZE) ?? 0) } catch { /* private mode */ }
      if (Date.now() < until) return
      fetch('/api/law-reminders', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => { if (live && d?.stage && d.laws?.length) setData(d) }).catch(() => {})
    }
    check()
    const t = setInterval(check, 3 * 60 * 1000)
    return () => { live = false; clearInterval(t) }
  }, [])
  if (!data) return null
  if (!features.law_reminder) return null
  async function confirm() {
    if (!data) return
    setBusy(true)
    await fetch('/api/law-reminders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: data.laws.map(l => l.id), stage: data.stage }) }).catch(() => {})
    setBusy(false); setData(null); setAgree(false); setSigned('')
  }
  const needTick = data.laws.some(l => (l.confirm ?? 'tick') === 'tick'), needSign = data.laws.some(l => l.confirm === 'sign')
  const canGo = (!needTick || agree) && (!needSign || signed.trim().length >= 2)
  const canSnooze = data.laws.every(l => l.snooze !== false)
  const banner = data.laws.every(l => l.place === 'banner')
  const heading = data.stage === 'login' ? '☀️ Before you start work' : data.stage === 'midday' ? '🕐 Reminder again' : data.stage === 'time' ? '⏰ Reminder' : data.stage === 'overdue' ? '⚠️ Overdue' : '🛒 After your first sale'
  const rows = data.laws.map(l => (<li key={l.id} className="rounded-xl bg-gray-50 p-2 text-sm"><b className="text-[#14213D]">{l.code} {l.title}</b>{l.message && <span className="block text-[13px] text-gray-900">{l.message}</span>}{l.violation && <span className="block text-[12px] text-red-700">A violation is: {l.violation}</span>}</li>))
  const tickBox = needTick && <label className={`flex cursor-pointer items-start gap-2 rounded-xl border-2 p-2 ${agree ? 'border-green-500 bg-green-50' : 'border-gray-300'}`}><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="mt-0.5 h-5 w-5" /><span className="text-sm font-bold text-gray-900">I have read these tasks and rules.</span></label>
  const signBox = needSign && <input value={signed} onChange={e => setSigned(e.target.value)} placeholder="Type your name to confirm" className="w-full rounded-xl border-2 border-gray-300 px-3 py-2 text-sm" />
  if (banner) return (
    <div className="fixed inset-x-0 top-0 z-[85] space-y-1.5 border-b-2 border-amber-400 bg-amber-50 p-3 shadow-lg print:hidden">
      <p className="text-sm font-extrabold text-[#14213D]">{heading}</p>
      <ul className="space-y-1">{rows}</ul>
      {tickBox}{signBox}
      <div className="flex gap-2"><button type="button" disabled={!canGo || busy} onClick={() => void confirm()} className="flex-1 rounded-xl bg-green-600 py-2 text-sm font-bold text-white disabled:opacity-40">{needTick || needSign ? 'Got it' : 'OK'}</button>{canSnooze && snoozeChoices()[0] && <button type="button" onClick={() => { snooze(SNOOZE, snoozeChoices()[0].minutes); setData(null) }} className="rounded-xl bg-white px-3 py-2 text-xs font-bold text-gray-800 shadow-sm">Later</button>}</div>
    </div>
  )
  return (
    <div className="fixed inset-0 z-[85] flex items-end justify-center bg-black/50 sm:items-center print:hidden">
      <div className="max-h-[92vh] w-full max-w-lg space-y-2 overflow-y-auto rounded-t-3xl bg-white p-4 pb-6 sm:rounded-3xl">
        <p className="text-base font-extrabold text-[#14213D]">{heading}</p>
        <p className="text-xs text-gray-600">{data.stage === 'login' ? 'These tasks and rules apply to what you are about to do today. Read them, then tick.' : data.stage === 'midday' ? 'A reminder of the selling tasks and rules for the rest of the day. Read them, then tick.' : 'These tasks and rules are about selling. Read them, then tick.'}</p>
        <ul className="space-y-1.5">{rows}</ul>
        {tickBox}{signBox}
        <p className="text-[12px] text-gray-600">{data.stage === 'login' ? <>Then open <a href="/item?open=%2Fmy-day" className="font-bold text-blue-700 underline">Me</a> to see what to do and when. Tap a task's Task or rule button to read its task or rule.</> : <>Tap a task's Task or rule button to read its task or rule.</>}</p>
        <button type="button" disabled={!canGo || busy} onClick={() => void confirm()} className="w-full rounded-xl bg-green-600 py-2.5 text-sm font-bold text-white disabled:opacity-40">{needTick || needSign ? 'Got it' : 'OK'}</button>
        {(() => { const opts = canSnooze ? snoozeChoices() : []; return opts.length > 0 && (
          <div className="rounded-xl bg-gray-100 p-2">
            <p className="mb-1 text-center text-[12px] font-bold text-gray-600">Remind me in</p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {opts.map(o => (
                <button key={o.minutes} type="button" onClick={() => { snooze(SNOOZE, o.minutes); setData(null) }}
                  className="rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-gray-800 shadow-sm active:bg-gray-200">{o.label}</button>))}
            </div>
          </div>) })()}
      </div>
    </div>
  )
}
