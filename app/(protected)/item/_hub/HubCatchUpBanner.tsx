'use client'
import { useJson } from './HubListKit'

// For a staff member who missed a weekly target: what is still left to catch up. They cannot clock in until it is done (the owner switches this on per target, see lib/catchup.ts).
type D = { locked?: boolean; blockClockIn?: boolean; items?: { label: string; left: number; unit: string }[] }
export default function HubCatchUpBanner() {
  const { data } = useJson<D & { data?: D }>('/api/catchup', {})
  const d: D | undefined = data?.items ? data : data?.data
  if (!d?.locked || !d.items?.length) return null
  return (
    <div role="status" className="fixed inset-x-2 bottom-[calc(var(--tabs-h,56px)+var(--chips-h,0px)+4px)] z-40 rounded-xl bg-red-700 px-3 py-2 text-[12px] font-semibold leading-snug text-white shadow-lg">
      🔒 Catch up on last week{d.blockClockIn ? ' before you clock in' : ''}: {d.items.map(i => `${i.left} ${i.unit} (${i.label})`).join(' · ')}
    </div>
  )
}
