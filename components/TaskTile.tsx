'use client'
import { useEffect, useState } from 'react'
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

// The same task as one row of a list (phone schedule): time and length in a fixed column, the whole text (numbered steps on their own lines), who it falls on and the Law chip.
// A coloured stripe on the left says where it stands. Rows are only as tall as their own text, so there are no empty gaps like a grid of tiles has.
export function TaskRow({ time, title, who, type, detail, stripe, bg, mark, badge, onClick, lawHref }: {
  time?: string | null; title: string; who?: string | null; type?: string | null; detail?: string | null
  stripe: string; bg: string; mark?: 'done' | 'miss' | 'no'; badge?: number; onClick?: () => void; lawHref?: string
}) {
  const [at, len] = String(time ?? '').split(' · ')
  const text = title.replace(/\s+(?=\(\d+\)\s)/g, '\n')
  return (
    <div className={`relative flex items-stretch overflow-hidden rounded-lg border border-gray-200 ${bg}`}>
      <span className={`w-1.5 shrink-0 ${stripe}`} />
      <button type="button" onClick={onClick} onContextMenu={e => e.preventDefault()} disabled={!onClick} className="flex min-h-[3.9rem] flex-1 select-none items-start gap-2 px-2 py-1.5 text-left active:opacity-70 disabled:active:opacity-100">
        <span className="w-[3.3rem] shrink-0 leading-tight">
          <span className="block text-[13px] font-extrabold text-gray-700">{at || ' '}</span>
          {len ? <span className="block text-[11px] font-semibold text-gray-500">{len}</span> : null}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block whitespace-pre-line break-words text-[14px] font-semibold leading-snug text-gray-900">{text}</span>
          {detail ? <span className="mt-0.5 block text-[12px] leading-snug text-gray-600">{detail}</span> : null}
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] font-bold text-indigo-800">{who ? <span>{who}</span> : null}{type && type !== 'Recurring task' ? <span className="font-semibold text-gray-500">{type}</span> : null}{badge && badge > 1 ? <span className="rounded-full bg-[#14213D] px-1.5 text-[11px] text-white">{badge}</span> : null}</span>
        </span>
        {mark ? <span className={`shrink-0 text-lg font-black leading-none ${mark === 'done' ? 'text-green-600' : mark === 'miss' ? 'text-red-600' : 'text-gray-500'}`}>{mark === 'done' ? '✓' : mark === 'miss' ? '✗' : '–'}</span> : null}
      </button>
      {lawHref ? <a href={lawHref} title="The details of this task" aria-label="The details of this task" onClick={e => { e.stopPropagation(); if (openTaskCard(lawHref)) e.preventDefault() }} className="absolute left-[0.95rem] top-[2.5rem] text-[15px] leading-none text-blue-700">ⓘ</a> : null}
    </div>
  )
}
