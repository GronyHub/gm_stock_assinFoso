'use client'
import { openAbsenceReport } from '@/lib/absenceReport'

// The 🙋 button: report being late or absent, or a change in availability (more or less time to work).
export default function AbsenceButton() {
  return <button type="button" onClick={openAbsenceReport} title="Late, absent, or my availability changed" aria-label="Report late, absent, or a change in my availability" className="chip-xs flex h-5 shrink-0 items-center gap-0.5 rounded-full border border-white/50 px-1.5 text-[10px] font-bold">🙋<span className="hidden sm:inline"> Report</span></button>
}
