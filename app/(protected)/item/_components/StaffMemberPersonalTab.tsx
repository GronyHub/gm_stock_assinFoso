'use client'
import { useState, useEffect } from 'react'
import ManageLogPanel from './ManageLogPanel'
import DressCodeFlagsPanel from './DressCodeFlagsPanel'
import StaffMeetingPanel from './StaffMeetingPanel'
import StaffTimesView from './StaffTimesView'
import ProfileTab from './ProfileTab'
import SupervisorClockOut from './SupervisorClockOut'
import SupervisorBreak from './SupervisorBreak'
import { PenaltyCard } from '@/components/PenaltyChip'
import PersonWaiting from '@/components/PersonWaiting'
import PersonLaws from './PersonLaws'
import PersonUpcoming from './PersonUpcoming'
import dynamic from 'next/dynamic'
const PersonRecord = dynamic(() => import('./TodayContent'), { ssr: false, loading: () => <p className="py-10 text-center text-xs text-gray-400">Loading…</p> })
import { PayslipsTab } from '../../staff/StaffClient'

export type TabKey = 'waiting' | 'done' | 'laws' | 'times' | 'violations' | 'payslips' | 'profile' | 'tasks' | 'dressCode' | 'meeting' | 'pin'

const TABS: { key: TabKey; icon: string; label: string }[] = [
  { key: 'waiting', icon: '📋', label: 'Me' },
  { key: 'done', icon: '✔', label: 'Done' },
  { key: 'laws', icon: '📜', label: 'Tasks and rules' },
  { key: 'times', icon: '🕐', label: 'Times' },
  { key: 'violations', icon: '⚖', label: 'Penalty Points' },
  { key: 'payslips', icon: '💵', label: 'Payslips' },
  { key: 'profile', icon: '👤', label: 'Profile' },
  { key: 'tasks', icon: '✅', label: 'Tasks' },
  { key: 'dressCode', icon: '👕', label: 'Dress Code' },
  { key: 'meeting', icon: '🗣️', label: 'Meeting' },
  { key: 'pin', icon: '🔑', label: 'PIN' },   // managers only, on another person (150: the owner Team page)
]

