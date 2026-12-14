'use client'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { shortTitle } from '@/lib/dailyChecksShared'

// One task shown as a small text tile. Compact (six to a row): the time, the short name and who. Full (two to a row): the whole text, who it falls on,
// the law's category and its type. A mark in the corner says how it ended: green tick = done, red cross = not done at all, dash = marked not done with a reason.
export type TileDensity = 'compact' | 'full'
// Small tiles: four to a row on a phone, eight from 640px wide. Full tiles (the whole text): three to a row, four from 640px wide.
export const tileGrid = (d: TileDensity) => (d === 'full' ? 'grid grid-cols-3 gap-1 sm:grid-cols-4' : 'grid grid-cols-4 gap-1 sm:grid-cols-8')

export function useTileDensity(): [TileDensity, (d: TileDensity) => void] {
  const [d, setD] = useState<TileDensity>('compact')
  // A saved choice wins. With none saved, a phone starts on Full (the whole text on each tile) because small tiles cut the words.
  useEffect(() => { try { const saved = localStorage.getItem('tileDensity'); if (saved === 'full' || (saved === null && window.matchMedia('(max-width: 639px)').matches)) setD('full') } catch { /* default */ } }, [])
  return [d, (v: TileDensity) => { setD(v); try { localStorage.setItem('tileDensity', v) } catch { /* ignore */ } }]
}

export function DensityToggle({ density, onChange }: { density: TileDensity; onChange: (d: TileDensity) => void }) {
  return (
    <button type="button" onClick={() => onChange(density === 'full' ? 'compact' : 'full')} title={density === 'full' ? 'Show small tiles' : 'Show the whole text on each tile'}
      className="shrink-0 rounded-lg border border-gray-300 bg-white px-1.5 py-1.5 text-[12px] font-bold text-gray-700">{density === 'full' ? '▦ Small' : '▤ Full'}</button>
  )
}

// Inside the hub the ⓘ opens the shared details card (TaskRuleCardHost listens for this); anywhere else the link is followed as before.
export function openTaskCard(href: string): boolean {
  if (typeof window === 'undefined' || !(window as unknown as { __taskCardHost?: boolean }).__taskCardHost) return false
  const m = href.match(/[?&]law=(\d+)/); if (!m) return false
  window.dispatchEvent(new CustomEvent('open-task-card', { detail: { lawId: Number(m[1]) } })); return true
}
export default function TaskTile({ density, time, title, who, category, type, detail, tone, mark, badge, icon, onClick, lawHref, onLaw }: {
  density: TileDensity; time?: string | null; title: string; who?: string | null; category?: string | null; type?: string | null; detail?: string | null
  tone: string; mark?: 'done' | 'miss' | 'no'; badge?: number; icon?: string; onClick?: () => void
  onLaw?: () => void // the same Law chip as lawHref, opened by a function (used inside the hub, where a link would leave the page)
  lawHref?: string // owner/manager only: a small link on the tile to the law behind it (change how often it repeats, restructure it)
}) {
  const full = density === 'full'
  const markEl = mark && (
    <span className={`absolute right-1 top-0 font-black leading-none ${full ? 'text-base' : 'text-[12px]'} ${mark === 'done' ? 'text-green-600' : mark === 'miss' ? 'text-red-600' : 'text-gray-500'}`}
      title={mark === 'done' ? 'Done' : mark === 'miss' ? 'Its time has passed and it is not done' : 'Marked not done, with a reason'}>{mark === 'done' ? '✓' : mark === 'miss' ? '✗' : '–'}</span>)
  const tile = (
    <button type="button" title={title} onClick={onClick} onContextMenu={e => e.preventDefault()}
      className={`relative flex select-none flex-col items-start justify-start gap-px rounded-md border text-left active:opacity-70 ${full ? 'min-h-[3.6rem] px-1.5 py-1' : 'min-h-[3.2rem] px-1 py-0.5'} ${tone}`}>
      {markEl}
      <span className={`flex items-center gap-1 font-extrabold leading-none text-gray-500 ${full ? 'text-[11px]' : 'text-[11px]'}`}>{icon && full ? <span className="text-base">{icon}</span> : null}{time}{badge && badge > 1 ? <span className="rounded-full bg-[#14213D] px-1 text-[12px] text-white">{badge}</span> : null}</span>
      <span className={`break-words font-semibold text-gray-900 ${full ? 'text-[11px] leading-tight' : 'line-clamp-3 text-[11px] leading-[1.1]'}`}>{full ? title : shortTitle(title)}</span>
      {full && detail ? <span className="text-[11px] leading-tight text-gray-600">{detail}</span> : null}
      {full && (category || type) ? <span className="hidden text-[11px] font-semibold leading-tight text-gray-500 sm:block">{[category, type].filter(Boolean).join(' · ')}</span> : null}
      {who ? <span className={`mt-auto w-full font-bold leading-tight text-indigo-800 ${lawHref || onLaw ? (full ? 'pr-7' : 'pr-5') : ''} ${full ? 'truncate pt-0.5 text-[11px]' : 'truncate text-[11px]'}`}>{who}</span> : null}
    </button>
  )
  if (!lawHref && !onLaw) return tile
  const chip = `absolute bottom-0 right-0 rounded-tl-md rounded-br-md bg-blue-600 font-extrabold leading-none text-white ${full ? 'px-1 py-0.5 text-[11px]' : 'px-1 py-0.5 text-[11px]'}`
  return (
    <div className="relative flex flex-col [&>button]:flex-1">{tile}
      {lawHref ? <a href={lawHref} title="The details of this task" onClick={e => { e.stopPropagation(); if (openTaskCard(lawHref)) e.preventDefault() }} className={chip}>ⓘ</a>
        : <button type="button" title="The details of this task" onClick={e => { e.stopPropagation(); onLaw?.() }} className={chip}>ⓘ</button>}
    </div>
  )
}

