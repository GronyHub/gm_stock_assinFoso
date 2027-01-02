'use client'
import { useState } from 'react'
import { dropJson, useJson } from '../_hub/HubListKit'
import StaffListEditor from './StaffListEditor'

// Who holds the CEO and Manager positions, for every page of the app (setting position_holders). Lives in Settings.
export default function PositionHolders() {
  const { data: raw, reload } = useJson<{ holders?: { ceo: string[]; manager: string[] }; managers?: string[]; data?: { holders?: { ceo: string[]; manager: string[] }; managers?: string[] } }>('/api/flag-owners', {})
  const d = raw?.holders ? raw : raw?.data
  const open = true
  const holders = d?.holders, managers = d?.managers ?? []
  const [saved, setSaved] = useState(false)
  const set = async (h: { ceo: string[]; manager: string[] }) => { await fetch('/api/flag-owners', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ holders: h }) }); dropJson('/api/flag-owners'); reload(); setSaved(true); setTimeout(() => setSaved(false), 3000) }
  return (
    <>
    <StaffListEditor />
    <div className="mt-2 rounded-xl border border-gray-200 bg-gray-50 p-2">
      <p className="text-[13px] font-bold text-gray-900">👤 Who holds the CEO and Manager positions</p>
      {open && holders && <div className="mt-1.5 space-y-1.5">
        {saved && <p className="rounded-lg bg-green-100 px-3 py-1 text-[12px] font-bold text-green-800">✓ Saved. It is already in effect.</p>}
        <p className="text-[12px] text-gray-500">The Opener is the first to clock in each day; the Closer is the one the rota names (or, if none, the last to clock out). Choose who is the CEO and who is a Manager (for every page).</p>
        {(['ceo', 'manager'] as const).map(pos => <div key={pos}><p className="text-[12px] font-semibold text-gray-700">{pos === 'ceo' ? 'CEO' : 'Manager'}</p><div className="flex flex-wrap gap-1.5">{managers.map(m => { const on = holders[pos].includes(m); return <button key={m} type="button" aria-pressed={on} onClick={() => void set({ ...holders, [pos]: on ? holders[pos].filter(x => x !== m) : [...holders[pos], m] })} className={`rounded-full px-3 py-1 text-[12px] font-bold ${on ? 'bg-indigo-600 text-white' : 'bg-white text-gray-700 ring-1 ring-gray-300'}`}>{on ? '✓ ' : ''}{m.charAt(0).toUpperCase() + m.slice(1)}</button> })}</div></div>)}
      </div>}
    </div>
    </>
  )
}

