'use client'
import { useState, type ReactNode } from 'react'
import type { HubCtx } from './useHubState'
import { TeamBody } from './HubTeamReadOnly'

// The Team page for the owner and Joe: who is in and the rota first, then the manager tools (team list, pay, display, training, rota, notices, questions, penalties and the rest).
// A padlock on a section means staff cannot see it (they get only Who is in and the rota).
// A person's own pages are not here: to see those, use Settings > View Portal As.
export default function HubTeamPage({ h, sections, onClose }: { h: HubCtx; sections: { key: string; label: string; node: ReactNode }[]; onClose: () => void }) {
  const [key, setKey] = useState('now')
  const all = [{ key: 'now', label: 'Who is in', node: <TeamBody h={h} onPerson={n => window.dispatchEvent(new CustomEvent('open-person', { detail: n }))} /> }, ...sections]
  const cur = all.find(s => s.key === key) ?? all[0]
  return (
    <div className="fixed inset-x-0 top-0 bottom-[var(--tabs-h,56px)] z-[74] flex flex-col bg-white" role="dialog" aria-label="Team">
      <div className="flex items-center gap-2 border-b border-gray-200 px-3 py-2">
        <p className="text-[15px] font-extrabold text-[#14213D]">🧑‍🤝‍🧑 Team</p>
        <button type="button" onClick={onClose} className="ml-auto rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
      </div>
      <p className="border-b border-gray-100 bg-yellow-50 px-3 py-1 text-[12px] text-gray-700">🔒 means staff cannot see it. They see only Who is in and the rota.</p>
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">{cur.node}</div>
      <div className="flex flex-nowrap gap-1 overflow-x-auto border-t border-gray-300 bg-white px-2 py-1.5 shadow-[0_-2px_6px_rgba(0,0,0,0.08)]" role="tablist" aria-label="Team sections">
        {all.map(s => <button key={s.key} type="button" role="tab" aria-selected={cur.key === s.key} onClick={() => setKey(s.key)} className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-bold ${cur.key === s.key ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{['Pay', 'Training'].includes(s.label) && <span title="The Team page (everyone). Me has its own, for you only." aria-label="Team page">🧑‍🤝‍🧑 </span>}{s.key !== 'now' && <span title="Staff cannot see this" aria-label="Staff cannot see this">🔒 </span>}{s.label}</button>)}
      </div>
    </div>
  )
}
