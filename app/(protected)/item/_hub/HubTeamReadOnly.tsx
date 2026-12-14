'use client'
import { useEffect, useMemo, useState } from 'react'
import StaffAvatar from '@/components/StaffAvatar'
import type { HubCtx } from './useHubState'

// The read-only Team page every staff member can open: who is in right now, and the rota for the week. No points, pay, hours or personal details; nothing can be changed here.
type Clock = { staff_name: string; actual_in: string | null; actual_out: string | null; on_break: boolean }
type Shift = { staff_name: string; rota_date: string; sched_in: string | null; sched_out: string | null; is_off: boolean; role: string | null }
const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const ymd = (d: Date) => d.toISOString().slice(0, 10)
const addDays = (d: Date, n: number) => { const x = new Date(d.getTime()); x.setUTCDate(x.getUTCDate() + n); return x }
const mondayOf = (d: Date) => addDays(d, -((d.getUTCDay() + 6) % 7))
const hh = (t: string | null) => (t ? t.slice(0, 5) : '')
const cap = (n: string) => n.charAt(0).toUpperCase() + n.slice(1)

export function TeamBody({ h, onPerson, rotaOnly }: { h: HubCtx; onPerson?: (name: string) => void; rotaOnly?: boolean }) {
  const [clock, setClock] = useState<Clock[] | null>(null)
  const [shifts, setShifts] = useState<Shift[]>([])
  const [offset, setOffset] = useState(0)   // weeks from this one
  const todayD = useMemo(() => new Date(), [])
  const week = useMemo(() => { const m = mondayOf(new Date(Date.UTC(todayD.getUTCFullYear(), todayD.getUTCMonth(), todayD.getUTCDate()))); const s = addDays(m, offset * 7); return Array.from({ length: 7 }, (_, i) => ymd(addDays(s, i))) }, [offset, todayD])
  const today = ymd(todayD)
  useEffect(() => {
    let live = true
    const load = () => fetch('/api/staff-times/worked-today', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { if (live) setClock(((j?.staff ?? j?.data?.staff) ?? []) as Clock[]) }).catch(() => { if (live) setClock([]) })
    void load(); const t = setInterval(load, 60000)
    return () => { live = false; clearInterval(t) }
  }, [])
  useEffect(() => {
    let live = true
    const months = Array.from(new Set(week.map(d => d.slice(0, 7))))
    void Promise.all(months.map(m => fetch(`/api/rota?year=${Number(m.slice(0, 4))}&month=${Number(m.slice(5, 7))}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null)))
      .then(all => { if (live) setShifts(all.flatMap(j => ((Array.isArray(j) ? j : j?.data) ?? []) as Shift[])) })
    return () => { live = false }
  }, [week])
  const roster = h.activeStaff.filter(s => s.active !== false)
  const nowStatus = (u: string) => {
    const c = clock?.find(x => x.staff_name.toLowerCase() === u.toLowerCase())
    if (!c) return { text: 'Not in yet', tone: 'text-gray-500', ring: 'ring-red-500' }
    if (c.actual_out) return { text: `Clocked out ${hh(c.actual_out)}`, tone: 'text-gray-500', ring: 'ring-gray-400' }
    if (c.on_break) return { text: `On break · in since ${hh(c.actual_in)}`, tone: 'text-amber-700', ring: 'ring-amber-500' }
    return { text: `In since ${hh(c.actual_in)}`, tone: 'text-green-700', ring: 'ring-green-500' }
  }
  const cell = (u: string, d: string) => shifts.find(s => s.staff_name.toLowerCase() === u.toLowerCase() && s.rota_date === d)
  return (
    <div>
        {!rotaOnly && <>
        <p className="bg-gray-100 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-700">Who is in now{onPerson ? <span className="ml-2 font-semibold normal-case tracking-normal text-gray-500">Tap a person to open them</span> : null}</p>
        {clock === null && <p className="px-4 py-3 text-[13px] text-gray-500">Loading…</p>}
        {roster.map(s => { const st = nowStatus(s.username); return (
          <div key={s.username} role={onPerson ? 'button' : undefined} onClick={onPerson ? () => onPerson(s.username) : undefined} className={`flex items-center gap-3 border-b border-gray-100 px-3 py-2 ${onPerson ? 'cursor-pointer active:bg-gray-100' : ''}`}>
            <StaffAvatar name={s.username} url={s.photo_url ?? null} size={40} className={`ring-[3px] ${st.ring}`} />
            <div className="min-w-0"><p className="truncate text-[14px] font-bold text-gray-900">{cap(s.username)}</p><p className={`text-[12px] font-semibold ${st.tone}`}>{st.text}</p></div>
            {onPerson && <span className="ml-auto flex items-center gap-2">
              {s.username.toLowerCase() !== String(h.username ?? '').toLowerCase() && <button type="button" onClick={e => { e.stopPropagation(); void fetch('/api/impersonate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: s.username }) }).then(r => { if (r.ok) window.location.href = '/item' }) }} className="rounded-full bg-amber-100 px-3 py-1 text-[12px] font-bold text-amber-900">👁 See as {cap(s.username)}</button>}
              <span className="text-[18px] text-gray-400">›</span></span>}
          </div>) })}
                </>}
        <div className="mt-1 flex items-center bg-gray-100 px-3 py-1">
          <p className="min-w-0 flex-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-700">Rota · {week[0].slice(5)} to {week[6].slice(5)}</p>
          <button type="button" onClick={() => setOffset(o => o - 1)} aria-label="Earlier week" className="rounded bg-white px-2 py-0.5 text-[13px] font-bold text-gray-700 ring-1 ring-gray-300">‹</button>
          <button type="button" onClick={() => setOffset(0)} className="mx-1 rounded bg-white px-2 py-0.5 text-[11px] font-bold text-gray-700 ring-1 ring-gray-300">This week</button>
          <button type="button" onClick={() => setOffset(o => o + 1)} aria-label="Later week" className="rounded bg-white px-2 py-0.5 text-[13px] font-bold text-gray-700 ring-1 ring-gray-300">›</button>
        </div>
        <div className="overflow-x-auto py-1">
          <table className="w-full min-w-[360px] border-collapse text-center text-[11px]">
            <thead><tr><th className="w-14 text-left font-bold text-gray-500" />{week.map((d, i) => <th key={d} className={`px-0.5 pb-1 font-bold ${d === today ? 'text-blue-700' : 'text-gray-500'}`}>{DAY[i]}<span className="block text-[10px] font-normal">{d.slice(8)}</span></th>)}</tr></thead>
            <tbody>{roster.map(s => (
              <tr key={s.username} className="border-t border-gray-100">
                <td className="py-1.5 pl-1.5 text-left text-[12px] font-bold text-gray-800">{cap(s.username)}</td>
                {week.map(d => { const c = cell(s.username, d), off = !c || c.is_off || !c.sched_in
                  return <td key={d} className={`px-0.5 py-1.5 ${d === today ? 'bg-blue-50' : ''}`}>{off ? <span className="text-gray-300">{c?.is_off ? 'Off' : '—'}</span> : <span className="font-semibold text-gray-900">{hh(c!.sched_in)}<span className="block">{hh(c!.sched_out)}</span>{c!.role && <span className="block text-[9px] font-bold uppercase text-indigo-700">{c!.role}</span>}</span>}</td> })}
              </tr>))}</tbody>
          </table>
        </div>
    </div>
  )
}

// The staff Team page: a full-width page above the bottom bar.
export default function HubTeamReadOnly({ h, onClose }: { h: HubCtx; onClose: () => void }) {
  return (
    <div className="fixed inset-x-0 top-[var(--toprow-h,0px)] bottom-[var(--tabs-h,56px)] z-[74] flex flex-col bg-white" role="dialog" aria-label="Team">
      <div className="flex items-center gap-2 border-b border-gray-200 px-3 py-2">
        <p className="text-[15px] font-extrabold text-[#14213D]">👥 Team</p>
        <span className="text-[11px] text-gray-500">view only</span>
        <button type="button" onClick={onClose} className="ml-auto rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto"><TeamBody h={h} /></div>
    </div>
  )
}
