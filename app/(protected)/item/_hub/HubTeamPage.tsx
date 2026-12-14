'use client'
import { useState, type ReactNode } from 'react'
import type { HubCtx } from './useHubState'

// The Team page for the owner and Joe: who is in and the rota first, then the manager tools (team list, pay, display, training, rota, notices, questions, penalties and the rest).
// A padlock on a section means staff cannot see it (they get only Who is in and the rota).
// A person's own pages are not here: to see those, use Settings > View Portal As.
export default function HubTeamPage({ h, sections, onClose }: { h: HubCtx; sections: { key: string; label: string; node: ReactNode }[]; onClose: () => void }) {
  // Who is in is the photo row at the top of the app (tap a photo for that person's page, with See as there), and the rota is on Me: the Team page is only the owner's tools.
  const all = sections
  const [key, setKey] = useState(sections[0]?.key ?? '')
  const cur = all.find(s => s.key === key) ?? all[0]
  return (
    <div className="fixed inset-x-0 top-[var(--toprow-h,0px)] bottom-[var(--tabs-h,56px)] z-[74] flex flex-col bg-white" role="dialog" aria-label="Team">
      <div className="flex items-center gap-2 border-b border-gray-200 px-3 py-2">
        <p className="text-[15px] font-extrabold text-[#14213D]">🧑‍🤝‍🧑 Team</p>
        <button type="button" onClick={onClose} className="ml-auto rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
      </div>
      <div className="flex flex-nowrap gap-0.5 overflow-x-auto border-b border-gray-200 bg-white px-1.5 py-0.5 [scrollbar-width:none]" role="tablist" aria-label="Team sections">
        {all.map(s => <button key={s.key} type="button" role="tab" aria-selected={cur.key === s.key} onClick={() => setKey(s.key)} className={`shrink-0 whitespace-nowrap rounded-full px-2 py-px text-[11px] font-bold leading-4 ${cur.key === s.key ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{s.key !== 'now' && <span title="Staff cannot see this" aria-label="Staff cannot see this">🔒 </span>}{s.label}</button>)}
      </div>
      <p className="border-b border-gray-100 bg-yellow-50 px-3 py-1 text-[12px] text-gray-700">Staff have no Team page. 🔒 marks what only owners and managers can open.</p>
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">{cur.node}</div>
    </div>
  )
}
