'use client'
import { useEffect, useState } from 'react'
import type { PersonReport } from '@/lib/dayReport'

// The day report (14 Dec 2026). person: one person's report (their Tasks page, or Me); none: the Team report, every person in turn.
// Counted by who each task falls on: a task the owner or Joe ticked for someone is still theirs, marked "ticked by".
const cap = (n: string) => n.charAt(0).toUpperCase() + n.slice(1)
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const RESULT = { done: 'text-green-700', not: 'text-gray-600', missed: 'text-red-600', open: 'text-amber-700' } as const

export function DayReportButton({ day, person }: { day: string; person?: string }) {
  const [open, setOpen] = useState(false)
  return (<>
    <button type="button" onClick={() => setOpen(true)} title={person ? `${cap(person)}'s day report` : 'Team day report'} aria-label="Day report"
      className="chip-xs flex h-5 shrink-0 items-center rounded-full border border-white/50 px-1 text-[10px]">📋</button>
    {open && <DayReportSheet day={day} person={person} onClose={() => setOpen(false)} />}
  </>)
}

export default function DayReportSheet({ day, person, onClose }: { day: string; person?: string; onClose: () => void }) {
  const [data, setData] = useState<{ reports: PersonReport[]; adhoc: { recorded_by: string; category: string; note: string; minutes: number }[] } | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    fetch(`/api/day-report?day=${day}${person ? `&person=${encodeURIComponent(person)}` : ''}`, { cache: 'no-store' })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? 'Could not load the report.'); setData(j.data ?? j) })
      .catch(e => setErr((e as Error).message))
  }, [day, person])
  const reports = data?.reports ?? []
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Day report" className="mx-auto max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white pb-6 text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="sticky top-0 flex items-center gap-2 bg-[#14213D] px-2 py-1.5 text-white">
          <p className="min-w-0 flex-1 text-[13px] font-bold">{person ? `${cap(person)}'s day` : 'Team day'} · {dayLabel(day)}</p>
          <button type="button" onClick={onClose} className="rounded-full border border-white/50 px-2 text-[11px] font-bold">Close</button>
        </div>
        {err && <p className="p-3 text-sm text-red-600">{err}</p>}
        {!data && !err && <p className="p-3 text-sm text-gray-400">Loading…</p>}
        {data && !person && (
          <table className="w-full text-[11px] tabular-nums">
            <thead><tr className="bg-gray-100 text-[10px] uppercase text-gray-500"><th className="px-2 py-1 text-left">Who</th><th>Done</th><th>Not</th><th>Missed</th><th>To do</th><th>Min</th></tr></thead>
            <tbody>{reports.map(r => (
              <tr key={r.person} className="border-b border-gray-100 text-center"><td className="px-2 py-1 text-left font-bold text-indigo-800">{cap(r.person)}</td><td className="text-green-700">{r.done}</td><td>{r.not}</td><td className="text-red-600">{r.missed}</td><td className="text-amber-700">{r.open}</td><td>{r.minutes}</td></tr>
            ))}</tbody>
          </table>
        )}
        {reports.map(r => (
          <section key={r.person} className="mt-1">
            <p className="bg-gray-50 px-2 py-1 text-[11px] font-bold">
              {cap(r.person)}: {r.done} of {r.rows.length} done{r.not ? ` · ${r.not} not done` : ''}{r.missed ? ` · ${r.missed} missed` : ''}{r.open ? ` · ${r.open} still to do` : ''} · {r.minutes} min earned
            </p>
            {r.rows.length === 0 && <p className="px-2 py-1 text-[11px] text-gray-400">No tasks fell on {cap(r.person)} this day.</p>}
            <table className="w-full text-[11px]">
              <tbody>{r.rows.map((x, i) => (
                <tr key={i} className="border-b border-gray-100 align-top">
                  <td className="w-10 px-2 py-0.5 tabular-nums text-gray-500">{x.time || '—'}</td>
                  <td className="py-0.5 pr-1">{x.title}</td>
                  <td className={`w-28 py-0.5 pr-2 text-right font-semibold ${RESULT[x.state]}`}>
                    {x.state === 'done' ? `Done${x.at ? ` ${x.at}` : ''}` : x.state === 'not' ? 'Not done' : x.state === 'missed' ? 'Missed' : 'To do'}
                    {x.tickedBy && <span className="block text-[10px] font-normal text-gray-500">ticked by {cap(x.tickedBy)}</span>}
                    {x.note && <span className="block text-[10px] font-normal text-gray-500">{x.note}</span>}
                  </td>
                </tr>))}</tbody>
            </table>
          </section>
        ))}
        {data && data.adhoc.length > 0 && (
          <section className="mt-1">
            <p className="bg-gray-50 px-2 py-1 text-[11px] font-bold">Extra work recorded</p>
            {data.adhoc.map((a, i) => <p key={i} className="border-b border-gray-100 px-2 py-0.5 text-[11px]"><b>{cap(a.recorded_by)}</b> · {a.category}: {a.note} · {a.minutes} min</p>)}
          </section>
        )}
      </div>
    </div>
  )
}
