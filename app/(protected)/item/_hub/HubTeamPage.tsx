'use client'
import { useState, type ReactNode } from 'react'
import type { HubCtx } from './useHubState'
import { useTeamName } from '@/lib/usePropertyTypes'
import { ChipLine } from './HubPersonPage'

// The Team page for the owner and Joe: who is in and the rota first, then the manager tools (team list, pay, display, training, rota, notices, questions, penalties and the rest).
// A padlock on a section means staff cannot see it (they get only Who is in and the rota).
// A person's own pages are not here: to see those, use Settings > View Portal As.
export default function HubTeamPage({ h, sections, onClose, startKey }: { h: HubCtx; sections: { key: string; label: string; node: ReactNode }[]; onClose: () => void; startKey?: string }) {
  // Who is in is the photo row at the top of the app (tap a photo for that person's page, with See as there), and the rota is on Me: the Team page is only the owner's tools.
  const teamLabel = useTeamName()
  const all = sections
  const [key, setKey] = useState(startKey ?? sections[0]?.key ?? '')
  const cur = all.find(s => s.key === key) ?? all[0]
  return (
    <div className="fixed inset-x-0 top-[var(--toprow-h,0px)] bottom-[var(--tabs-h,56px)] z-[74] flex flex-col bg-white" role="dialog" aria-label="Team">
      <ChipLine title={teamLabel} items={all} cur={cur?.key ?? ""} onPick={setKey} />
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">{cur ? cur.node : <p className="p-3 text-sm text-gray-500">Nothing here for you yet. Done, Points, Tasks and rules, Training, Rota and Time are on the bottom bar.</p>}</div>
    </div>
  )
}
