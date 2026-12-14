'use client'
import PageAnalytics from '@/components/PageAnalytics'
import { useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { NoStaffTimesList } from '../../staff/StaffClient'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { c0, dash, how, useJson } from './HubListKit'

// The team as one list (the Waiting page's Everyone view): one row per person. Pages: who is in, behaviour (points and lateness), the last 30 days (hours, days, sales). Tap a person to open them.
type P = { name: string; in: string | null; out: string | null; onBreak: boolean; workedToday: number; minutes: number; days: number; points: number; pilot: number; pending: number; late: number; absent: number; sales: number; shirtOverdue: boolean; openDays: number }
const nm = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const hm = (m: number) => (m <= 0 ? '0' : m >= 60 ? `${Math.floor(m / 60)}h${Math.round(m % 60) ? ` ${Math.round(m % 60)}m` : ''}` : `${Math.round(m)}m`)
const state = (r: P) => (!r.in ? 'Not in' : r.out ? 'Out' : r.onBreak ? 'On break' : 'Working')
const flag = (on: boolean) => (on ? <span className="font-bold text-red-600">⚠</span> : dash)
const COLS: Record<string, EngineCol<P>> = {
  state: { align: 'left', label: 'Now', w: 62, tip: 'Working, on break, out for the day, or not in yet', render: r => <span className={r.onBreak ? 'font-bold text-blue-700' : !r.in ? 'font-bold text-red-600' : r.out ? 'text-gray-500' : 'font-semibold text-green-700'}>{state(r)}</span>, sort: r => state(r) },
  in: { label: 'In', w: 56, tip: 'Clock-in time today', render: r => (r.in ? <span className="text-gray-800">{r.in.replace(/^0/, '')}</span> : dash) },
  out: { label: 'Out', w: 56, tip: 'Clock-out time today', render: r => (r.out ? <span className="text-gray-800">{r.out.replace(/^0/, '')}</span> : dash) },
  today: { label: 'Today', w: 52, tip: 'Hours worked today, not counting breaks', render: r => (r.workedToday > 0 ? <span className="font-semibold text-gray-800">{hm(r.workedToday)}</span> : dash), sort: r => r.workedToday },
  points: { label: 'Points', w: 52, tip: 'Penalty points that count', render: r => (r.points > 0 ? <span className="font-bold text-red-600">{r.points}</span> : dash), sort: r => r.points },
  pilot: { label: 'Practice', w: 56, tip: 'Points during the learning period: recorded, not counted', render: r => (r.pilot > 0 ? <span className="text-blue-700">{r.pilot}</span> : dash), sort: r => r.pilot },
  late: { label: 'Late', w: 44, tip: 'Times late without reporting, last 30 days', render: r => (r.late > 0 ? <span className="font-bold text-orange-600">{r.late}</span> : dash), sort: r => r.late },
  absent: { label: 'Absent', w: 52, tip: 'Times absent without reporting, last 30 days', render: r => (r.absent > 0 ? <span className="font-bold text-red-600">{r.absent}</span> : dash), sort: r => r.absent },
  hours: { label: 'Hours', w: 52, tip: 'Hours worked in the last 30 days, not counting breaks', render: r => <span className="text-gray-800">{hm(r.minutes)}</span>, sort: r => r.minutes },
  days: { label: 'Days', w: 44, tip: 'Days worked in the last 30 days', render: r => <span className="text-gray-800">{r.days}</span>, sort: r => r.days },
  sales: { label: 'Sales', w: 64, tip: 'Sales tapped in the last 30 days', render: r => (r.sales > 0 ? <span className="font-semibold text-blue-700">{c0(r.sales)}</span> : dash), sort: r => r.sales },
  shirt: { align: 'left', label: 'T-shirt', w: 90, tip: 'Their company T-shirt is overdue', render: r => (r.shirtOverdue ? <span className="font-bold text-red-600">Overdue</span> : dash), sort: r => (r.shirtOverdue ? 1 : 0) },
  open: { label: 'Open days', w: 66, tip: 'Past days they clocked in and never clocked out', render: r => (r.openDays > 0 ? <span className="font-bold text-red-600">{r.openDays}</span> : dash), sort: r => r.openDays },
  nopoints: { label: 'Points', w: 52, tip: 'Penalty points that count', render: r => flag(r.points >= 10), sort: r => r.points },
}
const PAGES: EnginePage[] = [
  { title: 'Behaviour', line: 'Points and lateness, last 30 days.', keys: ['points', 'pilot', 'late', 'absent'], how: [how('Points', 'Penalty points that count.'), how('Practice', 'Points in the learning period: recorded, not counted.'), how('Late, Absent', 'Without reporting it in the app.')] },
  { title: 'The last 30 days', line: 'Hours (breaks not counted), days and sales.', keys: ['hours', 'days', 'sales'], how: [how('Hours', 'Time worked, not counting breaks.'), how('Days', 'Days clocked in.'), how('Sales', 'What they tapped.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const CHIPS: EngineChip<P>[] = [
  { key: 'notin', kind: 'flag', label: 'Not in', test: r => !r.in, fix: fix('Not clocked in today', 'Nobody has clocked them in yet.', ['state']) },
  { key: 'break', kind: 'info', label: 'On break', test: r => r.onBreak, fix: fix('On break', 'Not counted as hours worked.', ['state', 'in', 'today']) },
  { key: 'working', kind: 'info', label: 'Working', test: r => !!r.in && !r.out && !r.onBreak, fix: fix('Working now', 'Clocked in, not on break.', ['state', 'in', 'today']) },
  { key: 'points', kind: 'flag', label: 'Points', test: r => r.points > 0, sort: { key: 'points', dir: -1 }, fix: fix('People with points', 'Most points first.', ['points', 'pilot', 'late', 'absent']) },
  { key: 'late', kind: 'flag', label: 'Late', test: r => r.late > 0, sort: { key: 'late', dir: -1 }, fix: fix('Late without reporting', 'Last 30 days, most first.', ['late', 'absent', 'points']) },
  { key: 'absent', kind: 'flag', label: 'Absent', test: r => r.absent > 0, sort: { key: 'absent', dir: -1 }, fix: fix('Absent without reporting', 'Last 30 days, most first.', ['absent', 'late', 'points']) },
  { key: 'shirt', kind: 'flag', label: 'T-shirt overdue', test: r => r.shirtOverdue, fix: fix('Company T-shirt overdue', 'They have not got their company T-shirt by the date given.', ['shirt', 'state']) },
  { key: 'openclock', kind: 'flag', label: 'Clock left open', test: r => r.openDays > 0, sort: { key: 'open', dir: -1 }, fix: fix('Clocked in, never clocked out', 'Past days to close, most first.', ['open', 'state']) },
]

export default function HubTeamList() {
  const { data, loading } = useJson<{ people: P[] }>('/api/team-list', { people: [] })
  const rows = useMemo(() => (data?.people ?? []).slice().sort((a, b) => a.name.localeCompare(b.name)), [data])
  const { data: fl } = useJson<{ noStaffTimes?: { missing_date: string }[] }>('/api/flags', {})
  const { data: session } = useSession()
  const [gone, setGone] = useState<string[]>([])
  const [timesOpen, setTimesOpen] = useState(false)
  const days = (fl?.noStaffTimes ?? []).map(x => x.missing_date).filter(d => !gone.includes(d))
  const u = (session?.user ?? {}) as { role?: string; username?: string }
  const strip = days.length > 0 ? (
    <button type="button" onClick={() => setTimesOpen(true)} className="mx-2 mt-1 flex w-[calc(100%-1rem)] items-center justify-between rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-left text-[13px] font-semibold text-red-700">
      <span>📅 Fix task: times missing on {days.length} day{days.length === 1 ? '' : 's'}</span><span>Open ›</span>
    </button>) : null
  return (
    <>
    {timesOpen && (
      <div className="fixed inset-0 z-[85] flex flex-col bg-white">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2">
          <p className="text-[15px] font-bold text-gray-900">Days with no times recorded</p>
          <button type="button" onClick={() => setTimesOpen(false)} className="rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
        </div>
        <TimesFrom />
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-24 pt-2"><NoStaffTimesList dates={days} role={u.role ?? ''} username={u.username ?? ''} onFixed={d => setGone(g => [...g, d])} /></div>
      </div>
    )}
    <ListEngine<P> topSlot={strip} sidePage={{ label: 'Analytics', render: () => <PageAnalytics page="team" /> }} lawsArea="staff" persistKey="team" rows={rows} rowKey={r => r.name} leftHeader="Person" leftWidth={110} leftSort={r => r.name}
      leftCell={r => <span className="min-w-0 truncate pl-2 pr-1 font-semibold text-blue-700">{nm(r.name)}</span>} cols={COLS} pages={PAGES} chips={CHIPS} chipsOneLine searchText={r => r.name}
      onRowClick={r => window.dispatchEvent(new CustomEvent('open-person', { detail: r.name }))}
      edgeClass={r => (!r.in ? 'border-l-red-400' : r.onBreak ? 'border-l-blue-400' : r.points > 0 ? 'border-l-orange-400' : 'border-l-transparent')}
      emptyText={loading ? 'Loading…' : 'Nobody to show.'} />
    </>
  )
}

// Settings first: "times missing" counts only from this day (default 14 May 2025, when times were first recorded). The owner and Joe change it here.
function TimesFrom() {
  const { data, reload } = useJson<{ timesMissingFrom?: string; canEditTypes?: boolean; data?: { timesMissingFrom?: string; canEditTypes?: boolean } }>('/api/shop-settings', {})
  const d = data?.data ?? data ?? {}
  const from = d.timesMissingFrom ?? '2025-05-14', can = !!d.canEditTypes
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-gray-100 bg-gray-50 px-3 py-1.5 text-[12px] text-gray-700">
      <span>Counting days from</span>
      {can ? <input type="date" defaultValue={from} onChange={async e => { if (!e.target.value) return; await fetch('/api/shop-settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timesMissingFrom: e.target.value }) }); reload() }} className="rounded border border-gray-300 bg-white px-1 py-0.5 text-[12px]" /> : <b>{from}</b>}
      <span className="text-gray-500">Times were first recorded on 14 May 2025. The list updates within 30 minutes.</span>
    </div>
  )
}
