'use client'
import { openAbsenceReport } from '@/lib/absenceReport'

// The button to report being late or absent, or a change in availability (more or less time to work). Written in full, no icon.
export default function AbsenceButton({ className }: { className?: string }) {
  return <button type="button" onClick={openAbsenceReport} className={className ?? 'chip-xs flex h-5 shrink-0 items-center whitespace-nowrap rounded-full border border-white/50 px-2 text-[10px] font-bold'}>Report late, absent or availability</button>
}
