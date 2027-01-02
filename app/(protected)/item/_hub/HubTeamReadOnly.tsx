'use client'
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useSlot } from '@/lib/useSlot'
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
  // Approved absences (175, 2 Jan 2027): a day someone is away shows ABSENT on the rota.
  const [absences, setAbsences] = useState<{ staff_name: string; start_date: string; end_date: string }[]>([])
  useEffect(() => { fetch('/api/rota/absences', { cache: 'no-store' }).then(r => (r.ok ? r.json() : [])).then((d: { staff_name: string; start_date: string; end_date: string; absence_type?: string | null }[]) => setAbsences(Array.isArray(d) ? d.filter(a => !['more', 'less', 'change'].includes(String(a.absence_type ?? ''))).map(a => ({ staff_name: a.staff_name, start_date: String(a.start_date).slice(0, 10), end_date: String(a.end_date).slice(0, 10) })) : [])).catch(() => setAbsences([])) }, [])
  const absentOn = (u: string, d: string) => absences.some(a => a.staff_name.toLowerCase() === u.toLowerCase() && a.start_date <= d && a.end_date >= d)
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
                  return <td key={d} className={`px-0.5 py-1.5 ${d === today ? 'bg-blue-50' : ''}`}>{absentOn(s.username, d) ? <span className="text-[10px] font-extrabold text-red-600">ABSENT</span> : off ? <span className="text-gray-300">{c?.is_off ? 'Off' : '—'}</span> : <span className="font-semibold text-gray-900">{hh(c!.sched_in)}<span className="block">{hh(c!.sched_out)}</span>{c!.role && <span className="block text-[9px] font-bold uppercase text-indigo-700">{c!.role}</span>}</span>}</td> })}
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