// The task lists as tables, in the same look as the cash and stock lists: a column header (TIME, TASK, STATUS), one line per task with a coloured edge,
// small type, and a ⋮ button for the task's own card. Text that repeats the time or the person is left out (the 14 Dec 2026 redesign).
const TaskTableCtx = createContext<{ hideWho: boolean }>({ hideWho: false })
export function TaskTable({ children, hideWho = false, className = '' }: { children: ReactNode; hideWho?: boolean; className?: string }) {
  return (
    <TaskTableCtx.Provider value={{ hideWho }}>
      <div className={`overflow-hidden border-y border-gray-200 bg-white ${className}`}>
        <div className="grid grid-cols-[3px_2.9rem_minmax(0,1fr)_auto_1.75rem] items-center bg-gray-100 text-[10px] font-extrabold uppercase tracking-wide text-gray-500">
          <span /><span className="px-1.5 py-1">Time</span><span className="px-1 py-1">Task</span><span className="px-1 py-1 text-right">Status</span><span />
        </div>
        {children}
      </div>
    </TaskTableCtx.Provider>
  )
}
// "Due 09:05, 4 h 56 min late. Left undone…" -> "4h56 late"; "Due today." -> "Today". The time column already holds the time.
export function shortStatus(detail: string | null | undefined, mark?: 'done' | 'miss' | 'no', badge?: number): { text: string; tone: string } {
  if (mark === 'done') return { text: 'Done', tone: 'text-green-700' }
  if (mark === 'no') return { text: 'Not done', tone: 'text-gray-600' }
  const d = String(detail ?? '')
  const hm = /(\d+)\s*h\s*(\d+)\s*min late/.exec(d), m = /(\d+)\s*min late/.exec(d), h = /(\d+)\s*h late/.exec(d)
  if (hm) return { text: `${hm[1]}h${hm[2].padStart(2, '0')} late`, tone: 'text-red-600' }
  if (h) return { text: `${h[1]}h late`, tone: 'text-red-600' }
  if (m) return { text: `${m[1]}m late`, tone: 'text-red-600' }
  if (mark === 'miss') return { text: 'Missed', tone: 'text-red-600' }
  if (badge && badge > 1) return { text: String(badge), tone: 'text-[#14213D]' }
  if (/^Due today/i.test(d)) return { text: 'Today', tone: 'text-amber-700' }
  if (/target reached/i.test(d)) return { text: 'Reached', tone: 'text-green-700' }
  if (/to go before Sunday/i.test(d)) { const n = /^([\d.]+) to go/.exec(d); return { text: n ? `${n[1]} to go` : 'To go', tone: 'text-amber-700' } }
  return { text: '', tone: 'text-gray-500' }
}
export function TaskRow({ time, title, who, type, detail, stripe, bg, mark, badge, onClick, lawHref }: {
  time?: string | null; title: string; who?: string | null; type?: string | null; detail?: string | null
  stripe: string; bg: string; mark?: 'done' | 'miss' | 'no'; badge?: number; onClick?: () => void; lawHref?: string
}) {
  const { hideWho } = useContext(TaskTableCtx)
  const [at, len] = String(time ?? '').split(' · ')
  const timed = /^\d{1,2}:\d{2}/.test(at ?? '')
  const text = title.replace(/\s+(?=\(\d+\)\s)/g, ' ')
  const st = shortStatus(detail, mark, badge)
  // A line of explanation only where it adds something (not "Due 09:05, late": the time and status say that).
  const note = !timed && detail && !/^Due \d|^Due today|target reached/i.test(detail) ? detail : ''
  const kind = type && !/^(Recurring task|Task \(done on a schedule\)|Weekly target)$/i.test(type) ? type : ''
  const doneBg = mark === 'done' ? 'bg-green-50/60' : 'bg-white'
  void bg
  return (
    <div className={`grid grid-cols-[3px_2.9rem_minmax(0,1fr)_auto_1.75rem] items-stretch border-t border-gray-100 ${doneBg}`}>
      <span className={stripe} />
      <button type="button" onClick={onClick} onContextMenu={e => e.preventDefault()} disabled={!onClick} className="col-span-3 grid min-w-0 select-none grid-cols-[2.9rem_minmax(0,1fr)_auto] items-start text-left active:bg-blue-50 disabled:active:bg-transparent">
        <span className="px-1.5 py-1 leading-none">
          <span className="block text-[11px] font-bold tabular-nums text-gray-800">{timed ? at : (at || '')}</span>
          {len ? <span className="block text-[9px] text-gray-500">{len.replace(' min', 'm')}</span> : null}
        </span>
        <span className="min-w-0 px-1 py-1">
          <span className="line-clamp-2 block break-words text-[12px] leading-[1.2] text-gray-900">{text}</span>
          {(note || kind || (!hideWho && who)) ? <span className="line-clamp-1 block text-[10px] leading-tight text-gray-500">{[!hideWho && who ? who : '', kind, note].filter(Boolean).join(' · ')}</span> : null}
        </span>
        <span className={`whitespace-nowrap px-1 py-1 text-right text-[11px] font-bold tabular-nums ${st.tone}`}>{st.text}</span>
      </button>
      <span className="flex items-start justify-center pt-0.5">
        {lawHref
          ? <a href={lawHref} title="The task's card" aria-label="The task's card" onClick={e => { e.stopPropagation(); if (openTaskCard(lawHref)) e.preventDefault() }} className="rounded px-1 text-[15px] font-black leading-5 text-gray-500 active:bg-gray-200">⋮</a>
          : onClick ? <button type="button" onClick={onClick} title="Open" aria-label="Open" className="rounded px-1 text-[15px] font-black leading-5 text-gray-400 active:bg-gray-200">⋮</button> : null}
      </span>
    </div>
  )
}
