'use client'
import { useEffect } from 'react'
import { CH_CHILD_PERSON, type CHView } from '../_components/chViewData'
import type { HubCtx } from './useHubState'

// UK and C&H on the phone (22 Dec 2026): the submenus of the person (UK) or child (C&H) chosen on the bottom bar, as chips along the top.
// The desktop has these in the left side menu, which a phone does not have. Hidden from 640px wide.
type Chip = { id: number; label: string }
export default function HubAreaTopMenu({ h }: { h: HubCtx }) {
  const A = h as unknown as {
    outerTab: string; lossView: string
    uk: { selectedSubmenuId: number | null; pickPerson: (p: never) => void; pickSubmenu: (id: number) => void }
    ch: { submenus: { id: number; name: string }[]; selectedSubmenuId: number | null; pickSubmenu: (id: number) => void }
    ukAllSubmenus: { id: number; person: string; name: string }[]; ukGeneralSubmenus: { id: number; name: string }[]
    settingsOpen?: boolean
  }
  const isUk = A.outerTab === 'uk'
  const selUk = A.ukAllSubmenus.find(s => s.id === A.uk.selectedSubmenuId)
  const selGeneral = A.ukGeneralSubmenus.some(g => g.id === A.uk.selectedSubmenuId)
  const person = selUk?.person ?? (selGeneral ? 'General' : '')
  const chips: Chip[] = isUk
    ? (person === 'General' ? A.ukGeneralSubmenus.map(g => ({ id: g.id, label: g.name })) : A.ukAllSubmenus.filter(s => s.person === person).map(s => ({ id: s.id, label: s.name })))
    : (CH_CHILD_PERSON[A.lossView as CHView] ? A.ch.submenus.map(s => ({ id: s.id, label: s.name })) : [])
  const selected = isUk ? A.uk.selectedSubmenuId : A.ch.selectedSubmenuId
  // Nothing chosen yet (arriving from Settings): open the first one, so the page is never the empty "pick one from the left" message.
  useEffect(() => {
    if (!isUk) { if (chips.length > 0 && !chips.some(c => c.id === selected)) A.ch.pickSubmenu(chips[0].id); return }
    if (selected == null && A.ukAllSubmenus.length > 0) { const f = A.ukAllSubmenus[0]; A.uk.pickPerson(f.person as never); A.uk.pickSubmenu(f.id) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isUk, selected, chips.length, A.ukAllSubmenus.length, A.lossView])
  if (A.settingsOpen || chips.length === 0) return null
  const pick = (id: number) => (isUk ? A.uk.pickSubmenu(id) : A.ch.pickSubmenu(id))
  return (
    <nav aria-label={isUk ? `${person} menus` : 'Menus'} className="sticky top-0 z-30 flex shrink-0 items-stretch gap-1 overflow-x-auto border-b border-gray-200 bg-white px-2 py-1 [scrollbar-width:none] sm:hidden [&::-webkit-scrollbar]:hidden">
      {chips.map(c => (
        <button key={c.id} type="button" onClick={() => pick(c.id)} aria-pressed={selected === c.id}
          className={`!min-h-0 !min-w-0 flex-none whitespace-nowrap rounded-full border px-3 py-1 text-[13px] ${selected === c.id ? 'border-[#14213D] bg-[#14213D] text-white' : 'border-gray-300 bg-white text-gray-700'}`}>{c.label}</button>
      ))}
    </nav>
  )
}