// The Rota tab (14 Dec 2026): the same layout as Time. Dates down the side, one column per person, the month's planned hours on the first row;
// each cell is the planned start (green), finish (orange) and length, with opener or closer under it. Off days say OFF. ‹ and › change the month.
const SMON = ['Ja', 'Fe', 'Mr', 'Ap', 'My', 'Ju', 'Jl', 'Au', 'Se', 'Oc', 'No', 'De']
const SDAY = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
const FMON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
// The rota keeps times as "4:00pm" (older rows may be "16:00"): both are read.
const mins = (t: string | null) => { const m = /^(\d{1,2}):(\d{2})\s*(am|pm)?/i.exec((t ?? '').trim()); if (!m) return null; let h = Number(m[1]) % (m[3] ? 12 : 24); if (m[3]?.toLowerCase() === 'pm') h += 12; return h * 60 + Number(m[2]) }
const t12 = (t: string | null) => { const v = mins(t); if (v == null) return t ?? ''; const h = Math.floor(v / 60), m = v % 60; return `${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}` }
const len = (a: string | null, b: string | null) => { const x = mins(a), y = mins(b); return x == null || y == null ? 0 : y >= x ? y - x : y + 1440 - x }
const hm = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`
export function RotaMonth() {
  const slot = useSlot('rota-tools')   // the month and its arrows sit at the end of the Rota head line
  const now = new Date()
  const [ym, setYm] = useState({ y: now.getUTCFullYear(), m: now.getUTCMonth() + 1 })
  const [shifts, setShifts] = useState<Shift[] | null>(null)
  useEffect(() => {
    let live = true; setShifts(null)
    fetch(`/api/rota?year=${ym.y}&month=${ym.m}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null))
      .then(j => { if (live) setShifts(((Array.isArray(j) ? j : j?.data) ?? []) as Shift[]) }).catch(() => { if (live) setShifts([]) })
    return () => { live = false }
  }, [ym])
  const today = ymd(now)
  // Past days are left out (14 Dec 2026): the rota shows what is still to come, so staff always see their next shifts. What happened is on Time.
  const days = Array.from({ length: new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate() }, (_, i) => `${ym.y}-${String(ym.m).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`).filter(d => d >= today)
  const atNow = ym.y === now.getUTCFullYear() && ym.m === now.getUTCMonth() + 1
  // Columns: everyone with a shift this month, in the order the rota lists them.
  const people = Array.from(new Set((shifts ?? []).map(s => s.staff_name.toLowerCase())))
  const cell = (p: string, d: string) => shifts?.find(s => s.staff_name.toLowerCase() === p && s.rota_date === d)
  const total = (p: string) => (shifts ?? []).filter(s => s.staff_name.toLowerCase() === p && !s.is_off).reduce((a, s) => a + len(s.sched_in, s.sched_out), 0)
  const label = (d: string) => { const x = new Date(`${d}T12:00:00Z`); return `${x.getUTCDate()} ${SMON[x.getUTCMonth()]} ${String(x.getUTCFullYear()).slice(-2)}-${SDAY[x.getUTCDay()]}` }
  const move = (n: number) => setYm(c => { const m = c.m + n; return m < 1 ? { y: c.y - 1, m: 12 } : m > 12 ? { y: c.y + 1, m: 1 } : { y: c.y, m } })
  const nav = (
    <span className="flex shrink-0 items-center gap-0.5 text-[11px]">
      <button type="button" disabled={atNow} onClick={() => move(-1)} aria-label="Earlier month" className="rounded bg-gray-100 px-1.5 font-bold leading-5 text-gray-700 disabled:opacity-30">‹</button>
      <button type="button" onClick={() => setYm({ y: now.getUTCFullYear(), m: now.getUTCMonth() + 1 })} title="This month" className="rounded bg-gray-100 px-1.5 font-bold leading-5 text-gray-700">{FMON[ym.m - 1].slice(0, 3)} {String(ym.y).slice(-2)}</button>
      <button type="button" onClick={() => move(1)} aria-label="Later month" className="rounded bg-gray-100 px-1.5 font-bold leading-5 text-gray-700">›</button>
    </span>
  )
  return (
    <div>
      {slot ? createPortal(nav, slot) : <div className="flex justify-end bg-gray-100 px-1.5 py-0.5">{nav}</div>}
      {shifts === null && <p className="px-2 py-3 text-[13px] text-gray-400">Loading…</p>}
      {shifts && people.length === 0 && <p className="px-2 py-3 text-[13px] text-gray-500">Nothing is planned for this month yet.</p>}
      {shifts && people.length > 0 && (
        <table className="w-full table-fixed text-[13px]">
          <colgroup><col style={{ width: '22%' }} />{people.map(p => <col key={p} />)}</colgroup>
          <thead className="border-b border-gray-200 bg-gray-50"><tr>
            <th className="px-1.5 py-0 text-left text-[11px] font-semibold leading-4 text-gray-500" title="Planned hours for the whole month beside each name">Date</th>
            {people.map(p => <th key={p} className="px-0.5 py-0 text-center text-[11px] font-semibold leading-4 text-gray-500">{cap(p)} <span className="font-bold text-gray-800">{total(p) ? hm(total(p)) : ''}</span></th>)}
          </tr></thead>
          <tbody className="divide-y divide-gray-100">
            {days.map(d => (
              <tr key={d} className={d === today ? 'bg-blue-50' : ''}>
                <td className={`px-1.5 py-0 leading-tight ${d === today ? 'font-bold text-blue-800' : 'text-gray-600'}`}>{label(d)}</td>
                {people.map(p => {
                  const c = cell(p, d)
                  return (
                    <td key={p} className="px-0.5 py-0.5 text-center">
                      {!c ? <span className="text-gray-300">—</span> : c.is_off || !c.sched_in ? <span className="text-[12px] text-gray-400">OFF</span> : (
                        <div className="flex flex-col items-center leading-tight">
                          <span className="text-green-700">{t12(c.sched_in)}</span>
                          <span className="text-orange-600">{t12(c.sched_out)}</span>
                          <span className="text-[12px] text-gray-400">{hm(len(c.sched_in, c.sched_out))}{c.role === 'opener' || c.role === 'closer' ? <b className="ml-1 font-bold text-indigo-700">{c.role}</b> : null}</span>
                        </div>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
