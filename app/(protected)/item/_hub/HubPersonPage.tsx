'use client'
import PageToDo from '@/components/PageToDo'
import { useState, type ReactNode } from 'react'

// One person's pages for the owner and managers (opened by tapping their photo in the top row): the same bottom chips as the Me page (Summary, Time, Points, Training, HR, Dress, Meeting, PIN),
// but for that person. Tapping your own photo opens Me instead, so there is only one version of your own pages.
export default function HubPersonPage({ name, sections, onClose, initial, canSeeAs }: { canSeeAs?: boolean; initial?: string; name: string; sections: { key: string; label: string; node: ReactNode }[]; onClose: () => void }) {
  const [key, setKey] = useState(initial && sections.some(x => x.key === initial) ? initial : (sections[0]?.key ?? ''))
  const cur = sections.find(s => s.key === key) ?? sections[0]
  const nm = name.charAt(0).toUpperCase() + name.slice(1)
  return (
    <div className="fixed inset-x-0 top-[var(--toprow-h,0px)] bottom-[var(--tabs-h,56px)] z-[74] flex flex-col bg-white" role="dialog" aria-label={nm}>
      <ChipLine title={nm} items={sections} cur={cur?.key ?? ''} onPick={setKey}
        end={canSeeAs ? <button type="button" title={`See the app as ${nm}`} aria-label={`See the app as ${nm}`} onClick={() => { void fetch('/api/impersonate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name }) }).then(r => { if (r.ok) window.location.href = '/item' }) }} className="shrink-0 rounded-full bg-amber-100 px-1.5 text-[12px] leading-5">👁</button> : null} />
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">{cur?.node}</div>
    </div>
  )
}

// THE header line of the five top-row pages (Me, each person, Team): the page's name, its chips scrolling sideways, and an optional button at the end.
// One component, so a change here changes all of them.
export function ChipLine({ title, items, cur, onPick, end, lockFor, todo }: { todo?: string[]; title: ReactNode; items: { key: string; label: string }[]; cur: string; onPick: (k: string) => void; end?: ReactNode; lockFor?: (k: string) => boolean }) {
  return (
    <div className="flex items-center gap-1 border-b border-gray-200 bg-white px-1.5 py-0.5">
      <p className="shrink-0 pr-0.5 text-[12px] font-extrabold text-[#14213D]">{title}</p>
      <div className="flex min-w-0 flex-1 flex-nowrap gap-0.5 overflow-x-auto [scrollbar-width:none]" role="tablist">
        {items.map(s => <button key={s.key} type="button" role="tab" aria-selected={cur === s.key} onClick={() => onPick(s.key)} className={`shrink-0 whitespace-nowrap rounded-full px-2 py-px text-[11px] font-bold leading-4 ${cur === s.key ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{lockFor?.(s.key) ? <span title="Staff cannot see this" aria-label="Staff cannot see this">🔒 </span> : null}{s.label}</button>)}
      </div>
      {todo && <PageToDo pages={todo} />}
      {end}
    </div>
  )
}
