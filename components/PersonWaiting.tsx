'use client'
import { useEffect, useState, type ReactNode } from 'react'
import type { MyDayItem } from '@/lib/myDay'
import { addDays, CHECKLIST_START } from '@/lib/dailyChecksShared'
import DateStrip from '@/components/DateStrip'
import TaskEngineList, { lineOf, howOfItem, columnOfItem } from '@/app/(protected)/item/_hub/TaskEngineList'
import TaskTile, { TaskRow, TaskTable, DensityToggle, tileGrid, useTileDensity, type TileDensity } from '@/components/TaskTile'
import MyDayClient from '@/app/(protected)/my-day/MyDayClient'
import { DayReportButton } from '@/components/DayReportSheet'
import AbsenceButton from '@/components/AbsenceButton'
import PageToDo from '@/components/PageToDo'

// Waiting for me: the same date strip as Waiting for team, filtered to one person. Today is their live list; another date holds only their own duties
// for that date (what they did, what they marked not done, what they missed; or what is planned for them).
// everyone: the Team page's Tasks, the same table for every person at once with a Who column; tools go on the table's button row.
export default function PersonWaiting({ forName = '', onNavigate, everyone = false, tools, below }: { forName?: string; onNavigate?: (i: MyDayItem) => void; everyone?: boolean; tools?: ReactNode; below?: ReactNode }) {
  const today = new Date().toISOString().slice(0, 10)
  const [sel, setSel] = useState(today)
  const density: TileDensity = 'full'   // always the table: tiles were dropped on 14 Dec 2026
  const past: string[] = []
  for (let d = addDays(today, -1); d >= CHECKLIST_START && past.length < 60; d = addDays(d, -1)) past.unshift(d)
  const ahead: string[] = []
  for (let i = 1; i <= 31; i++) ahead.push(addDays(today, i))
  const dates = [...past, today, ...ahead]
  // 📋 the day report for the chosen day: the Team report on the Team page, the person's own report on their page (not for coming days).
  const allTools = <>{tools}{!forName && !everyone && <AbsenceButton />}{!forName && !everyone && <PageToDo pages={['Tasks']} />}{sel <= today && <DayReportButton day={sel} person={everyone ? undefined : forName || undefined} />}</>
  return (
    <div>
      <div className="sticky top-0 z-20 flex items-start gap-1 bg-white px-2 pb-0.5 pt-0.5">   {/* stays on screen while the tiles scroll under it */}
        <DateStrip dates={dates} sel={sel} today={today} onSel={setSel} />
      </div>
      {below}
      {sel === today
        ? <MyDayClient key={`${everyone ? '*' : forName}`} forName={everyone ? '' : forName} everyone={everyone} extraTools={allTools} onNavigate={onNavigate} density={density} lens="all" />
        : (
          <PersonDayTiles person={forName} everyone={everyone} tools={allTools} date={sel} density={density} />)}
    </div>
  )
}

// One person's duties on a date other than today, as tiles. Earlier dates get a filter on how each ended; coming dates list what is planned.
export function PersonDayTiles({ person, date, density, everyone = false, tools }: { person: string; date: string; density: TileDensity; everyone?: boolean; tools?: ReactNode }) {
  const today = new Date().toISOString().slice(0, 10)
  const [items, setItems] = useState<MyDayItem[] | null>(null)
  const [f, setF] = useState<'all' | 'done' | 'not' | 'miss'>('all')
  useEffect(() => {
    let live = true; setItems(null)
    fetch(`/api/my-day?date=${date}${everyone ? '&everyone=1' : person ? `&for=${encodeURIComponent(person)}` : ''}`, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => { if (live) setItems(d?.items ?? []) }).catch(() => { if (live) setItems([]) })
    return () => { live = false }
  }, [date, person, everyone])
  const n = (st: string) => items?.filter(i => i.state === st).length ?? 0
  const shown = items?.filter(i => f === 'all' || i.state === f) ?? []
  return (
    <div className="space-y-1.5 p-2">
      {items === null && <p className="text-sm text-gray-400">Loading…</p>}
      {items && items.length === 0 && <p className="rounded-xl bg-gray-50 p-3 text-sm text-gray-500">Nothing {date > today ? 'is planned' : 'fell'} for {everyone ? 'anyone' : person ? 'this person' : 'you'} on this day.</p>}
      {items && items.length > 0 && date < today && (
        <div className="flex flex-nowrap gap-1 overflow-x-auto">
          {([['all', 'Everything', items.length], ['done', 'Done', n('done')], ['not', 'Marked not done', n('not')], ['miss', 'Not done at all', n('miss')]] as const).map(([k, label, c]) => (
            <button key={k} type="button" onClick={() => setF(k)} className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-bold ${f === k ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'}`}>{label} {c}</button>
          ))}
        </div>)}
      {items && shown.length > 0 && density === 'full' && (
        <TaskEngineList persistKey={everyone ? 'tlist-teamday' : 'tlist-day'} hideWho={!everyone} bands={everyone} tools={tools} rows={shown.map(i => lineOf({ how: howOfItem(i), col: columnOfItem(i), key: i.key, time: i.time, title: i.title, who: i.who, type: i.type, category: i.category, page: i.page, detail: i.detail,
            mark: i.state === 'done' ? 'done' : i.state === 'not' ? 'no' : i.state === 'miss' || i.state === 'late' ? 'miss' : undefined }))} />)}
      {items && shown.length > 0 && density !== 'full' && (
        <div className={tileGrid(density)}>
          {shown.map(i => (
            <TaskTile key={i.key} density={density} icon={i.icon} time={i.time} title={i.title} detail={i.detail} who={i.who} category={i.category} type={i.type}
              mark={i.state === 'done' ? 'done' : i.state === 'not' ? 'no' : i.state === 'miss' || i.state === 'late' ? 'miss' : undefined}
              tone={i.state === 'done' ? 'border-green-400 bg-green-50' : i.state === 'not' ? 'border-gray-300 bg-gray-100' : i.state === 'miss' ? 'border-red-300 bg-red-50' : 'border-gray-200 bg-gray-50'} />))}
        </div>)}
    </div>
  )
}
