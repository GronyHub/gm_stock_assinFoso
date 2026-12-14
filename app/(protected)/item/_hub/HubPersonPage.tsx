'use client'
import { useState, type ReactNode } from 'react'

// One person's pages for the owner and managers (opened by tapping their photo in the top row): the same bottom chips as the Me page (Summary, Time, Points, Training, HR, Dress, Meeting, PIN),
// but for that person. Tapping your own photo opens Me instead, so there is only one version of your own pages.
export default function HubPersonPage({ name, sections, onClose, initial, canSeeAs }: { canSeeAs?: boolean; initial?: string; name: string; sections: { key: string; label: string; node: ReactNode }[]; onClose: () => void }) {
  const [key, setKey] = useState(initial && sections.some(x => x.key === initial) ? initial : (sections[0]?.key ?? ''))
  const cur = sections.find(s => s.key === key) ?? sections[0]
  const nm = name.charAt(0).toUpperCase() + name.slice(1)
  return (
    <div className="fixed inset-x-0 top-[var(--toprow-h,0px)] bottom-[var(--tabs-h,56px)] z-[74] flex flex-col bg-white" role="dialog" aria-label={nm}>
      <div className="flex items-center gap-2 border-b border-gray-200 px-3 py-2">
        <p className="text-[15px] font-extrabold text-[#14213D]">👤 {nm}</p>
        {canSeeAs && <button type="button" onClick={() => { void fetch('/api/impersonate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: name }) }).then(r => { if (r.ok) window.location.href = '/item' }) }} className="ml-auto rounded-full bg-amber-100 px-3 py-1 text-[12px] font-bold text-amber-900">👁 See as {nm}</button>}
        <button type="button" onClick={onClose} className="ml-auto rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
      </div>
      <div className="flex flex-nowrap gap-0.5 overflow-x-auto border-b border-gray-200 bg-white px-1.5 py-0.5 [scrollbar-width:none]" role="tablist" aria-label={`${nm}'s pages`}>
        {sections.map(s => <button key={s.key} type="button" role="tab" aria-selected={cur?.key === s.key} onClick={() => setKey(s.key)} className={`shrink-0 whitespace-nowrap rounded-full px-2 py-px text-[11px] font-bold leading-4 ${cur?.key === s.key ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{s.label}</button>)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">{cur?.node}</div>
    </div>
  )
}
