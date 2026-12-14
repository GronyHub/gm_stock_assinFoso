'use client'
import { useState } from 'react'
import { TimesTab } from '../../staff/StaffClient'
import ClockCorrectionsLog from './ClockCorrectionsLog'

// The Shop's "Times" tab: the whole team's times in one grid: the days to come (planned on the rota), today, and the recorded past.
// Read only: staff clock in and out from the Times tab on their own profile. The owner and Joe get a small calendar icon to plan the rota.
export default function ShopTeamTimes({ username, role, canManage, toolbarSlot }: { username: string; role: string; canManage: boolean; toolbarSlot?: string }) {
  const [log, setLog] = useState(false)
  return (
    <div className={toolbarSlot ? 'space-y-1' : 'space-y-2'}>
      {log && canManage && <ClockCorrectionsLog defaultOpen me={username} onClose={() => setLog(false)} />}
      <TimesTab username={username} role={role} readOnly toolbarSlot={toolbarSlot} extraToolbar={canManage ? (<>
        <button type="button" onClick={() => setLog(l => !l)} title="Time approvals: who asked, who approved, and when" aria-label="Time approvals"
          className={`${toolbarSlot ? 'h-5 w-6 rounded-md text-[12px]' : 'h-8 w-8 rounded-lg text-base'} flex items-center justify-center border ${log ? 'border-blue-400 bg-blue-50' : 'border-gray-200 bg-white'}`}>🕐</button>
      </>) : undefined} />
    </div>
  )
}