export default function StaffMemberPersonalTab({
  staffName, username, role, canManage, staffRoster, routablePages, categoryIds, initialTab, onClose, hideTabs,
}: {
  // The Waiting page shows the tabs as tiles of its own and this page inline under them, so it carries no tab row.
  hideTabs?: boolean
  onClose?: () => void
  staffName: string
  username: string
  role: string
  canManage: boolean
  staffRoster: string[]
  routablePages: string[]
  categoryIds: Record<string, number>
  // Defaults to Tasks (the pane's own "Staff Members" row still lands
  // there), but PresentStaffBar/StaffMemberModal opens straight onto Times
  // instead, since that's specifically what tapping a name there is for.
  initialTab?: TabKey
}) {
  // Payslips and Profile belong to one person: only their own page shows them.
  const isSelf = staffName.toLowerCase() === username.toLowerCase()
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab ?? 'tasks')
  // Supervisors see a team member's Waiting for me here (read-only), if they may look at that person.
  const [mayView, setMayView] = useState(false)
  useEffect(() => { if (isSelf) return; fetch('/api/my-day?people=1', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => { const ok = Array.isArray(d?.people) && d.people.includes(staffName.toLowerCase()); setMayView(ok); if (!ok) setActiveTab(t => (t === 'waiting' ? 'times' : t)) }).catch(() => setActiveTab(t => (t === 'waiting' ? 'times' : t))) }, [isSelf, staffName])
  const [tasksData, setTasksData] = useState<any[]>([])
  const [tasksLoading, setTasksLoading] = useState(false)

  // Fetch tasks assigned to this staff member
  useEffect(() => {
    if (activeTab !== 'tasks') return
    setTasksLoading(true)
    fetch(`/api/tasks?assigned_to=${encodeURIComponent(staffName)}`)
      .then(r => r.ok ? r.json() : [])
      .then(d => {
        setTasksData(Array.isArray(d) ? d : [])
        setTasksLoading(false)
      })
      .catch(() => setTasksLoading(false))
  }, [staffName, activeTab])

  function TasksView() {
    return (
      <div>
        {tasksLoading ? (
          <div className="text-center text-gray-400 py-4 text-sm">Loading tasks...</div>
        ) : tasksData.length === 0 ? (
          <div className="text-center text-gray-400 py-4 text-sm">No tasks assigned</div>
        ) : (
          <div className="space-y-2">
            {tasksData.map((task: any) => (
              <div key={task.id} className="border border-gray-200 rounded-lg p-3 bg-gray-50">
                <div className="font-medium text-gray-900">{task.property_name ? `${task.property_name}: ` : ''}{task.title}{task.vendor ? ` (${task.vendor})` : ''}</div>
                {task.notes && <div className="text-sm text-gray-600 mt-1">{task.notes}</div>}
                {task.due_date && <div className="text-xs text-gray-500 mt-1">Due: {String(task.due_date).slice(0, 10)}{task.due_time ? ` at ${task.due_time}` : ''}</div>}
                <div className="flex items-center gap-2 mt-2">
                  <input type="checkbox" checked={!!task.done} disabled={!isSelf && !canManage} className="w-5 h-5" onChange={() => {
                    setTasksData(prev => prev.map((x: any) => x.id === task.id ? { ...x, done: !x.done } : x))
                    void fetch(`/api/tasks/${task.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ done: !task.done }) }).catch(() => {})
                  }} />
                  <span className="text-xs text-gray-600">{task.done ? 'Done' : 'Tap the box when it is done'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="px-2 pt-2 space-y-2">
      {!hideTabs && <div className="flex items-start gap-1">
      <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto pb-0.5">
        {TABS.filter(t => (isSelf || (t.key !== 'payslips' && t.key !== 'profile')) && (t.key !== 'pin' || (!isSelf && canManage)) && (t.key !== 'violations' || isSelf || canManage) && (t.key !== 'waiting' || isSelf || mayView) && (t.key !== 'done' || isSelf || mayView) && (t.key !== 'laws' || isSelf || mayView)).map(t => (
          <button key={t.key} type="button" ref={el => { if (el && activeTab === t.key) el.scrollIntoView({ inline: 'center', block: 'nearest' }) }} onClick={() => setActiveTab(t.key)}
            className={`shrink-0 flex items-center gap-1 text-[12px] font-semibold px-2.5 py-1.5 rounded-lg transition whitespace-nowrap ${
              activeTab === t.key ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}>
            <span>{t.icon}</span>{t.label}
          </button>
        ))}
      </div>
      {onClose && <button type="button" onClick={onClose} className="shrink-0 rounded-lg bg-gray-100 px-2.5 py-1.5 text-[12px] font-bold text-gray-700">✕ Close</button>}
      </div>}

      <div className="border border-gray-200 rounded-xl bg-white overflow-hidden">
        {activeTab === 'laws' && (isSelf || mayView || role === 'owner' || username.toLowerCase() === 'joe') && <PersonLaws staff={staffName.toLowerCase()} />}
        {activeTab === 'done' && (isSelf || mayView) && <PersonRecord forStaff={staffName.toLowerCase()} />}
        {activeTab === 'waiting' && !isSelf && mayView && <PersonWaiting forName={staffName.toLowerCase()} />}
        {activeTab === 'waiting' && isSelf && (
          <PersonWaiting onNavigate={i => {
            if (i.hub) setActiveTab(i.hub as TabKey)
            else if (i.href) window.dispatchEvent(new CustomEvent('hub-open', { detail: { path: i.href, handled: false } }))
          }} />
        )}
        {activeTab === 'times' && !isSelf && <><SupervisorBreak staffName={staffName} /><SupervisorClockOut staffName={staffName} /></>}
        {activeTab === 'times' && <div className="p-3"><PersonUpcoming staff={staffName} /><StaffTimesView staffName={staffName} username={username} onOpenDone={() => setActiveTab('done')} /></div>}
        {activeTab === 'violations' && (
          <div className="space-y-3 p-2">
            <PenaltyCard staff={isSelf ? undefined : staffName} />
            <div className="rounded-xl border border-gray-200 p-3"><ManageLogPanel category="team_behaviour_log" label="Behaviour incidents logged by managers" icon="🚦" filterAboutStaff={staffName} /></div>
            <div className="rounded-xl border border-gray-200 p-3"><ManageLogPanel category="staff_display" label="Display incidents logged by managers" icon="📌" filterAboutStaff={staffName} /></div>
          </div>
        )}
        {activeTab === 'payslips' && (isSelf || role === 'owner' || username.toLowerCase() === 'joe') && <div className="p-2"><PayslipsTab role={role} username={username} viewingStaff={staffName} /></div>}
        {activeTab === 'profile' && isSelf && <div className="p-2"><ProfileTab /></div>}
        {activeTab === 'tasks' && <div className="p-3"><TasksView /></div>}
        {activeTab === 'pin' && !isSelf && canManage && (
          <div className="space-y-2 p-3">
            <p className="text-[13px] text-gray-600">If {staffName.charAt(0).toUpperCase() + staffName.slice(1)} has forgotten their PIN, reset it. They choose a new one the next time they open their account.</p>
            <button type="button" onClick={async () => {
              if (!confirm(`Reset ${staffName.charAt(0).toUpperCase() + staffName.slice(1)}'s PIN? They will choose a new one next time they open their account.`)) return
              const r = await fetch('/api/profile-pin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reset', username: staffName }) }).catch(() => null)
              alert(r && r.ok ? 'The PIN is reset.' : 'Could not reset the PIN.')
            }} className="w-full rounded-xl bg-amber-100 py-2.5 text-[14px] font-bold text-amber-900">🔑 Reset PIN</button>
          </div>
        )}
        {activeTab === 'dressCode' && <DressCodeFlagsPanel filterStaff={staffName} />}
        {activeTab === 'meeting' && (
          <div className="p-3"><StaffMeetingPanel staffRoster={staffRoster} routablePages={routablePages} filterStaff={staffName} /></div>
        )}
      </div>
    </div>
  )
}
