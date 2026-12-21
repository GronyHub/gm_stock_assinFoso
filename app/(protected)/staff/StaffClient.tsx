'use client'
import { useState, useEffect, useMemo, useRef, Fragment, Suspense, useCallback } from 'react'
import { EVER_STAFF, ACTIVE_STAFF, ADMIN_STAFF, STAFF_HEX, STAFF_BADGE, STAFF_BADGE_BORDER, staffLabel, isActiveStaff } from '@/lib/staffList'
import Link from 'next/link'
import { createPortal } from 'react-dom'
import { useSlot } from '@/lib/useSlot'
import { useSearchParams, useRouter, usePathname } from 'next/navigation'
import { fmtDate, fmtOrdinalDate } from '@/lib/fmtDate'
import { usePolling } from '@/lib/usePolling'
import ManageLogPanel from '../item/_components/ManageLogPanel'
import ClockInOutPanel, { type Mine } from './ClockInOutPanel'
import FixRow0 from '@/components/FixRow'
import SourceDot from '@/components/SourceDot'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, Cell,
} from 'recharts'
const FixRow = (p: { label: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode }) => <FixRow0 {...p} roomy />

// History views (times, payslips) show everyone who ever worked here, so Rawlings's records stay visible; the "add" lists use the active staff only.
const STAFF = EVER_STAFF
const ACTIVE = ACTIVE_STAFF

// Ghana runs on UTC year-round with no DST, so "now in Ghana" is just UTC
// now -- using getUTCHours/getUTCMinutes here (instead of the device's own
// local getters) means a clock-in recorded from a phone set to any other
// timezone still lands on the correct Ghana wall-clock time.
function nowAsHHMM() {
  const d = new Date()
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

function hhmmTo12h(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':')
  let h = parseInt(hStr, 10)
  const m = mStr
  const suffix = h >= 12 ? 'pm' : 'am'
  if (h === 0) h = 12
  else if (h > 12) h -= 12
  return `${h}:${m}${suffix}`
}

function nowAs12h(): string {
  return hhmmTo12h(nowAsHHMM())
}

const SHORT_MON = ['Ja','Fe','Mr','Ap','My','Ju','Jl','Au','Se','Oc','No','De']
const SHORT_DAY = ['Su','Mo','Tu','We','Th','Fr','Sa']
function fmtShortDate(raw: string): string {
  const d = new Date(raw.length === 10 ? raw + 'T00:00:00' : raw)
  if (isNaN(d.getTime())) return raw
  const yr = String(d.getFullYear()).slice(-2)
  return `${d.getDate()} ${SHORT_MON[d.getMonth()]} ${yr}-${SHORT_DAY[d.getDay()]}`
}

const FULL_MON = ['January','February','March','April','May','June','July','August','September','October','November','December']
function monthKeyLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number)
  return `${FULL_MON[m - 1]} ${y}`
}

function monthKeyShort(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number)
  return `${SHORT_MON[m - 1]} ${String(y).slice(-2)}`
}

function monthsBetween(from: string, to: string): number {
  const a = new Date(from + 'T00:00:00'), b = new Date(to + 'T00:00:00')
  return Math.max(0, (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth()))
}

const STAFF_CHART_COLORS = STAFF_HEX

function to12hToHHMM(t: string | null | undefined): string {
  if (!t) return ''
  const m = t.trim().match(/^(\d{1,2}):(\d{2})(am|pm)$/i)
  if (!m) return ''
  let h = parseInt(m[1], 10)
  const min = m[2]
  const suffix = m[3].toLowerCase()
  if (suffix === 'pm' && h !== 12) h += 12
  if (suffix === 'am' && h === 12) h = 0
  return `${String(h).padStart(2, '0')}:${min}`
}

const inputCls = 'w-full bg-gray-100 border border-gray-200 rounded-xl px-3 py-2.5 text-base text-gray-900 placeholder-gray-400 outline-none focus:ring-2 focus:ring-blue-400'
const labelCls = 'text-xs text-gray-400 font-medium mb-1 block'

const STAFF_COLORS: Record<string, string> = Object.fromEntries(EVER_STAFF.map(n => [staffLabel(n), STAFF_BADGE[n]]))

const SEVERITY_COLORS: Record<string, string> = {
  minor: 'bg-yellow-100 text-yellow-700',
  moderate: 'bg-orange-100 text-orange-700',
  serious: 'bg-red-100 text-red-600',
}

// Rota isn't here -- it's a shared weekly schedule across everyone at once,
// so it lives under Grony Manage's own submenu instead (see RotaTab's
// export below), not as one of this per-person/all-staff tab set.
const TABS = ['Times', 'Payslips', 'Profiles', 'Penalty Points', 'Role', 'Analytics'] as const
type Tab = (typeof TABS)[number]

const TAB_ICONS: Record<Tab, React.ReactNode> = {
  Times: (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
    </svg>
  ),
  Payslips: (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="8" y1="14" x2="16" y2="14"/><line x1="8" y1="17" x2="13" y2="17"/>
    </svg>
  ),
  Profiles: (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M5 17c0-1.66 1.79-3 4-3s4 1.34 4 3"/><line x1="14" y1="10" x2="19" y2="10"/><line x1="14" y1="13" x2="19" y2="13"/>
    </svg>
  ),
  'Penalty Points': (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
    </svg>
  ),
  Role: (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
    </svg>
  ),
  Analytics: (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>
    </svg>
  ),
}

function Badge({ n }: { n: number }) {
  if (!n) return null
  return <span className="ml-1 bg-red-100 text-red-600 text-[12px] font-bold px-1.5 py-0.5 rounded-full">{n}</span>
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function parseTimeMins(t: string | null) {
  if (!t) return null
  const m = t.match(/^(\d+):(\d+)(am|pm)$/i)
  if (!m) return null
  let h = parseInt(m[1]), min = parseInt(m[2])
  const ap = m[3].toLowerCase()
  if (ap === 'pm' && h !== 12) h += 12
  if (ap === 'am' && h === 12) h = 0
  return h * 60 + min
}
function minsTo12h(mins: number) {
  let h = Math.floor(mins / 60) % 24, m = Math.round(mins % 60)
  const ap = h >= 12 ? 'pm' : 'am'
  h = h % 12 || 12
  return `${h}:${String(m).padStart(2, '0')}${ap}`
}
function minsToHrs(mins: number) {
  return `${Math.floor(mins / 60)}h ${Math.round(mins % 60)}m`
}
function dayDurationLabel(tIn: string | null | undefined, tOut: string | null | undefined) {
  const tin = parseTimeMins(tIn ?? null), tout = parseTimeMins(tOut ?? null)
  if (tin == null || tout == null) return null
  return minsToHrs(tout >= tin ? tout - tin : (tout + 1440) - tin)
}

// ── Types ─────────────────────────────────────────────────────────────────────

type RecentRow = {
  id?: number; staff_name: string; work_date: string; actual_in: string | null; actual_out: string | null
  entered_by: string | null; in_source?: string | null; out_source?: string | null
}
// A dot next to a clock time shows how it got there: green for the actual
// Clock In/Out button (GPS-verified, see /api/staff-times/today), red for a
// manual adjustment (the "+ Add Entry"/edit forms, see /api/staff-times/entry
// and entry-id). No dot for older rows recorded before this distinction
// existed -- there's no way to know their origin, so guessing would mislead.
type Payslip = {
  id: number; staff_name: string; pay_month: string; payment_period: string | null
  hours_worked: string | null; pay_for_hours: string | null; overtime_hours: string | null
  pay_for_overtime: string | null; longevity_days: string | null; pay_for_longevity: string | null
  duty_allowance: string | null; data_allowance: string | null; ssnit: string | null
  childcare_allowance: string | null; total_salary: string | null
  excluded_from_payment?: boolean
}

type PaymentConfirmation = { pay_month: string; confirmed_by: string; confirmed_at: string; total_amount: string }

type Violation = {
  id: number; staff_name: string; violation: string; details: string | null
  severity: string; points: number; recorded_by: string | null; created_at: string
}

type AppUser = { id: number; username: string; display_name: string; email: string | null; role: string }

// ── TIMES TAB ─────────────────────────────────────────────────────────────────

function groupByDate(rows: RecentRow[]) {
  const map = new Map<string, Record<string, { in: string | null; out: string | null; inSource?: string | null; outSource?: string | null }>>()
  for (const r of rows) {
    if (!map.has(r.work_date)) map.set(r.work_date, {})
    map.get(r.work_date)![r.staff_name] = { in: r.actual_in, out: r.actual_out, inSource: r.in_source, outSource: r.out_source }
  }
  return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]))
}

// readOnly: the Shop's team view. Staff clock in and out from the Times tab on their own profile, so here nothing can be clocked, added or edited.
// toolbarSlot: the id of an element in the page's head line; the small buttons go there so the head stays one line (the bottom-bar Time page).
export function TimesTab({ username, role, openAddSignal, viewingStaff, readOnly = false, extraToolbar, toolbarSlot }: { username: string; role: string; openAddSignal?: number; viewingStaff?: string; readOnly?: boolean; extraToolbar?: React.ReactNode; toolbarSlot?: string }) {
  const slotEl = useSlot(toolbarSlot)
  const isAdmin = !readOnly && (role === 'owner' || role === 'admin' || ADMIN_STAFF.includes(username))
  // A per-person page (viewingStaff set) narrows every staff-keyed list/table
  // down to just this one name, and hides the "My Time Today" clock panel
  // unless you're looking at your own page -- clocking someone else in from
  // their page would be wrong, and the panel is otherwise meaningless there.
  const viewName = viewingStaff?.toLowerCase()
  const displayStaff = viewName ? [viewName] : STAFF
  const isOwnPage = !readOnly && (!viewingStaff || viewName === username.toLowerCase())

  // Deactivated (resigned/suspended/etc, see Users page) staff drop out of
  // the shared history grid below -- their times aren't deleted, just moved
  // into the separate "Inactive Staff Times" section further down, so the
  // active roster's columns don't keep showing someone who no longer works
  // here. Only applies to the shared !viewName view -- a per-person page
  // (e.g. an admin deliberately looking at one resigned staff member's own
  // records) still shows that one person regardless of status.
  const [inactiveStaff, setInactiveStaff] = useState<Set<string>>(new Set())
  useEffect(() => {
    fetch('/api/staff/status').then(r => r.ok ? r.json() : [])
      .then(rows => {
        const inactive = new Set(
          (Array.isArray(rows) ? rows : []).filter((r: { username: string; active: boolean }) => r.active === false).map((r: { username: string }) => r.username)
        )
        setInactiveStaff(inactive)
      })
      .catch(() => {})
  }, [])
  const activeDisplayStaff = viewName ? displayStaff : STAFF.filter(s => !inactiveStaff.has(s))
  const inactiveRosterStaff = viewName ? [] : STAFF.filter(s => inactiveStaff.has(s))
  const [showInactiveTimes, setShowInactiveTimes] = useState(false)
  // Owner-level view options: what the whole team sees on this page (set here by the owner and Joe), the view filter everyone has, and absence reports.
  const ownerLevel = role === 'owner' || role === 'admin' || ADMIN_STAFF.includes(username)
  const [display, setDisplay] = useState<{ hidden: string[]; hideEmpty: boolean }>({ hidden: [], hideEmpty: false })
  const [ownerSeeAll, setOwnerSeeAll] = useState(false)
  // The team's Times page (readOnly) holds recorded times only: the coming days are on the Rota page.
  const [viewMode, setViewMode] = useState<'all' | 'future' | 'past'>(readOnly ? 'past' : 'all')
  const [optsOpen, setOptsOpen] = useState(false)
  const [absOpen, setAbsOpen] = useState(false)
  const [absForm, setAbsForm] = useState({ type: 'absent' as 'absent' | 'late' | 'more' | 'less' | 'change', from: '', to: '', expected: '', reason: '', fromTime: '', toTime: '' })
  const [absMsg, setAbsMsg] = useState('')
  // "Report late or absent" from the clock-out card opens this panel.
  useEffect(() => { const f = (e: Event) => { (e as CustomEvent).detail.handled = true; setAbsOpen(true) }; window.addEventListener('open-absence-report', f); return () => window.removeEventListener('open-absence-report', f) }, [])
  const [absences, setAbsences] = useState<{ staff_name: string; start_date: string; end_date: string }[]>([])
  // Beside each recorded day (14 Dec 2026): the rota's planned hours, a reported absence or lateness, and the points those times earned.
  type Extras = { rota: { staff: string; date: string; sched_in: string | null; sched_out: string | null; is_off: boolean }[]; reports: { staff: string; start_date: string; end_date: string; type: string; expected_time: string | null }[]; points: { staff: string; day: string; points: number; reasons: string }[] }
  const [extras, setExtras] = useState<Extras | null>(null)
  useEffect(() => { fetch('/api/staff-times/extras', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setExtras((j?.data ?? j) as Extras)).catch(() => {}) }, [])
  const short = (t: string | null) => String(t ?? '').replace(':00', '').replace(/\s*(am|pm)$/i, (_m, x: string) => x[0].toLowerCase())
  const extraLine = (who: string, date: string, worked: boolean) => {
    if (!extras) return null
    const w = who.toLowerCase()
    const r = extras.rota.find(x => x.staff === w && x.date === date)
    const rep = extras.reports.find(x => x.staff === w && x.start_date <= date && x.end_date >= date)
    const pt = extras.points.find(x => x.staff === w && x.day === date)
    const planned = r && !r.is_off && r.sched_in
    const noShow = planned && !worked && !rep && date < new Date().toISOString().slice(0, 10)
    if (!r && !rep && !pt) return null
    return (
      <span className="block text-[10px] leading-[12px] text-gray-500" title={[planned ? `Rota ${r!.sched_in} to ${r!.sched_out}` : r?.is_off ? 'Off on the rota' : '', rep ? `Reported ${rep.type}${rep.expected_time ? ` (expected ${rep.expected_time})` : ''}` : noShow ? 'Not here and not reported' : '', pt ? `${pt.points} point${pt.points === 1 ? '' : 's'}: ${pt.reasons}` : ''].filter(Boolean).join(' · ')}>
        {planned ? <span className="text-blue-700">{short(r!.sched_in)}–{short(r!.sched_out)}</span> : r?.is_off ? <span>off</span> : null}
        {rep && <span className="ml-0.5 font-bold text-amber-700">{rep.type === 'late' ? '⏰rep' : '📣rep'}</span>}
        {noShow && <span className="ml-0.5 font-bold text-red-600">✗</span>}
        {pt && pt.points > 0 && <span className="ml-0.5 font-bold text-red-600">⚖{pt.points}</span>}
      </span>
    )
  }
  useEffect(() => { fetch('/api/shop-settings').then(r => r.ok ? r.json() : null).then(d => d?.times && setDisplay(d.times)).catch(() => {}) }, [])
  useEffect(() => { try { setOwnerSeeAll(localStorage.getItem('timesOwnerSeeAll') === '1') } catch { /* private window */ } }, [])
  const loadAbsences = () => fetch('/api/rota/absences').then(r => r.ok ? r.json() : []).then(d => setAbsences(Array.isArray(d) ? d.filter((a: { absence_type?: string | null }) => a.absence_type !== 'late') : [])).catch(() => {})
  useEffect(() => { void loadAbsences() }, [])
  async function saveDisplay(next: { hidden: string[]; hideEmpty: boolean }) {
    setDisplay(next)
    await fetch('/api/shop-settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ times: next }) }).catch(() => {})
  }
  async function reportAbsence() {
    setAbsMsg('')
    if (absForm.type === 'more' || absForm.type === 'less' || absForm.type === 'change') {   // a change in availability (21 Dec 2026), not an absence
      const r = await fetch('/api/rota/availability', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: absForm.type, from: absForm.from, to: absForm.to, fromTime: absForm.fromTime, toTime: absForm.toTime, note: absForm.reason }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) { setAbsMsg(j.error ?? 'Could not report it.'); return }
      setAbsMsg('Reported. Joe and the owner have been told.'); setAbsForm({ type: 'absent', from: '', to: '', expected: '', reason: '', fromTime: '', toTime: '' }); window.dispatchEvent(new Event('availability-changed'))
      return
    }
    const r = await fetch('/api/rota/absences/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: absForm.type, from: absForm.from, to: absForm.type === 'late' ? absForm.from : absForm.to || absForm.from, expected: absForm.expected, reason: absForm.reason }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) { setAbsMsg(j.error ?? 'Could not report it.'); return }
    setAbsMsg('Reported. Joe and the owner have been told.'); setAbsForm({ type: 'absent', from: '', to: '', expected: '', reason: '', fromTime: '', toTime: '' }); void loadAbsences(); load()
  }

  const [mine, setMine] = useState<Mine>(null)
  const [recent, setRecent] = useState<RecentRow[]>([])
  const [allRecords, setAllRecords] = useState<RecentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [historyError, setHistoryError] = useState('')   // set when the recorded times could not be loaded, so the grid says so instead of "No records yet"
  // Mirrors ClockInOutPanel's own pickingTime (see onPickingTimeChange below)
  // just so the background poll further down can still pause while it's
  // true, same as it already pauses while editing a row in the shared grid.
  const [panelPickingTime, setPanelPickingTime] = useState(false)
  const [opener, setOpener] = useState<string | null>(null)
  const [closer, setCloser] = useState<string | null>(null)
  const [showLog, setShowLog] = useState(false)
  const [showAnalytics, setShowAnalytics] = useState(false)

  const [editDate, setEditDate] = useState<string | null>(null)
  const [editIn, setEditIn] = useState('')
  const [editOut, setEditOut] = useState('')
  const [savingEdit, setSavingEdit] = useState(false)

  // Admin edit/add/delete state
  const [adminEditRow, setAdminEditRow] = useState<RecentRow | null>(null)
  const [adminEditIn, setAdminEditIn] = useState('')
  const [adminEditOut, setAdminEditOut] = useState('')
  const [adminEditSaving, setAdminEditSaving] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)

  // Driven by the RoleBar "+" shortcut menu.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (openAddSignal && isAdmin) setShowAddForm(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAddSignal])

  // STAFF (and every staff_name this writes) is lowercase -- normalize here
  // so a caller can pass either casing without silently forking a person's
  // records into two different-cased staff_name values.
  const [addStaff, setAddStaff] = useState(viewName ?? ACTIVE[0])
  const [addDate, setAddDate] = useState('')
  const [addIn, setAddIn] = useState('')
  const [addOut, setAddOut] = useState('')
  const [addSaving, setAddSaving] = useState(false)
  const [addErr, setAddErr] = useState('')

  function load() {
    // /api/staff-times/all isn't actually admin-restricted server-side (it
    // only checks for a logged-in session) -- it's the same shared history
    // everyone's Times tab now shows, so it's always fetched, not just for
    // admins. Admin-ness only gates which cells are clickable, further down.
    // Each request answers on its own: one failing must not leave the recorded times empty (the grid used to show "No records yet" in that case).
    const p1 = fetch('/api/staff-times/today').then(r => r.ok ? r.json() : { today: [], mine: null, recent: [] }).catch(() => ({ today: [], mine: null, recent: [] }))
    const p2 = fetch('/api/staff-times/all').then(async r => {
      if (!r.ok) {
        // The owner and Joe also see the server's own message, so a fault can be found.
        const j = await r.json().catch(() => null) as { error?: string } | null
        setHistoryError(`Could not load the recorded times (error ${r.status}${ownerLevel && j?.error ? `: ${j.error}` : ''}).`)
        return []
      }
      setHistoryError('')
      return r.json()
    }).catch(() => { setHistoryError('Could not load the recorded times (no answer from the server).'); return [] })
    Promise.all([p1, p2]).then(([d, all]) => {
      setMine(d.mine ?? null)
      setRecent(Array.isArray(d.recent) ? d.recent : [])
      setOpener(d.opener ?? null)
      setCloser(d.closer ?? null)
      setAllRecords(Array.isArray(all) ? all : [])
      setLoading(false)
    }).catch(() => setLoading(false))
  }

  useEffect(() => { load() }, [])
  usePolling(load, 600000, !panelPickingTime && editDate === null)

  // Upcoming Schedule -- a read-only preview of the next 7 days' rota
  // (built/edited in the Build tab, see RotaTab) shown right inside Times,
  // so this one screen covers past actual clock records AND the near-term
  // plan. Deliberately NOT a data merge: staff_times (actual, GPS-gated
  // clock events that feed payroll hour totals) and the rota (a plan that
  // gets revised) stay separate tables -- this just reads the existing
  // /api/rota endpoint for display.
  const [upcomingRota, setUpcomingRota] = useState<RotaEntry[]>([])
  useEffect(() => {
    const today = new Date()
    const next = new Date(today.getFullYear(), today.getMonth() + 1, 1)
    Promise.all([
      fetch(`/api/rota?year=${today.getFullYear()}&month=${today.getMonth() + 1}`).then(r => r.ok ? r.json() : []),
      fetch(`/api/rota?year=${next.getFullYear()}&month=${next.getMonth() + 1}`).then(r => r.ok ? r.json() : []),
    ]).then(([a, b]) => {
      const all = [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]
      const todayStr = today.toISOString().slice(0, 10)
      const cutoff = new Date(today)
      cutoff.setDate(cutoff.getDate() + 30)
      const cutoffStr = cutoff.toISOString().slice(0, 10)
      // The coming days (from tomorrow) sit in the same grid as the recorded times: past, present and future in one place.
      setUpcomingRota(all.filter((e: RotaEntry) => e.rota_date > todayStr && e.rota_date <= cutoffStr))
    }).catch(() => {})
  }, [])

  // The columns everyone sees: the active staff minus the people the owner and Joe have hidden (and, if asked, people with nothing in this period).
  // The owner and Joe can switch that off for themselves; the others never receive hidden people's rows at all (see /api/staff-times/all).
  const applyHide = !(ownerLevel && ownerSeeAll)
  const sinceStr = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10)
  const shownActive = viewName ? activeDisplayStaff : activeDisplayStaff.filter(n =>
    !(applyHide && display.hidden.includes(n)) &&
    !(applyHide && display.hideEmpty && !allRecords.some(r => r.staff_name === n && r.work_date >= sinceStr) && !upcomingRota.some(e => e.staff_name.toLowerCase() === n && !e.is_off)))
  const upcomingByDate = useMemo(() => {
    const map: Record<string, Record<string, RotaEntry>> = {}
    for (const e of upcomingRota) {
      if (!map[e.rota_date]) map[e.rota_date] = {}
      map[e.rota_date][e.staff_name] = e
    }
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b))
  }, [upcomingRota])

  async function adminSaveEdit() {
    if (!adminEditRow?.id) return
    setAdminEditSaving(true)
    const res = await fetch(`/api/staff-times/entry-id/${adminEditRow.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actual_in: adminEditIn || null, actual_out: adminEditOut || null }),
    })
    setAdminEditSaving(false)
    if (res.ok) {
      const updated = await res.json()
      setAllRecords(prev => prev.map(r => r.id === updated.id ? { ...r, ...updated } : r))
      setAdminEditRow(null)
    }
  }

  async function adminDelete(row: RecentRow) {
    if (!row.id || !confirm(`Delete time entry for ${row.staff_name} on ${row.work_date}?`)) return
    await fetch(`/api/staff-times/entry-id/${row.id}`, { method: 'DELETE' })
    setAllRecords(prev => prev.filter(r => r.id !== row.id))
  }

  async function adminAdd() {
    if (!addDate || !addIn) { setAddErr('Date and Time In are required'); return }
    setAddSaving(true); setAddErr('')
    const res = await fetch('/api/staff-times/entry', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ staff_name: addStaff, work_date: addDate, actual_in: addIn, actual_out: addOut || null }),
    })
    setAddSaving(false)
    if (res.ok) { setShowAddForm(false); setAddIn(''); setAddOut(''); setAddDate(''); load() }
    else { const d = await res.json(); setAddErr(d.error ?? 'Failed to save') }
  }

  function openEdit(date: string, map: Record<string, { in: string | null; out: string | null }>) {
    setEditDate(date)
    setEditIn(to12hToHHMM(map[username]?.in))
    setEditOut(to12hToHHMM(map[username]?.out))
  }

  async function saveEdit() {
    if (!editDate || !editIn) return
    setSavingEdit(true)
    await fetch('/api/staff-times/entry', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        staff_name: username, work_date: editDate,
        actual_in: hhmmTo12h(editIn),
        actual_out: editOut ? hhmmTo12h(editOut) : null,
      }),
    })
    setSavingEdit(false)
    setEditDate(null)
    load()
  }

  // Extracted so the same grid (with all its edit/delete interactions) can
  // render twice -- once for the active roster, once for whichever staff
  // are deactivated (see the "Inactive Staff Times" section below).
  function historyTable(staffList: string[], withFuture = false) {
    const historyGrouped = withFuture && viewMode === 'future' ? [] : groupByDate(allRecords)
    const futureDates = withFuture && viewMode !== 'past' ? Array.from(new Set(upcomingRota.map(e => e.rota_date))).sort() : []
    const absent = (n: string, d: string) => absences.some(a => a.staff_name.toLowerCase() === n.toLowerCase() && a.start_date <= d && a.end_date >= d)
    return (
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <table className="w-full text-[12px] table-fixed">
          <colgroup>
            <col style={{width:'22%'}} />
            {staffList.map(s => <col key={s} />)}
          </colgroup>
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="text-left px-1.5 py-0 text-[11px] leading-4 text-gray-500 font-semibold">Date</th>
              {staffList.map(s => (
                <th key={s} className="text-center px-0.5 py-0 text-[11px] leading-4 text-gray-500 font-semibold capitalize">{s}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {futureDates.length > 0 && (
              <tr className="bg-blue-50"><td colSpan={staffList.length + 1} className="px-1.5 py-0.5 text-[12px] font-bold uppercase tracking-wide text-blue-700">Coming up · planned on the rota</td></tr>
            )}
            {futureDates.map(d => (
              <tr key={'f' + d} className="bg-blue-50/40">
                <td className="px-1.5 py-0 text-blue-800 leading-tight">{fmtShortDate(d)}</td>
                {staffList.map(s => {
                  const e = upcomingRota.find(x => x.rota_date === d && x.staff_name.toLowerCase() === s.toLowerCase())
                  return (
                    <td key={s} className="px-0.5 py-0.5 text-center">
                      {absent(s, d) ? <span className="text-[12px] font-bold text-red-600">ABSENT</span> : !e ? <span className="text-gray-300">—</span> : e.is_off ? <span className="text-gray-400">OFF</span> : (
                        <div className="flex flex-col items-center leading-tight italic">
                          <span className="text-blue-700">{e.sched_in ?? '—'}</span>
                          <span className="text-blue-500">{e.sched_out ?? '—'}</span>
                          {e.role === 'opener' || e.role === 'closer' ? <span className="text-[12px] font-bold not-italic text-indigo-700">{e.role}</span> : null}
                        </div>
                      )}
                    </td>
                  )
                })}
              </tr>
            ))}
            {futureDates.length > 0 && historyGrouped.length > 0 && (
              <tr className="bg-gray-100"><td colSpan={staffList.length + 1} className="px-1.5 py-0.5 text-[12px] font-bold uppercase tracking-wide text-gray-600">Recorded times</td></tr>
            )}
            {historyGrouped.length === 0 && !(withFuture && viewMode === 'future') && (
              <tr><td colSpan={staffList.length + 1} className="py-8 text-center text-gray-400">
                {historyError ? (<><span className="block text-red-600">{historyError}</span><button type="button" onClick={() => load()} className="mt-2 rounded-lg bg-blue-600 px-3 py-1.5 text-[12px] font-bold text-white">Try again</button></>) : 'No records yet.'}
              </td></tr>
            )}
            {historyGrouped.map(([date, map], i) => {
              const monthKey = date.slice(0, 7)
              const prevMonthKey = historyGrouped[i - 1]?.[0]?.slice(0, 7)
              const isMonthStart = prevMonthKey !== monthKey
              return (
                <Fragment key={date}>
                  {isMonthStart && (
                    <tr className="bg-gray-100 border-y border-gray-300">
                      <td className="px-1.5 py-0 text-[11px] font-bold text-gray-600 leading-4 whitespace-nowrap">{monthKeyShort(monthKey)} total</td>
                      {staffList.map(s => {
                        const mins = allRecords
                          .filter(r => r.staff_name === s && r.work_date.startsWith(monthKey) && r.actual_in && r.actual_out)
                          .reduce((sum, r) => {
                            const tin = parseTimeMins(r.actual_in), tout = parseTimeMins(r.actual_out)
                            if (tin == null || tout == null) return sum
                            return sum + (tout >= tin ? tout - tin : (tout + 1440) - tin)
                          }, 0)
                        return (
                          <td key={s} className="text-center px-0.5 py-0 text-[11px] font-bold leading-4 text-gray-700">
                            {mins ? minsToHrs(mins) : '—'}
                          </td>
                        )
                      })}
                    </tr>
                  )}
                  <tr className="hover:bg-gray-50">
                    <td className="px-1.5 py-0 text-gray-600 leading-tight">{fmtShortDate(date)}</td>
                    {staffList.map(s => {
                      const record = allRecords.find(r => r.staff_name === s && r.work_date === date)
                      const cellData = map[s]
                      const isMine = s === username
                      // adminEditRow?.id === record?.id would be true whenever
                      // BOTH are undefined (no row open, no record that day),
                      // wrongly putting every empty cell into edit mode -- the
                      // `!= null` guard requires a real edit target first.
                      const isEditing = isAdmin && adminEditRow != null && adminEditRow.id === record?.id
                      const cellContent = (
                        <div className="flex flex-col items-center leading-tight">
                          <span className="text-green-700">{cellData?.in ?? <span className="text-gray-300">—</span>}{cellData?.in && <SourceDot source={cellData.inSource} />}</span>
                          <span className="text-orange-600">{cellData?.out ?? <span className="text-gray-300">—</span>}{cellData?.out && <SourceDot source={cellData.outSource} />}</span>
                          {dayDurationLabel(cellData?.in, cellData?.out) && (
                            <span className="text-[12px] text-gray-400">{dayDurationLabel(cellData?.in, cellData?.out)}</span>
                          )}
                          {extraLine(s, date, !!cellData?.in)}
                        </div>
                      )
                      return (
                        <td key={s} className="px-0.5 py-0 text-center">
                          {isEditing ? (
                            <div className="flex flex-col gap-0.5">
                              <input value={adminEditIn} onChange={e => setAdminEditIn(e.target.value)}
                                placeholder="in"
                                className="w-full text-[12px] border border-blue-300 rounded px-1 py-0.5 text-center outline-none" />
                              <input value={adminEditOut} onChange={e => setAdminEditOut(e.target.value)}
                                placeholder="out"
                                className="w-full text-[12px] border border-blue-300 rounded px-1 py-0.5 text-center outline-none" />
                              <div className="flex gap-0.5">
                                <button onClick={adminSaveEdit} disabled={adminEditSaving}
                                  className="flex-1 text-[12px] font-bold bg-green-600 text-white rounded py-0.5 disabled:opacity-40">
                                  {adminEditSaving ? '…' : '✓'}
                                </button>
                                <button onClick={() => record && adminDelete(record)} title="Delete"
                                  className="text-[12px] font-bold bg-red-50 text-red-500 rounded py-0.5 px-1">✕</button>
                                <button onClick={() => setAdminEditRow(null)}
                                  className="flex-1 text-[12px] font-bold bg-gray-100 text-gray-600 rounded py-0.5">—</button>
                              </div>
                            </div>
                          ) : isAdmin && record ? (
                            <button
                              onClick={() => { setAdminEditRow(record); setAdminEditIn(record.actual_in ?? ''); setAdminEditOut(record.actual_out ?? '') }}
                              className="w-full rounded-lg hover:bg-blue-50 py-0.5 transition">
                              {cellContent}
                            </button>
                          ) : !readOnly && !isAdmin && isMine ? (
                            <button onClick={() => openEdit(date, map)}
                              className="w-full rounded-lg hover:bg-blue-50 py-0.5 transition">
                              {cellContent}
                            </button>
                          ) : (
                            cellContent
                          )}
                        </td>
                      )
                    })}
                  </tr>
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    )
  }

  const timeTools = (slot: boolean) => (<>
            {extraToolbar}
            <button onClick={() => { setAbsOpen(v => !v); setOptsOpen(false) }} className={`${slot ? 'h-5 rounded-md px-1.5 text-[10px]' : 'h-8 rounded-lg px-2 text-xs'} flex items-center whitespace-nowrap border font-bold ${absOpen ? 'border-blue-400 bg-blue-50' : 'border-gray-200 bg-white'}`}>Report late, absent or availability</button>
            {ownerLevel && <button onClick={() => { setOptsOpen(v => !v); setAbsOpen(false) }} title="Who the team sees on this page" aria-label="Who the team sees"
              className={`${slot ? 'h-5 w-6 text-[12px] rounded-md' : 'h-8 w-8 text-base rounded-lg'} flex items-center justify-center border ${optsOpen ? 'border-blue-400 bg-blue-50' : 'border-gray-200 bg-white'}`}>👁</button>}
            <button onClick={() => setShowAnalytics(v => !v)} title="Analytics" aria-label="Analytics"
              className={`${slot ? 'h-5 w-6 text-[12px] rounded-md' : 'h-8 w-8 text-base rounded-lg'} flex items-center justify-center border ${showAnalytics ? 'border-blue-400 bg-blue-50' : 'border-gray-200 bg-white'}`}>📊</button>
  </>)
  if (loading) return <div className="py-10 text-center text-gray-400">Loading…</div>

  return (
    <div className={slotEl ? 'space-y-0.5' : 'space-y-2.5'}>
      <div className="flex justify-end items-center">
        {isAdmin && (
          <div className="flex items-center gap-2">
            <Link href="/staff-times/review" title="Review marked to fix times"
              className="text-sm leading-none px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 transition">
              🚩
            </Link>
            <button onClick={() => setShowAddForm(v => !v)}
              className="text-xs font-bold px-2.5 py-1 rounded-lg bg-blue-600 text-white hover:bg-blue-500 transition">
              {showAddForm ? 'Cancel' : '+ Add Entry'}
            </button>
          </div>
        )}
      </div>

      {/* Analytics: a small icon (no text) so the times get the room. The Times Log is gone: nothing was kept in it. */}
      <div className="space-y-2">
        <div>
          {/* The tabs never shrink or wrap their words; when the icons do not fit beside them (a phone), the icons drop to the next line instead of covering the tabs. */}
          <div className="flex flex-wrap items-center gap-1">
            {!readOnly && <div className="flex shrink-0 gap-1">{([['all', 'All'], ['future', 'Coming up'], ['past', 'Recorded']] as const).map(([k, label]) => (
              <button key={k} type="button" onClick={() => setViewMode(k)} className={`whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-bold ${viewMode === k ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'}`}>{label}</button>))}</div>}
            {slotEl ? createPortal(<span className="flex shrink-0 items-center gap-0.5">{timeTools(true)}</span>, slotEl) : <div className="ml-auto flex shrink-0 items-center gap-1">{timeTools(false)}</div>}
          </div>
          {absOpen && (
            <div className="mt-2 space-y-2 rounded-xl border border-gray-300 bg-white p-3">
              <p className="text-xs font-bold text-gray-900">Tell the shop: late, absent, or a change in your availability</p>
              <div className="grid grid-cols-2 gap-1">
                {(['late', 'absent'] as const).map(k => <button key={k} type="button" onClick={() => setAbsForm(f => ({ ...f, type: k }))} className={`rounded-lg py-1.5 text-xs font-bold ${absForm.type === k ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'}`}>{k === 'late' ? 'I will be late' : 'I will be absent'}</button>)}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {([['more', 'I can work more'], ['less', 'I can work less'], ['change', 'My times changed']] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setAbsForm(f => ({ ...f, type: k }))} className={`rounded-lg py-1.5 text-[11px] font-bold ${absForm.type === k ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}>{l}</button>)}
              </div>
              {(absForm.type === 'late' || absForm.type === 'absent')
                ? <p className="text-[12px] text-gray-600">Tell the shop here before you arrive late or before your shift starts. Late without telling = 1 penalty point. Absent without notice = 2 points.</p>
                : <p className="text-[12px] text-gray-600">Tell Joe and the owner when your free time changes, so the rota can use it. Pick the first day, the last day if it ends (empty: from then on), and the hours if they are set (for example 14:00 to 18:00).</p>}
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[12px] font-semibold text-gray-700">From<input type="date" min={ownerLevel ? undefined : new Date().toISOString().slice(0, 10)} value={absForm.from} onChange={e => setAbsForm(f => ({ ...f, from: e.target.value }))} className="mt-0.5 w-full rounded-lg border border-gray-300 p-1.5 text-sm" /></label>
                {absForm.type === 'more' || absForm.type === 'less' || absForm.type === 'change' ? <><label className="text-[12px] font-semibold text-gray-700">Until (optional)<input type="date" min={absForm.from || undefined} value={absForm.to} onChange={e => setAbsForm(f => ({ ...f, to: e.target.value }))} className="mt-0.5 w-full rounded-lg border border-gray-300 p-1.5 text-sm" /></label>
                <label className="text-[12px] font-semibold text-gray-700">From time (optional)<input type="time" value={absForm.fromTime} onChange={e => setAbsForm(f => ({ ...f, fromTime: e.target.value }))} className="mt-0.5 w-full rounded-lg border border-gray-300 p-1.5 text-sm" /></label>
                <label className="text-[12px] font-semibold text-gray-700">To time (optional)<input type="time" value={absForm.toTime} onChange={e => setAbsForm(f => ({ ...f, toTime: e.target.value }))} className="mt-0.5 w-full rounded-lg border border-gray-300 p-1.5 text-sm" /></label></> : absForm.type === 'late' ? <label className="text-[12px] font-semibold text-gray-700">I expect to arrive at<input type="time" value={absForm.expected} onChange={e => setAbsForm(f => ({ ...f, expected: e.target.value }))} className="mt-0.5 w-full rounded-lg border border-gray-300 p-1.5 text-sm" /></label> : <label className="text-[12px] font-semibold text-gray-700">To (optional)<input type="date" min={absForm.from || undefined} value={absForm.to} onChange={e => setAbsForm(f => ({ ...f, to: e.target.value }))} className="mt-0.5 w-full rounded-lg border border-gray-300 p-1.5 text-sm" /></label>}
              </div>
              <input value={absForm.reason} onChange={e => setAbsForm(f => ({ ...f, reason: e.target.value }))} placeholder={absForm.type === 'late' || absForm.type === 'absent' ? 'Reason' : 'Note (optional): for example, my exams are over'} className="w-full rounded-lg border border-gray-300 p-2 text-sm" />
              <button onClick={() => void reportAbsence()} disabled={!absForm.from || (absForm.type === 'late' && !absForm.expected)} className="w-full rounded-xl bg-green-600 py-2 text-sm font-bold text-white disabled:opacity-40">Report it</button>
              {absMsg && <p className="text-xs font-semibold text-gray-800">{absMsg}</p>}
            </div>
          )}
          {optsOpen && ownerLevel && (
            <div className="mt-2 space-y-2 rounded-xl border border-gray-300 bg-white p-3">
              <p className="text-xs font-bold text-gray-900">What the team sees on this page</p>
              <p className="text-[12px] text-gray-600">Untick a person to hide their column from the team. Former staff are never shown to the team: only the owner and Joe see their times (under Inactive Team Times).</p>
              {STAFF.map(n => {
                const former = inactiveStaff.has(n)
                return (
                  <label key={n} className={`flex items-center gap-2 text-sm font-semibold capitalize ${former ? 'text-gray-400' : 'text-gray-900'}`}>
                    <input type="checkbox" disabled={former} checked={!former && !display.hidden.includes(n)} onChange={e => void saveDisplay({ ...display, hidden: e.target.checked ? display.hidden.filter(x => x !== n) : [...display.hidden, n] })} />
                    {n}{former ? ' (no longer works here: only you see this)' : ''}
                  </label>)
              })}
              <label className="flex items-center gap-2 text-sm font-semibold text-gray-900"><input type="checkbox" checked={display.hideEmpty} onChange={e => void saveDisplay({ ...display, hideEmpty: e.target.checked })} /> Hide people with no times in the last 60 days and none planned</label>
              <label className="flex items-center gap-2 rounded-lg bg-blue-50 p-2 text-sm font-semibold text-blue-900"><input type="checkbox" checked={ownerSeeAll} onChange={e => { setOwnerSeeAll(e.target.checked); try { localStorage.setItem('timesOwnerSeeAll', e.target.checked ? '1' : '0') } catch { /* private window */ } }} /> Show me everyone, hidden or not (only I see this)</label>
            </div>
          )}
          {showAnalytics && (
            <div className="mt-2 space-y-3">
              {displayStaff.map(name => {
                const rows = recent.filter(r => r.staff_name === name)
                const fullDays = rows.filter(r => r.actual_in && r.actual_out)
                const durations = fullDays.map(r => {
                  const i = parseTimeMins(r.actual_in), o = parseTimeMins(r.actual_out)
                  if (i == null || o == null) return null
                  return o >= i ? o - i : (o + 1440) - i
                }).filter((v): v is number => v !== null)
                const totalMins = durations.reduce((a, b) => a + b, 0)
                const avgMins = durations.length ? totalMins / durations.length : null
                const allInMins = rows.map(r => parseTimeMins(r.actual_in)).filter((v): v is number => v !== null)
                const avgIn = allInMins.length ? allInMins.reduce((a, b) => a + b, 0) / allInMins.length : null

                return (
                  <div key={name} className="bg-white border border-gray-200 rounded-xl p-3">
                    <p className="font-bold text-gray-900 capitalize text-sm mb-2">{name}</p>
                    <div className="grid grid-cols-4 gap-3 text-xs">
                      <div><p className="text-gray-400">Days Present</p><p className="font-semibold">{rows.filter(r => r.actual_in).length}</p></div>
                      <div><p className="text-gray-400">Total Hours</p><p className="font-semibold">{totalMins ? minsToHrs(totalMins) : '—'}</p></div>
                      <div><p className="text-gray-400">Avg/Day</p><p className="font-semibold">{avgMins ? minsToHrs(avgMins) : '—'}</p></div>
                      <div><p className="text-gray-400">Avg Arrival</p><p className="font-semibold">{avgIn != null ? minsTo12h(avgIn) : '—'}</p></div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {showAddForm && isAdmin && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-3">
          <p className="text-sm font-semibold text-blue-700">New Time Entry</p>
          {addErr && <p className="text-xs text-red-500">{addErr}</p>}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelCls}>Staff</label>
              {viewingStaff ? (
                <p className={inputCls + ' capitalize'}>{viewingStaff}</p>
              ) : (
                <select value={addStaff} onChange={e => setAddStaff(e.target.value)} className={inputCls}>
                  {ACTIVE.map(s => <option key={s} value={s} className="capitalize">{s.charAt(0).toUpperCase()+s.slice(1)}</option>)}
                </select>
              )}
            </div>
            <div>
              <label className={labelCls}>Date</label>
              <input type="date" value={addDate} onChange={e => setAddDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Time In (e.g. 8:30am)</label>
              <input placeholder="8:30am" value={addIn} onChange={e => setAddIn(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Time Out (optional)</label>
              <input placeholder="5:00pm" value={addOut} onChange={e => setAddOut(e.target.value)} className={inputCls} />
            </div>
          </div>
          <button onClick={adminAdd} disabled={addSaving}
            className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl py-2.5 transition">
            {addSaving ? 'Saving…' : 'Save Entry'}
          </button>
        </div>
      )}
      {/* Everything below is about the logged-in user's own clock-in state --
          meaningless (and potentially misleading, e.g. "clocking Ama in"
          from someone else's browsing session) on another person's page. */}
      {isOwnPage && (
        <ClockInOutPanel username={username} mine={mine} opener={opener}
          onMineChange={setMine} afterAction={load} onPickingTimeChange={setPanelPickingTime} />
      )}

      {/* Today's Opener/Closer -- used to be a full "Today -- All Staff" list
          of everyone's times, but that duplicated today's own row in the
          history grid below (same in/out, now with dots and a total too).
          The one thing it had that the grid doesn't is who's Opener/Closer
          today, so that's kept as a single compact line instead. */}
      {/* One thin line: today's Opener and Closer, then the key to the small line under each day in the grid. */}
      {(opener || closer || extras) && (
        <p className="overflow-x-auto whitespace-nowrap px-1 text-[10px] leading-4 text-gray-500 [scrollbar-width:none]">
          {opener && <>🌅 <span className="font-semibold capitalize">{opener}</span></>}
          {opener && closer && <span className="mx-1">·</span>}
          {closer && <>🌙 <span className="font-semibold capitalize">{closer}</span></>}
          {extras && <>{(opener || closer) && <span className="mx-1">|</span>}<span className="text-blue-700">rota</span> · 📣 absence told · ⏰ lateness told · <span className="font-bold text-red-600">✗</span> no-show · <span className="font-bold text-red-600">⚖</span> points</>}
        </p>
      )}

      {/* All records — grouped by date, one row per day, month total bar.
          One layout for everyone (each person's In/Out stacked inside a
          single cell, not split into side-by-side sub-columns) -- the old
          side-by-side layout let long times like "8:12am"/"4:18pm" overflow
          into the neighboring column on narrow screens once there was real
          data for all 5 people, which read as garbled overlapping text.
          Only the *interaction* differs by who's looking: admins can edit
          any cell (with delete), everyone else can only edit their own
          column, and the rest is read-only. */}
      {historyTable(shownActive, true)}

      {/* Inactive Team Times -- deactivated staff (resigned/suspended/etc,
          see Users page) drop out of the grid above, but their clock
          history isn't deleted -- it's kept here instead, same grid,
          same admin edit/delete rights, just its own collapsed section
          so the active roster's table isn't cluttered with someone who
          no longer works here. */}
      {ownerLevel && inactiveRosterStaff.length > 0 && (
        <div>
          <button onClick={() => setShowInactiveTimes(v => !v)}
            className="w-full flex items-center justify-between bg-white border border-gray-200 rounded-xl px-3 py-2">
            <span className="text-xs font-semibold text-gray-700">🚫 Inactive Team Times</span>
            <span className="text-gray-400 text-xs">{showInactiveTimes ? '▲ Hide' : '▼ Show'}</span>
          </button>
          {showInactiveTimes && <div className="mt-2">{historyTable(inactiveRosterStaff)}</div>}
        </div>
      )}

      {/* Edit my time modal */}
      {editDate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => setEditDate(null)}>
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3 shadow-xl" onClick={e => e.stopPropagation()}>
            <p className="font-bold text-gray-900">Edit my time — {fmtDate(editDate)}</p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className={labelCls}>Time In</label>
                <input type="time" value={editIn} onChange={e => setEditIn(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Time Out</label>
                <input type="time" value={editOut} onChange={e => setEditOut(e.target.value)} className={inputCls} />
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={saveEdit} disabled={!editIn || savingEdit}
                className="flex-1 bg-green-600 disabled:opacity-40 text-white text-sm font-semibold rounded-xl py-2.5">
                {savingEdit ? 'Saving…' : 'Save'}
              </button>
              <button onClick={() => setEditDate(null)} className="px-4 py-2.5 bg-gray-100 text-gray-600 text-sm font-semibold rounded-xl">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}

// ── PAYSLIPS TAB ──────────────────────────────────────────────────────────────

type StaffProfile = {
  id: number; staff_name: string; full_name: string | null; start_date: string | null
  date_of_birth: string | null; ghana_card: string | null; ssnit_number: string | null
  phone: string | null; address: string | null; bank_name: string | null
  bank_account: string | null; momo_number: string | null
  has_company_tshirt: boolean; tshirt_due_date: string | null
}

function fmtC(v: string | null | undefined) {
  if (!v) return '—'
  const n = parseFloat(v)
  return isNaN(n) ? '—' : `₵${n.toFixed(2)}`
}
function numF(v: string | null | undefined) {
  if (!v) return '—'
  const n = parseFloat(v)
  return isNaN(n) ? '—' : n.toLocaleString(undefined, { maximumFractionDigits: 2 })
}
function monthLabel(d: string) {
  const dt = new Date(d + 'T00:00:00')
  return dt.toLocaleString('default', { month: 'short', year: '2-digit' })
}
function monthLabelFull(d: string) {
  const dt = new Date(d + 'T00:00:00')
  return dt.toLocaleString('default', { month: 'long', year: 'numeric' })
}

const PAY_COLS = [
  { key: 'hours_worked',        label: 'Hours',     fmt: (v: any) => v ? `${parseFloat(v).toFixed(1)}h` : '—' },
  { key: 'pay_for_hours',       label: '₵ Hrs',     fmt: fmtC },
  { key: 'overtime_hours',      label: 'OT h',      fmt: (v: any) => v && parseFloat(v) > 0 ? parseFloat(v).toFixed(1)+'h' : '—' },
  { key: 'pay_for_overtime',    label: '₵ OT',      fmt: fmtC },
  { key: 'longevity_days',      label: 'L.Days',    fmt: numF },
  { key: 'pay_for_longevity',   label: '₵ Long',    fmt: fmtC },
  { key: 'duty_allowance',      label: 'Duty',      fmt: fmtC },
  { key: 'data_allowance',      label: 'Data',      fmt: fmtC },
  { key: 'childcare_allowance', label: 'Childcare', fmt: fmtC },
  { key: 'ssnit',               label: 'SSNIT',     fmt: fmtC },
  { key: 'total_salary',        label: 'TOTAL',      fmt: fmtC },
] as const

export const ALL_STAFF_NAMES = EVER_STAFF.map(staffLabel) // everyone with records (history); see lib/staffList.ts

type PayView = 'monthly' | 'staff' | 'build'

type PayFlag = { staff: string; month: string; issue: string; severity: 'warn' | 'error' }

function detectPayFlags(payslips: Payslip[]): PayFlag[] {
  const flags: PayFlag[] = []
  for (const p of payslips) {
    const m = monthLabel(p.pay_month)
    const isFlat = p.staff_name === 'Grony'

    // Missing hours for non-flat staff
    const hours = p.hours_worked != null ? parseFloat(p.hours_worked) : null
    if (!isFlat && (hours === null || hours === 0)) {
      flags.push({ staff: p.staff_name, month: m, issue: 'Hours not recorded — pay may be estimated', severity: 'warn' })
    }

    // Hours present but pay_for_hours is zero/null
    const payHrs = p.pay_for_hours != null ? parseFloat(p.pay_for_hours) : null
    if (!isFlat && hours && hours > 0 && (!payHrs || payHrs === 0)) {
      flags.push({ staff: p.staff_name, month: m, issue: 'Hours recorded but pay-for-hours is zero', severity: 'error' })
    }

    // Rate anomaly: pay_for_hours / hours should be between 4.50 and 6.00
    if (!isFlat && hours && hours > 0 && payHrs && payHrs > 0) {
      const rate = payHrs / hours
      if (rate < 4.50 || rate > 6.50) {
        flags.push({ staff: p.staff_name, month: m, issue: `Effective rate ₵${rate.toFixed(2)}/h — expected ₵5.00–₵5.50`, severity: 'warn' })
      }
    }

    // Component sum ≠ stored total (only if all components are present)
    const total = p.total_salary != null ? parseFloat(p.total_salary) : null
    const computed = [p.pay_for_hours, p.pay_for_overtime, p.pay_for_longevity, p.duty_allowance, p.data_allowance, p.childcare_allowance]
      .reduce((s, v) => s + (v != null ? parseFloat(v) : 0), 0)
    if (total !== null && computed > 0 && Math.abs(total - computed) > 0.10) {
      flags.push({
        staff: p.staff_name, month: m,
        issue: `Total ₵${total.toFixed(2)} ≠ component sum ₵${computed.toFixed(2)} (diff ₵${Math.abs(total - computed).toFixed(2)})`,
        severity: 'error',
      })
    }

    // Missing longevity for non-Grony staff
    if (!isFlat && (p.longevity_days == null || parseFloat(p.longevity_days) === 0)) {
      flags.push({ staff: p.staff_name, month: m, issue: 'Longevity days not set', severity: 'warn' })
    }
  }
  return flags
}

export function PayslipsTab({ role, username, viewingStaff }: { role: string; username: string; viewingStaff?: string }) {
  const canBuild = role === 'owner' || username === 'joe'
  const [payslips, setPayslips] = useState<Payslip[]>([])
  const [loading, setLoading] = useState(true)
  // A per-person page locks straight into the "By Staff" history for that
  // one name -- the By Month/Build/Flags views are payslip-admin tools,
  // not part of "this person's own records".
  const [view, setView] = useState<PayView>(viewingStaff ? 'staff' : 'monthly')
  const [selectedMonth, setSelectedMonth] = useState<string>('')
  const [selectedStaff, setSelectedStaff] = useState<string>(viewingStaff ?? 'Joe')
  const [expandedId, setExpandedId] = useState<number | null>(null)

  const [confirmations, setConfirmations] = useState<PaymentConfirmation[]>([])
  const [confirming, setConfirming] = useState(false)
  const [confirmError, setConfirmError] = useState('')

  useEffect(() => {
    fetch('/api/payslips').then(r => r.json()).catch(() => []).then(p => {
      const ps = Array.isArray(p) ? p : []
      setPayslips(ps)
      // default to most recent month
      const months = [...new Set(ps.map((x: Payslip) => x.pay_month))].sort()
      if (months.length) setSelectedMonth(months[months.length - 1])
      setLoading(false)
    })
    loadConfirmations()
  }, [])

  function refreshPayslips() {
    return fetch('/api/payslips').then(r => r.json())
      .then(p => { const ps = Array.isArray(p) ? p : []; setPayslips(ps); return ps })
      .catch(() => [])
  }

  function loadConfirmations() {
    return fetch('/api/payslips/confirm').then(r => r.ok ? r.json() : []).then(d => {
      const list = Array.isArray(d) ? d : []
      setConfirmations(list)
      return list
    }).catch(() => [])
  }

  const currentConfirmation = confirmations.find(c => c.pay_month === selectedMonth)

  async function confirmPayment() {
    if (!selectedMonth) return
    setConfirming(true); setConfirmError('')
    const res = await fetch('/api/payslips/confirm', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pay_month: selectedMonth }),
    })
    setConfirming(false)
    if (res.ok) {
      await loadConfirmations()
    } else {
      const d = await res.json().catch(() => ({}))
      setConfirmError(d.error || 'Could not confirm payment. Please try again.')
    }
  }

  const [excludeError, setExcludeError] = useState('')

  // Keeps the generated payslip on record (numbers untouched) but leaves it
  // out of Confirm Payment's total for the month -- for a staff member who
  // shouldn't actually be paid this time. Only possible before that month
  // has been confirmed (see /api/payslips/exclude).
  async function toggleExclude(payslip: Payslip) {
    setExcludeError('')
    const next = !payslip.excluded_from_payment
    setPayslips(prev => prev.map(p => p.id === payslip.id ? { ...p, excluded_from_payment: next } : p))
    const res = await fetch('/api/payslips/exclude', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: payslip.id, excluded: next }),
    })
    if (!res.ok) {
      setPayslips(prev => prev.map(p => p.id === payslip.id ? { ...p, excluded_from_payment: !next } : p))
      const d = await res.json().catch(() => ({}))
      setExcludeError(d.error || 'Could not update. Please try again.')
    }
  }

  const months = useMemo(() =>
    [...new Set(payslips.map(p => p.pay_month))].sort(), [payslips])

  const payFlags = useMemo(() => detectPayFlags(payslips), [payslips])

  // Monthly view: all staff for selected month
  const monthlyData = useMemo(() =>
    ALL_STAFF_NAMES.map(name => payslips.find(p => p.staff_name === name && p.pay_month === selectedMonth) ?? null),
    [payslips, selectedMonth])

  // Staff view: all months for selected staff
  const staffData = useMemo(() =>
    months.map(m => payslips.find(p => p.staff_name === selectedStaff && p.pay_month === m) ?? null),
    [payslips, months, selectedStaff])

  if (loading) return <div className="py-10 text-center text-gray-400">Loading…</div>

  const viewBtn = (v: PayView, label: string) => (
    <button key={v} onClick={() => setView(v)}
      className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition
        ${view === v ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
      {label}
    </button>
  )

  return (
    <div className="space-y-4">
      {payFlags.length > 0 && (
        <button onClick={() => setView('flags' as unknown as PayView)}
          className={`text-[12px] font-bold px-2.5 py-1.5 rounded-lg transition ${(view as string) === 'flags' ? 'bg-red-600 text-white' : 'bg-red-50 text-red-600 hover:bg-red-100'}`}>
          🚩 Payslip Issues ({payFlags.length})
        </button>
      )}
      {/* View selector */}
      {!viewingStaff && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {viewBtn('monthly',  '📅 By Month')}
          {viewBtn('staff',    '👤 By Staff')}
          {canBuild && viewBtn('build', '🧮 Build')}
        </div>
      )}

      {/* ── FLAGS VIEW ──────────────────────────────────────────────────────────── */}
      {(view as string) === 'flags' && (
        <div className="space-y-2">
          <p className="text-xs text-gray-500">These payslip records have data that doesn't add up. Fix the underlying staff times or payslip entries to resolve them.</p>
          {payFlags.map((f, i) => (
            <div key={i} className={`rounded-xl border px-3 py-2.5 flex gap-3 items-start
              ${f.severity === 'error' ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'}`}>
              <span className="mt-0.5 text-base">{f.severity === 'error' ? '🔴' : '🟡'}</span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-[12px] font-bold px-2 py-0.5 rounded-full ${STAFF_COLORS[f.staff] ?? 'bg-gray-100 text-gray-600'}`}>{f.staff}</span>
                  <span className="text-[12px] font-semibold text-gray-500">{f.month}</span>
                </div>
                <p className="text-xs text-gray-800 mt-1">{f.issue}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── MONTHLY VIEW ─────────────────────────────────────────────────────── */}
      {view === 'monthly' && (
        <div className="space-y-3">
          {/* Month selector */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {months.map(m => (
              <button key={m} onClick={() => setSelectedMonth(m)}
                className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition
                  ${selectedMonth === m ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                {monthLabel(m)}
              </button>
            ))}
          </div>

          {selectedMonth && (
            <>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wide">{monthLabelFull(selectedMonth)}</p>

              {canBuild && (
                currentConfirmation ? (
                  <div className="bg-green-50 border border-green-200 rounded-xl p-3">
                    <p className="text-xs text-green-800">
                      ✓ Confirmed by <span className="font-semibold capitalize">{currentConfirmation.confirmed_by}</span>{' '}
                      on {fmtOrdinalDate(String(currentConfirmation.confirmed_at).slice(0, 10))} — {fmtC(currentConfirmation.total_amount)} recorded in Expenses.
                    </p>
                  </div>
                ) : (
                  <div className="bg-white border border-gray-200 rounded-xl p-3 space-y-2">
                    {confirmError && <p className="text-xs text-red-500 font-medium">{confirmError}</p>}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-[12px] text-gray-500">Once every staff member has been paid for {monthLabelFull(selectedMonth)}, confirm payment to record the total as a Salaries expense. Anyone marked &quot;Not paying this month&quot; below is left out of the total.</p>
                      <button onClick={confirmPayment} disabled={confirming}
                        className="shrink-0 bg-green-600 hover:bg-green-500 disabled:opacity-40 text-white text-xs font-bold rounded-lg px-4 py-2 transition">
                        {confirming ? 'Confirming…' : '✓ Confirm Payment'}
                      </button>
                    </div>
                  </div>
                )
              )}

              {excludeError && <p className="text-xs text-red-500 font-medium">{excludeError}</p>}

              {/* Summary cards */}
              <div className="grid grid-cols-2 gap-2">
                {monthlyData.map((p, i) => {
                  const name = ALL_STAFF_NAMES[i]
                  const color = STAFF_COLORS[name] ?? 'bg-gray-100 text-gray-600'
                  const excluded = !!p?.excluded_from_payment
                  return (
                    <div key={name}
                      className={`text-left rounded-xl border p-3 transition ${expandedId === i ? 'border-blue-400 bg-blue-50' : 'border-gray-200 bg-white hover:border-gray-300'} ${excluded ? 'opacity-60' : ''}`}>
                      <button onClick={() => setExpandedId(expandedId === i ? null : i)} className="w-full text-left">
                        <div className="flex items-center justify-between">
                          <span className={`text-[12px] font-bold px-2 py-0.5 rounded-full ${color}`}>{name}</span>
                          <span className={`text-sm font-bold ${excluded ? 'text-gray-400 line-through' : 'text-green-700'}`}>{fmtC(p?.total_salary)}</span>
                        </div>
                        {p && (
                          <div className="mt-1.5 text-[12px] text-gray-500 space-y-0.5">
                            <div className="flex justify-between"><span>Hours</span><span className="font-medium text-gray-700">{p.hours_worked ? parseFloat(p.hours_worked).toFixed(1)+'h' : '—'}</span></div>
                            <div className="flex justify-between"><span>Pay</span><span className="font-medium text-gray-700">{fmtC(p.pay_for_hours)}</span></div>
                            {p.overtime_hours && parseFloat(p.overtime_hours) > 0 && (
                              <div className="flex justify-between"><span>OT</span><span className="font-medium text-orange-600">{fmtC(p.pay_for_overtime)}</span></div>
                            )}
                            <div className="flex justify-between"><span>Longevity</span><span className="font-medium text-gray-700">{p.longevity_days ? `${p.longevity_days}d / ${fmtC(p.pay_for_longevity)}` : '—'}</span></div>
                            <div className="flex justify-between"><span>Duty + Data</span><span className="font-medium text-gray-700">{fmtC(p.duty_allowance)} + {fmtC(p.data_allowance)}</span></div>
                            {p.childcare_allowance && parseFloat(p.childcare_allowance) > 0 && (
                              <div className="flex justify-between"><span>Childcare</span><span className="font-medium text-pink-600">{fmtC(p.childcare_allowance)}</span></div>
                            )}
                          </div>
                        )}
                      </button>
                      {excluded && <p className="mt-1.5 text-[12px] text-red-500 font-semibold">🚫 Not paying this month</p>}
                      {canBuild && p && !currentConfirmation && (
                        <button onClick={() => toggleExclude(p)}
                          className={`mt-2 w-full text-[12px] font-semibold px-2 py-1 rounded-lg transition ${excluded ? 'bg-gray-100 text-gray-600 hover:bg-gray-200' : 'bg-red-50 text-red-600 hover:bg-red-100'}`}>
                          {excluded ? '↩ Include in Payment' : '🚫 Exclude from Payment'}
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>

              {/* Grand total -- excludes anyone marked "not paying" this
                  month, matching what Confirm Payment will actually total. */}
              <div className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 flex justify-between items-center">
                <span className="text-sm font-bold text-gray-700">Total Salaries & Wages</span>
                <span className="text-lg font-bold text-green-700">
                  {fmtC(String(monthlyData.reduce((s, p) => s + (p && !p.excluded_from_payment ? parseFloat(p.total_salary ?? '0') : 0), 0).toFixed(2)))}
                </span>
              </div>

              {/* Full comparison table */}
              <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
                <p className="text-[12px] font-bold text-gray-500 uppercase tracking-wide px-3 pt-2.5 pb-1">Full Breakdown</p>
                <div className="overflow-x-auto">
                  <table className="w-full text-[12px]">
                    <thead className="bg-gray-50 border-b border-gray-200">
                      <tr>
                        <th className="text-left px-3 py-1.5 text-gray-500 font-bold">Staff</th>
                        {PAY_COLS.map(c => (
                          <th key={c.key} className={`text-center px-1 py-1.5 font-bold ${c.key === 'total_salary' ? 'text-green-600' : 'text-gray-400'}`}>{c.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {ALL_STAFF_NAMES.map((name, i) => {
                        const p = monthlyData[i]
                        const color = STAFF_COLORS[name] ?? 'bg-gray-100 text-gray-600'
                        const excluded = !!p?.excluded_from_payment
                        return (
                          <tr key={name} className={`hover:bg-gray-50 ${excluded ? 'opacity-60' : ''}`}>
                            <td className="px-3 py-1.5">
                              <span className={`text-[12px] font-bold px-1.5 py-0.5 rounded-full ${color}`}>{name}</span>
                              {excluded && <span className="ml-1 text-[12px] font-bold text-red-500">🚫 not paying</span>}
                            </td>
                            {PAY_COLS.map(c => (
                              <td key={c.key}
                                className={`text-center px-1 py-1.5 tabular-nums ${c.key === 'total_salary' ? 'font-bold text-green-700' : 'text-gray-600'} ${excluded && c.key === 'total_salary' ? 'line-through !text-gray-400' : ''}`}>
                                {p ? c.fmt((p as any)[c.key]) : '—'}
                              </td>
                            ))}
                          </tr>
                        )
                      })}
                      {/* Totals row -- total_salary excludes anyone marked
                          "not paying" this month, same as the Grand Total above. */}
                      <tr className="bg-gray-100 border-t-2 border-gray-300">
                        <td className="px-3 py-1.5 text-[12px] font-bold text-gray-700">TOTAL</td>
                        {PAY_COLS.map(c => {
                          const sum = monthlyData.reduce((s, p) => {
                            if (!p) return s
                            if (c.key === 'total_salary' && p.excluded_from_payment) return s
                            return s + (parseFloat((p as any)[c.key] ?? '0') || 0)
                          }, 0)
                          return (
                            <td key={c.key} className={`text-center px-1 py-1.5 tabular-nums font-bold ${c.key === 'total_salary' ? 'text-green-700' : 'text-gray-600'}`}>
                              {sum > 0 ? (c.key.includes('hours') || c.key === 'longevity_days' || c.key === 'overtime_hours' ? sum.toFixed(1) : `₵${sum.toFixed(2)}`) : '—'}
                            </td>
                          )
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── STAFF VIEW ────────────────────────────────────────────────────────── */}
      {view === 'staff' && (
        <div className="space-y-3">
          {/* Staff selector -- locked/hidden on a per-person page */}
          {!viewingStaff && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {ALL_STAFF_NAMES.map(name => {
                const color = STAFF_COLORS[name] ?? 'bg-gray-100 text-gray-600'
                return (
                  <button key={name} onClick={() => setSelectedStaff(name)}
                    className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold transition
                      ${selectedStaff === name ? color + ' ring-2 ring-blue-400' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                    {name}
                  </button>
                )
              })}
            </div>
          )}

          {/* Monthly history table */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="text-left px-3 py-1.5 text-gray-500 font-bold whitespace-nowrap">Month</th>
                    {PAY_COLS.map(c => (
                      <th key={c.key} className={`text-center px-1 py-1.5 font-bold whitespace-nowrap ${c.key === 'total_salary' ? 'text-green-600' : 'text-gray-400'}`}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {months.map((m, i) => {
                    const p = staffData[i]
                    return (
                      <tr key={m} className="hover:bg-gray-50">
                        <td className="px-3 py-1.5 font-semibold text-gray-700 whitespace-nowrap">{monthLabel(m)}</td>
                        {PAY_COLS.map(c => (
                          <td key={c.key} className={`text-center px-1 py-1.5 tabular-nums ${c.key === 'total_salary' ? 'font-bold text-green-700' : 'text-gray-600'}`}>
                            {p ? c.fmt((p as any)[c.key]) : '—'}
                          </td>
                        ))}
                      </tr>
                    )
                  })}
                  {/* Totals row */}
                  <tr className="bg-gray-100 border-t-2 border-gray-300">
                    <td className="px-3 py-1.5 text-[12px] font-bold text-gray-700">TOTAL</td>
                    {PAY_COLS.map(c => {
                      const sum = staffData.reduce((s, p) => s + (p ? parseFloat((p as any)[c.key] ?? '0') || 0 : 0), 0)
                      return (
                        <td key={c.key} className={`text-center px-1 py-1.5 tabular-nums font-bold ${c.key === 'total_salary' ? 'text-green-700' : 'text-gray-600'}`}>
                          {sum > 0 ? (c.key.includes('hours') || c.key === 'longevity_days' || c.key === 'overtime_hours' ? sum.toFixed(1) : `₵${sum.toFixed(2)}`) : '—'}
                        </td>
                      )
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── BUILD VIEW ───────────────────────────────────────────────────────── */}
      {view === 'build' && canBuild && (
        <PayslipBuilder payslips={payslips} onSaved={refreshPayslips} />
      )}

    </div>
  )
}

// ── TEAM PROFILES ─────────────────────────────────────────────────────────────
// Used to be one of Team Payslips' own views ("🪪 Profiles") -- pulled out
// into its own screen since staff bio/bank details have nothing to do with
// pay records specifically, just with staff generally.

export function TeamProfilesTab() {
  const [profiles, setProfiles] = useState<StaffProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [editProfile, setEditProfile] = useState<StaffProfile | null>(null)
  const [editForm, setEditForm] = useState<Partial<StaffProfile>>({})
  const [savingProfile, setSavingProfile] = useState(false)

  useEffect(() => {
    fetch('/api/staff/profiles').then(r => r.json()).catch(() => []).then(d => {
      setProfiles(Array.isArray(d) ? d : [])
      setLoading(false)
    })
  }, [])

  async function saveProfile() {
    if (!editProfile) return
    setSavingProfile(true)
    const res = await fetch('/api/staff/profiles', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ staff_name: editProfile.staff_name, ...editForm }),
    })
    if (res.ok) {
      const updated = await res.json()
      setProfiles(prev => prev.map(p => p.staff_name === updated.staff_name ? updated : p))
      setEditProfile(null)
    }
    setSavingProfile(false)
  }

  if (loading) return <div className="py-10 text-center text-gray-400">Loading…</div>

  return (
    <div className="space-y-3">
      {editProfile && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-blue-800">{editProfile.staff_name} — Edit Profile</p>
            <button onClick={() => setEditProfile(null)} className="text-gray-400 text-lg">×</button>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[
              ['full_name',     'Full Name'],
              ['start_date',    'Start Date (YYYY-MM-DD)'],
              ['date_of_birth', 'Date of Birth (YYYY-MM-DD)'],
              ['ghana_card',    'Ghana Card No.'],
              ['ssnit_number',  'SSNIT Number'],
              ['phone',         'Phone'],
              ['momo_number',   'MoMo Number'],
              ['bank_name',     'Bank Name'],
              ['bank_account',  'Bank Account No.'],
              ['address',       'Address'],
            ].map(([field, label]) => (
              <div key={field} className={field === 'address' ? 'col-span-2' : ''}>
                <label className="text-[12px] text-gray-500 mb-0.5 block">{label}</label>
                <input
                  value={(editForm as any)[field] ?? ''}
                  onChange={e => setEditForm(f => ({ ...f, [field]: e.target.value }))}
                  placeholder={label}
                  className="w-full bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:ring-1 focus:ring-blue-400"
                />
              </div>
            ))}
            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="edit-has-tshirt"
                checked={!!editForm.has_company_tshirt}
                onChange={e => setEditForm(f => ({ ...f, has_company_tshirt: e.target.checked }))}
                className="w-3.5 h-3.5"
              />
              <label htmlFor="edit-has-tshirt" className="text-[12px] text-gray-600">Has company t-shirt</label>
            </div>
            <div>
              <label className="text-[12px] text-gray-500 mb-0.5 block">T-shirt Due Date (if not yet given)</label>
              <input
                type="date"
                value={editForm.tshirt_due_date ?? ''}
                onChange={e => setEditForm(f => ({ ...f, tshirt_due_date: e.target.value }))}
                className="w-full bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:ring-1 focus:ring-blue-400"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={saveProfile} disabled={savingProfile}
              className="flex-1 bg-blue-600 text-white text-xs font-bold rounded-lg py-2 disabled:opacity-40">
              {savingProfile ? 'Saving…' : 'Save Profile'}
            </button>
            <button onClick={() => setEditProfile(null)} className="px-4 py-2 bg-gray-100 text-gray-600 text-xs font-semibold rounded-lg">Cancel</button>
          </div>
        </div>
      )}

      {profiles.map(prof => (
        <div key={prof.staff_name} className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${STAFF_COLORS[prof.staff_name] ?? 'bg-gray-100 text-gray-600'}`}>
                {prof.staff_name}
              </span>
              {prof.full_name && <span className="text-sm font-semibold text-gray-800">{prof.full_name}</span>}
            </div>
            <button onClick={() => { setEditProfile(prof); setEditForm({ ...prof }) }}
              className="text-xs font-semibold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-lg hover:bg-blue-100">Edit</button>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs border-t border-gray-100 pt-2">
            <div><span className="text-gray-400">Started: </span><span className="font-medium text-gray-800">{prof.start_date ?? <span className="text-red-400">Not set</span>}</span></div>
            <div><span className="text-gray-400">DOB: </span><span className="font-medium text-gray-800">{prof.date_of_birth ?? '—'}</span></div>
            <div><span className="text-gray-400">Ghana Card: </span><span className="font-medium text-gray-800">{prof.ghana_card ?? <span className="text-orange-400">Missing</span>}</span></div>
            <div><span className="text-gray-400">SSNIT: </span><span className="font-medium text-gray-800">{prof.ssnit_number ?? <span className="text-orange-400">Missing</span>}</span></div>
            <div><span className="text-gray-400">Phone: </span><span className="font-medium text-gray-800">{prof.phone ?? '—'}</span></div>
            <div><span className="text-gray-400">MoMo: </span><span className="font-medium text-gray-800">{prof.momo_number ?? '—'}</span></div>
            <div className="col-span-2"><span className="text-gray-400">Bank: </span><span className="font-medium text-gray-800">{prof.bank_name ? `${prof.bank_name} · ${prof.bank_account ?? ''}` : '—'}</span></div>
            <div className="col-span-2"><span className="text-gray-400">Address: </span><span className="font-medium text-gray-800">{prof.address ?? '—'}</span></div>
            <div className="col-span-2">
              <span className="text-gray-400">Company T-Shirt: </span>
              {prof.has_company_tshirt
                ? <span className="font-medium text-green-600">Has one</span>
                : prof.tshirt_due_date
                  ? <span className="font-medium text-orange-500">Not yet — due {prof.tshirt_due_date}</span>
                  : <span className="font-medium text-orange-400">Not yet — no due date set</span>}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

// ── PAYSLIP BUILDER ───────────────────────────────────────────────────────────

type BuildRow = {
  hours_worked: string; hourly_rate: string
  overtime_hours: string; overtime_rate: string
  longevity_days: string; longevity_rate: string
  duty_allowance: string; data_allowance: string; childcare_allowance: string
  ssnit: string; flat_total: string
}

function n(v: string): number { const x = parseFloat(v); return isNaN(x) ? 0 : x }

function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m, 0).getDate()
}
function lastDayOfMonth(ym: string): string {
  return `${ym}-${String(daysInMonth(ym)).padStart(2, '0')}`
}
function monthNameOf(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleString('default', { month: 'long' })
}
function ordinalSuffix(d: number): string {
  if (d === 1 || d === 21 || d === 31) return 'st'
  if (d === 2 || d === 22) return 'nd'
  if (d === 3 || d === 23) return 'rd'
  return 'th'
}
function paymentPeriodLabel(ym: string): string {
  const [y] = ym.split('-')
  const days = daysInMonth(ym)
  const name = monthNameOf(ym)
  return `1st ${name}, ${y} to ${days}${ordinalSuffix(days)} ${name}, ${y}`
}
function nextMonthAfter(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

function lastPayslipFor(payslips: Payslip[], staffName: string, buildMonth: string): Payslip | null {
  const beforeDate = lastDayOfMonth(buildMonth)
  const candidates = payslips.filter(p => p.staff_name === staffName && p.pay_month < beforeDate)
  if (!candidates.length) return null
  return candidates.reduce((a, b) => (a.pay_month > b.pay_month ? a : b))
}

function prefillRow(payslips: Payslip[], staffName: string, buildMonth: string, hours: number): BuildRow {
  const last = lastPayslipFor(payslips, staffName, buildMonth)
  if (!last) {
    return {
      hours_worked: String(hours), hourly_rate: '5.50', overtime_hours: '0', overtime_rate: '5.50',
      longevity_days: '0', longevity_rate: '0.05', duty_allowance: '0', data_allowance: '0',
      childcare_allowance: '0', ssnit: '0', flat_total: staffName === 'Grony' ? '4000' : '',
    }
  }
  const lastHours = last.hours_worked != null ? parseFloat(last.hours_worked) : 0
  const lastPayHrs = last.pay_for_hours != null ? parseFloat(last.pay_for_hours) : 0
  const hourlyRate = lastHours > 0 ? lastPayHrs / lastHours : 5.50
  const lastOtHrs = last.overtime_hours != null ? parseFloat(last.overtime_hours) : 0
  const lastPayOt = last.pay_for_overtime != null ? parseFloat(last.pay_for_overtime) : 0
  const otRate = lastOtHrs > 0 ? lastPayOt / lastOtHrs : hourlyRate
  const lastLongDays = last.longevity_days != null ? parseFloat(last.longevity_days) : 0
  const lastPayLong = last.pay_for_longevity != null ? parseFloat(last.pay_for_longevity) : 0
  const longRate = lastLongDays > 0 ? lastPayLong / lastLongDays : 0.05
  const newLongDays = lastLongDays > 0 ? lastLongDays + daysInMonth(buildMonth) : 0
  const isFlatLast = last.total_salary != null && lastHours === 0 && lastLongDays === 0 &&
    (last.duty_allowance == null || parseFloat(last.duty_allowance) === 0)

  return {
    hours_worked: String(hours),
    hourly_rate: hourlyRate.toFixed(2),
    overtime_hours: '0',
    overtime_rate: otRate.toFixed(2),
    longevity_days: String(Math.round(newLongDays)),
    longevity_rate: longRate.toFixed(2),
    duty_allowance: last.duty_allowance ?? '0',
    data_allowance: last.data_allowance ?? '0',
    childcare_allowance: last.childcare_allowance ?? '0',
    ssnit: last.ssnit ?? '0',
    flat_total: isFlatLast ? String(last.total_salary) : '',
  }
}

function NumField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="block text-[12px] text-gray-400 mb-0.5">{label}</span>
      <input type="number" step="0.01" value={value} onChange={e => onChange(e.target.value)}
        className="w-full bg-gray-100 border border-gray-200 rounded-lg px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-blue-400" />
    </label>
  )
}

function PayslipBuilder({ payslips, onSaved }: { payslips: Payslip[]; onSaved: () => Promise<Payslip[]> }) {
  const existingMonths = useMemo(() => [...new Set(payslips.map(p => p.pay_month))].sort(), [payslips])
  const defaultBuildMonth = useMemo(() => {
    const latest = existingMonths[existingMonths.length - 1]
    return latest ? nextMonthAfter(latest.slice(0, 7)) : new Date().toISOString().slice(0, 7)
  }, [existingMonths])

  const [buildMonth, setBuildMonth] = useState(defaultBuildMonth)
  const [hoursByStaff, setHoursByStaff] = useState<Record<string, number>>({})
  const [rows, setRows] = useState<Record<string, BuildRow>>({})
  const [loadingHours, setLoadingHours] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const prefilledMonth = useRef<string | null>(null)

  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set(ALL_STAFF_NAMES.filter(n => isActiveStaff(n))))
  const [bulkValues, setBulkValues] = useState<Partial<BuildRow>>({})

  // Staff left out of THIS build run entirely -- no payslip row gets
  // created/saved for them at all when Save Payslips runs, unlike the
  // per-staff exclude toggle on an already-saved month (which keeps the
  // payslip but leaves it out of the payment total). Resets on month change
  // since it's specific to whichever batch is currently being built.
  const [buildExcluded, setBuildExcluded] = useState<Set<string>>(new Set())
  function toggleBuildExclude(name: string) {
    setBuildExcluded(prev => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name); else next.add(name)
      return next
    })
    setSaved(false)
  }

  // Staff whose payslip DOES get built and saved as normal -- just marked
  // excluded_from_payment from the start, same flag the monthly Payroll
  // view's own toggle uses on an already-saved month. Unlike buildExcluded
  // above, the payslip stays on record, so paying them later just means
  // switching this back off (here while still building, or from the
  // monthly view afterward) -- nothing to recreate.
  const [buildHidden, setBuildHidden] = useState<Set<string>>(new Set())
  function toggleBuildHidden(name: string) {
    setBuildHidden(prev => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name); else next.add(name)
      return next
    })
    setSaved(false)
  }

  function toggleBulkStaff(name: string) {
    setBulkSelected(prev => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name); else next.add(name)
      return next
    })
  }

  function applyBulk() {
    setRows(prev => {
      const next = { ...prev }
      for (const name of bulkSelected) {
        if (!next[name]) continue
        const updated = { ...next[name] }
        for (const key of Object.keys(bulkValues) as (keyof BuildRow)[]) {
          const v = bulkValues[key]
          if (v !== undefined && v !== '') updated[key] = v
        }
        next[name] = updated
      }
      return next
    })
    setSaved(false)
  }

  function loadHoursAndPrefill(month: string, force = false) {
    if (prefilledMonth.current === month && !force) return
    setLoadingHours(true)
    setBuildExcluded(new Set())
    setBuildHidden(new Set())
    // The rate and allowances come from each person's accepted contract (Team > Contract, 15 Dec 2026) when there is one; otherwise from their last payslip.
    const contracts = fetch('/api/contracts', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => ((j?.data ?? j)?.latest ?? []) as { staff: string; staff_accepted_at: string | null; terms: Record<string, string> }[]).catch(() => [])
    Promise.all([fetch(`/api/staff-times/monthly?month=${month}`).then(r => r.json()), contracts])
      .then(([d, signed]) => {
        const hours = d.hours ?? {}
        setHoursByStaff(hours)
        const next: Record<string, BuildRow> = {}
        for (const name of ALL_STAFF_NAMES) {
          const row = prefillRow(payslips, name, month, hours[name] ?? 0)
          const c = signed.find(x => x.staff === name.toLowerCase() && x.staff_accepted_at)
          const num = (v: string | undefined) => (v && !isNaN(Number(v)) ? String(Number(v)) : null)
          if (c) {
            row.hourly_rate = num(c.terms.rate_per_hour) ?? row.hourly_rate
            row.overtime_rate = num(c.terms.overtime_rate) ?? row.overtime_rate
            row.duty_allowance = num(c.terms.duty_allowance) ?? row.duty_allowance
            row.data_allowance = num(c.terms.data_allowance) ?? row.data_allowance
            row.childcare_allowance = num(c.terms.childcare_allowance) ?? row.childcare_allowance
          }
          next[name] = row
        }
        setRows(next)
        prefilledMonth.current = month
      })
      .catch(() => setError('Could not load staff hours for that month.'))
      .finally(() => setLoadingHours(false))
  }

  useEffect(() => { loadHoursAndPrefill(buildMonth) }, [buildMonth]) // eslint-disable-line react-hooks/exhaustive-deps

  function updateRow(name: string, field: keyof BuildRow, value: string) {
    setRows(prev => ({ ...prev, [name]: { ...prev[name], [field]: value } }))
    setSaved(false)
  }

  function computeTotals(row: BuildRow) {
    const payForHours = n(row.hours_worked) * n(row.hourly_rate)
    const payForOt = n(row.overtime_hours) * n(row.overtime_rate)
    const payForLongevity = n(row.longevity_days) * n(row.longevity_rate)
    const computedTotal = payForHours + payForOt + payForLongevity + n(row.duty_allowance) + n(row.data_allowance) + n(row.childcare_allowance) - n(row.ssnit)
    const finalTotal = row.flat_total.trim() !== '' ? n(row.flat_total) : computedTotal
    return { payForHours, payForOt, payForLongevity, computedTotal, finalTotal }
  }

  async function saveAll() {
    setSaving(true); setError(''); setSaved(false)
    const pay_month = lastDayOfMonth(buildMonth)
    const payment_period = paymentPeriodLabel(buildMonth)
    const entries = ALL_STAFF_NAMES.filter(name => !buildExcluded.has(name)).map(name => {
      const row = rows[name]
      const { payForHours, payForOt, payForLongevity, finalTotal } = computeTotals(row)
      return {
        staff_name: name, payment_period,
        hours_worked: n(row.hours_worked), pay_for_hours: payForHours,
        overtime_hours: n(row.overtime_hours), pay_for_overtime: payForOt,
        longevity_days: n(row.longevity_days), pay_for_longevity: payForLongevity,
        duty_allowance: n(row.duty_allowance), data_allowance: n(row.data_allowance),
        childcare_allowance: n(row.childcare_allowance), ssnit: n(row.ssnit),
        total_salary: finalTotal,
        excluded_from_payment: buildHidden.has(name),
      }
    })
    const res = await fetch('/api/payslips', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pay_month, entries }),
    })
    setSaving(false)
    if (res.ok) {
      const updated = await onSaved()
      prefilledMonth.current = null
      const monthsAfter = [...new Set(updated.map(p => p.pay_month))].sort()
      const latest = monthsAfter[monthsAfter.length - 1]
      if (latest) setBuildMonth(nextMonthAfter(latest.slice(0, 7)))
      setSaved(true)
    } else {
      const d = await res.json().catch(() => ({}))
      setError(d.error || 'Could not save payslips. Please try again.')
    }
  }

  const grandTotal = useMemo(() => {
    return ALL_STAFF_NAMES.reduce((sum, name) => {
      if (buildExcluded.has(name) || buildHidden.has(name)) return sum
      const row = rows[name]
      return row ? sum + computeTotals(row).finalTotal : sum
    }, 0)
  }, [rows, buildExcluded, buildHidden])

  return (
    <div className="space-y-3">
      <div className="sticky top-0 z-20 bg-blue-600 text-white rounded-xl px-4 py-2.5 flex items-center justify-between shadow">
        <span className="text-xs font-semibold uppercase tracking-wide opacity-90">Total Payroll — {monthNameOf(buildMonth)}</span>
        <span className="text-lg font-bold">{fmtC(String(grandTotal))}</span>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-3 flex items-center justify-between gap-2 flex-wrap">
        <div>
          <label className="block text-[12px] text-gray-400 mb-0.5">Pay Month</label>
          <input type="month" value={buildMonth} onChange={e => setBuildMonth(e.target.value)}
            className="bg-gray-100 border border-gray-200 rounded-lg px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-blue-400" />
        </div>
        <button onClick={() => loadHoursAndPrefill(buildMonth, true)} disabled={loadingHours}
          className="text-xs font-semibold text-blue-600 bg-blue-50 px-3 py-1.5 rounded-lg hover:bg-blue-100 disabled:opacity-40">
          {loadingHours ? 'Loading…' : '🔄 Refresh Hours'}
        </button>
      </div>

      <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-2">
        <p className="text-xs font-bold text-blue-800">Bulk Apply</p>
        <p className="text-[12px] text-blue-600">Fill in only the fields you want to set for everyone checked below — leave the rest blank to keep each staff's own value.</p>
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setBulkSelected(new Set(ALL_STAFF_NAMES))}
            className="shrink-0 text-[12px] font-semibold px-2 py-1 rounded-lg bg-white border border-blue-200 text-blue-700">All</button>
          <button onClick={() => setBulkSelected(new Set())}
            className="shrink-0 text-[12px] font-semibold px-2 py-1 rounded-lg bg-white border border-blue-200 text-blue-700">None</button>
          {ALL_STAFF_NAMES.map(name => (
            <label key={name} className="flex items-center gap-1 text-xs bg-white border border-blue-200 rounded-lg px-2 py-1 cursor-pointer">
              <input type="checkbox" checked={bulkSelected.has(name)} onChange={() => toggleBulkStaff(name)} />
              {name}
            </label>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <NumField label="Hourly Rate" value={bulkValues.hourly_rate ?? ''} onChange={v => setBulkValues(b => ({ ...b, hourly_rate: v }))} />
          <NumField label="OT Rate" value={bulkValues.overtime_rate ?? ''} onChange={v => setBulkValues(b => ({ ...b, overtime_rate: v }))} />
          <NumField label="Longevity Rate" value={bulkValues.longevity_rate ?? ''} onChange={v => setBulkValues(b => ({ ...b, longevity_rate: v }))} />
          <NumField label="Duty Allowance" value={bulkValues.duty_allowance ?? ''} onChange={v => setBulkValues(b => ({ ...b, duty_allowance: v }))} />
          <NumField label="Data Allowance" value={bulkValues.data_allowance ?? ''} onChange={v => setBulkValues(b => ({ ...b, data_allowance: v }))} />
          <NumField label="Childcare Allowance" value={bulkValues.childcare_allowance ?? ''} onChange={v => setBulkValues(b => ({ ...b, childcare_allowance: v }))} />
          <NumField label="SSNIT" value={bulkValues.ssnit ?? ''} onChange={v => setBulkValues(b => ({ ...b, ssnit: v }))} />
          <NumField label="Flat Total Override" value={bulkValues.flat_total ?? ''} onChange={v => setBulkValues(b => ({ ...b, flat_total: v }))} />
        </div>
        <button onClick={applyBulk} disabled={bulkSelected.size === 0}
          className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-bold rounded-lg py-2 transition">
          Apply to {bulkSelected.size} staff
        </button>
      </div>

      {error && <p className="text-xs text-red-500 font-medium">{error}</p>}
      {saved && <p className="text-xs text-green-600 font-medium">Saved — payslips for {monthNameOf(buildMonth)} are live.</p>}

      {ALL_STAFF_NAMES.map(name => {
        const row = rows[name]
        if (!row) return null
        const excluded = buildExcluded.has(name)
        const hidden = buildHidden.has(name)
        const { payForHours, payForOt, payForLongevity, computedTotal, finalTotal } = computeTotals(row)
        return (
          <div key={name} className={`bg-white border rounded-xl p-3 space-y-2 ${excluded ? 'border-gray-200 opacity-60' : 'border-gray-200'}`}>
            <div className="flex items-center justify-between">
              <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${STAFF_COLORS[name] ?? 'bg-gray-100 text-gray-600'}`}>{name}</span>
              <div className="flex items-center gap-2 flex-wrap justify-end">
                <span className={`text-base font-bold ${excluded || hidden ? 'text-gray-400 line-through' : 'text-blue-700'}`}>{fmtC(String(finalTotal))}</span>
                {!excluded && (
                  <button onClick={() => toggleBuildHidden(name)}
                    className={`text-[12px] font-semibold px-2 py-1 rounded-lg transition ${hidden ? 'bg-gray-100 text-gray-600 hover:bg-gray-200' : 'bg-amber-50 text-amber-700 hover:bg-amber-100'}`}>
                    {hidden ? '↩ Show for Payment' : '🚫 Hide from Payment'}
                  </button>
                )}
                <button onClick={() => toggleBuildExclude(name)}
                  className={`text-[12px] font-semibold px-2 py-1 rounded-lg transition ${excluded ? 'bg-gray-100 text-gray-600 hover:bg-gray-200' : 'bg-red-50 text-red-600 hover:bg-red-100'}`}>
                  {excluded ? '↩ Add Back' : '✕ Remove'}
                </button>
              </div>
            </div>
            {excluded && <p className="text-[12px] text-red-500 font-semibold">Removed from this payroll — no payslip will be saved for {name}.</p>}
            {!excluded && hidden && (
              <p className="text-[12px] text-amber-600 font-semibold">Hidden from payment — {name}&apos;s payslip will still be saved, just left out of the payment total until you switch this back on.</p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <NumField label={`Hours Worked (${hoursByStaff[name] ?? 0}h logged)`} value={row.hours_worked} onChange={v => updateRow(name, 'hours_worked', v)} />
              <NumField label={`Hourly Rate → ₵${payForHours.toFixed(2)}`} value={row.hourly_rate} onChange={v => updateRow(name, 'hourly_rate', v)} />
              <NumField label="Overtime Hours" value={row.overtime_hours} onChange={v => updateRow(name, 'overtime_hours', v)} />
              <NumField label={`OT Rate → ₵${payForOt.toFixed(2)}`} value={row.overtime_rate} onChange={v => updateRow(name, 'overtime_rate', v)} />
              <NumField label="Longevity Days" value={row.longevity_days} onChange={v => updateRow(name, 'longevity_days', v)} />
              <NumField label={`Longevity Rate → ₵${payForLongevity.toFixed(2)}`} value={row.longevity_rate} onChange={v => updateRow(name, 'longevity_rate', v)} />
              <NumField label="Duty Allowance" value={row.duty_allowance} onChange={v => updateRow(name, 'duty_allowance', v)} />
              <NumField label="Data Allowance" value={row.data_allowance} onChange={v => updateRow(name, 'data_allowance', v)} />
              <NumField label="Childcare Allowance" value={row.childcare_allowance} onChange={v => updateRow(name, 'childcare_allowance', v)} />
              <NumField label="SSNIT (deducted)" value={row.ssnit} onChange={v => updateRow(name, 'ssnit', v)} />
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-gray-100">
              <span className="text-[12px] text-gray-400">Computed: {fmtC(String(computedTotal))}</span>
              <div className="w-40">
                <NumField label="Flat Total Override" value={row.flat_total} onChange={v => updateRow(name, 'flat_total', v)} />
              </div>
            </div>
          </div>
        )
      })}

      {(buildExcluded.size > 0 || buildHidden.size > 0) && (
        <p className="text-[12px] text-gray-400 text-center">
          {ALL_STAFF_NAMES.length - buildExcluded.size} of {ALL_STAFF_NAMES.length} staff will be saved
          {buildExcluded.size > 0 && <> — {[...buildExcluded].join(', ')} removed from this payroll</>}
          {buildHidden.size > 0 && <> — {[...buildHidden].join(', ')} hidden from payment</>}.
        </p>
      )}
      <button onClick={saveAll} disabled={saving || loadingHours}
        className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-bold rounded-xl py-3 transition">
        {saving ? 'Saving…' : `Save Payslips for ${monthNameOf(buildMonth)}`}
      </button>
    </div>
  )
}

// ── VIOLATIONS TAB ────────────────────────────────────────────────────────────

export function ViolationsTab({ role, username, viewingStaff }: { role: string; username: string; viewingStaff?: string }) {
  // STAFF (and every staff_name this writes) is lowercase -- normalize here
  // so a caller can pass either casing without silently forking a person's
  // records into two different-cased staff_name values.
  const viewName = viewingStaff?.toLowerCase()
  const [violations, setViolations] = useState<Violation[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ staff_name: viewName ?? ACTIVE[0], violation: '', details: '', severity: 'minor', points: '5' })
  const [saving, setSaving] = useState(false)
  const [staffFilter, setStaffFilter] = useState(viewName ?? 'All')
  // Auto-Penalty Settings used to live on the old standalone Assignments
  // screen -- moved here since it's about how penalty points get applied
  // automatically, which is exactly what this screen is now about.
  const [penaltySettings, setPenaltySettings] = useState<Record<string, string>>({})
  const [savingSettings, setSavingSettings] = useState(false)

  useEffect(() => {
    fetch('/api/staff/violations').then(r => r.ok ? r.json() : null).catch(() => null).then(v => {
      setViolations(Array.isArray(v) ? v : [])
      setLoading(false)
    })
    if (!viewingStaff) {
      fetch('/api/violations/assignments').then(r => r.json()).then(d => setPenaltySettings(d.settings ?? {})).catch(() => {})
    }
  }, [viewingStaff])

  async function saveSettings() {
    setSavingSettings(true)
    await fetch('/api/violations/assignments', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: penaltySettings }),
    }).catch(() => {})
    setSavingSettings(false)
  }

  async function submit() {
    if (!form.violation.trim()) return
    setSaving(true)
    const res = await fetch('/api/staff/violations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, points: Number(form.points) || 0 }),
    })
    setSaving(false)
    if (res.ok) {
      const row = await res.json()
      setViolations(prev => [row, ...prev])
      setForm({ staff_name: viewName ?? ACTIVE[0], violation: '', details: '', severity: 'minor', points: '5' })
      setShowForm(false)
    }
  }

  async function remove(id: number, staffName: string, violation: string) {
    if (!confirm(`Delete "${violation}" for ${staffName}?`)) return
    await fetch('/api/staff/violations', {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    })
    setViolations(prev => prev.filter(v => v.id !== id))
  }

  const canManage = ['owner', 'manager'].includes(role) || username === 'joe'
  const filtered = staffFilter === 'All' ? violations : violations.filter(v => v.staff_name.toLowerCase() === staffFilter.toLowerCase())

  const leaderboard = useMemo(() => {
    const totals: Record<string, number> = {}
    for (const v of violations) totals[v.staff_name] = (totals[v.staff_name] ?? 0) + (v.points || 0)
    return STAFF.map(s => ({ staff: s, points: totals[s] ?? 0 })).sort((a, b) => b.points - a.points)
  }, [violations])

  if (loading) return <div className="py-10 text-center text-gray-400">Loading…</div>

  // Disciplinary is the only thing left here now that Payslips/Times moved
  // to Staff Payments (Manage) and the Times tab's own flag page,
  // respectively -- this used to be one of three switchable sub-views.
  return (
        <div className="space-y-4">
          {!viewingStaff && (
          <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
            <p className="text-sm font-semibold text-gray-700">Auto-Penalty Settings</p>
            <p className="text-[12px] text-gray-400">
              Once an assigned violation has been outstanding this many days, the assigned staff member is
              automatically penalized the points below. Checked daily. If an assignment has its own deadline
              set (see its own page&apos;s Assigned control), that fixed date is used instead of this rolling threshold.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[12px] text-gray-500 mb-0.5 block">Threshold (days)</label>
                <input type="number" min="1" disabled={!canManage}
                  value={penaltySettings.threshold_days ?? '3'}
                  onChange={e => setPenaltySettings(s => ({ ...s, threshold_days: e.target.value }))}
                  className="w-full bg-gray-100 border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-400" />
              </div>
              <div>
                <label className="text-[12px] text-gray-500 mb-0.5 block">Points per violation</label>
                <input type="number" min="1" disabled={!canManage}
                  value={penaltySettings.points_per_violation ?? '5'}
                  onChange={e => setPenaltySettings(s => ({ ...s, points_per_violation: e.target.value }))}
                  className="w-full bg-gray-100 border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-blue-400" />
              </div>
            </div>
            {canManage && (
              <button onClick={saveSettings} disabled={savingSettings}
                className="bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl px-4 py-2 transition">
                {savingSettings ? 'Saving…' : 'Save Settings'}
              </button>
            )}
          </div>
          )}

          {!viewingStaff && (
          <div className="bg-white border border-gray-200 rounded-xl p-3">
            <p className="text-xs font-semibold text-gray-500 mb-2">Penalty Points Leaderboard</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {leaderboard.map(l => (
                <div key={l.staff} className="bg-gray-50 rounded-lg px-3 py-2">
                  <p className="text-[12px] text-gray-400 capitalize">{l.staff}</p>
                  <p className={`text-base font-bold ${l.points > 0 ? 'text-red-500' : 'text-gray-700'}`}>{l.points}</p>
                </div>
              ))}
            </div>
          </div>
          )}

          <div className="flex items-center justify-between">
            {!viewingStaff && (
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {['All', ...STAFF].map(s => (
                <button key={s} onClick={() => setStaffFilter(s)}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-sm font-medium capitalize transition
                    ${staffFilter === s ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
                  {s}
                </button>
              ))}
            </div>
            )}
            {/* Old violation records are kept as history. New violations are logged in Company Laws (Penalty points), so there is no "+ Record" here any more. */}
          </div>

          {showForm && canManage && (
            <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
              <p className="text-sm font-semibold text-gray-700">Record Violation</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Staff Member</label>
                  {viewingStaff ? (
                    <p className={inputCls + ' capitalize'}>{viewingStaff}</p>
                  ) : (
                    <select value={form.staff_name} onChange={e => setForm(f => ({ ...f, staff_name: e.target.value }))} className={inputCls}>
                      {STAFF.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
                    </select>
                  )}
                </div>
                <div>
                  <label className={labelCls}>Severity</label>
                  <select value={form.severity} onChange={e => setForm(f => ({ ...f, severity: e.target.value }))} className={inputCls}>
                    <option value="minor">Minor</option>
                    <option value="moderate">Moderate</option>
                    <option value="serious">Serious</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Points</label>
                  <input type="number" min="0" value={form.points}
                    onChange={e => setForm(f => ({ ...f, points: e.target.value }))} className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Violation</label>
                <input value={form.violation} onChange={e => setForm(f => ({ ...f, violation: e.target.value }))}
                  placeholder="e.g. Late arrival, Insubordination…" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Details (optional)</label>
                <textarea value={form.details} onChange={e => setForm(f => ({ ...f, details: e.target.value }))}
                  rows={2} placeholder="Additional context…"
                  className="w-full bg-gray-100 border border-gray-200 rounded-xl px-3 py-2.5 text-base text-gray-900 placeholder-gray-400 outline-none focus:ring-2 focus:ring-blue-400 resize-none" />
              </div>
              <div className="flex gap-2">
                <button onClick={submit} disabled={!form.violation.trim() || saving}
                  className="flex-1 bg-red-500 hover:bg-red-400 disabled:opacity-40 text-white text-sm font-semibold rounded-xl py-2.5 transition">
                  {saving ? 'Saving…' : 'Save Violation'}
                </button>
                <button onClick={() => setShowForm(false)} className="px-4 py-2.5 bg-gray-100 text-gray-600 text-sm font-semibold rounded-xl">Cancel</button>
              </div>
            </div>
          )}

          {filtered.length === 0
            ? <p className="py-10 text-center text-gray-400 text-sm">No violations recorded.</p>
            : filtered.map(v => (
              <div key={v.id} className="bg-white border border-gray-200 rounded-xl p-3 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STAFF_COLORS[v.staff_name.charAt(0).toUpperCase() + v.staff_name.slice(1)] ?? 'bg-gray-100 text-gray-600'}`}>
                      {v.staff_name}
                    </span>
                    <span className={`text-[12px] font-semibold px-2 py-0.5 rounded-full ${SEVERITY_COLORS[v.severity] ?? 'bg-gray-100 text-gray-500'}`}>
                      {v.severity}
                    </span>
                    {v.points > 0 && (
                      <span className="text-[12px] font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-600">
                        -{v.points} pts
                      </span>
                    )}
                  </div>
                </div>
                <p className="text-sm font-semibold text-gray-900">{v.violation}</p>
                {v.details && <p className="text-xs text-gray-500">{v.details}</p>}
                <p className="text-xs text-gray-400">
                  {fmtDate(v.created_at)}{v.recorded_by ? ` · ${v.recorded_by}` : ''}
                </p>
              </div>
            ))
          }
        </div>
  )
}

// ── NO TIMES FIX (used inside ViolationsTab) ──────────────────────────────────

// Shared between the Staff → Violations → Times view and the Errors tab's
// "No Team Times" violation, so both stay in sync with one implementation.
export function NoStaffTimesList({ dates, role, username, onFixed }: { dates: string[]; role: string; username: string; onFixed: (d: string) => void }) {
  const isAdmin = role === 'owner' || role === 'admin' || ADMIN_STAFF.includes(username)
  if (dates.length === 0) return <p className="py-10 text-center text-gray-400 text-sm">All sales days have team times recorded.</p>
  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden divide-y divide-gray-100">
      {dates.map(date => (
        <FixRow key={date} label={fmtDate(date)} sub="No team times recorded">
          {isAdmin ? (
            <NoTimesFix date={date} onFixed={onFixed} />
          ) : (
            <p className="text-xs text-gray-400 py-1">Only Joe or the owner can add times.</p>
          )}
        </FixRow>
      ))}
    </div>
  )
}

const ABSENCE_STATUSES = ['ABSENT', 'ON LEAVE', 'TRAVELLED', 'ON ASSIGNMENT']

type StaffEntry = { mode: 'work' | 'away'; timeIn: string; timeOut: string; status: string }

function NoTimesFix({ date, onFixed }: { date: string; onFixed: (d: string) => void }) {
  const [entries, setEntries] = useState<Record<string, StaffEntry>>(
    () => Object.fromEntries(STAFF.map(s => [s, { mode: 'work', timeIn: '', timeOut: '', status: 'ABSENT' }]))
  )
  const [saving, setSaving] = useState(false)

  function upd(s: string, patch: Partial<StaffEntry>) {
    setEntries(prev => ({ ...prev, [s]: { ...prev[s], ...patch } }))
  }

  const anyFilled = STAFF.some(s => {
    const e = entries[s]
    return e.mode === 'away' || (e.mode === 'work' && e.timeIn)
  })

  async function doSave(complete: boolean) {
    setSaving(true)
    const toSave = STAFF.filter(s => {
      const e = entries[s]
      return e.mode === 'away' || (e.mode === 'work' && e.timeIn)
    })
    await Promise.all(toSave.map(s => {
      const e = entries[s]
      return fetch('/api/staff-times/entry', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staff_name: s, work_date: date,
          actual_in: e.mode === 'work' && e.timeIn ? hhmmTo12h(e.timeIn) : null,
          actual_out: e.mode === 'work' && e.timeOut ? hhmmTo12h(e.timeOut) : null,
          status: e.mode === 'away' ? e.status : null,
        }),
      })
    }))
    setSaving(false)
    if (complete) onFixed(date)
  }

  return (
    <div className="space-y-2">
      {STAFF.map(s => {
        const e = entries[s]
        const cap = s.charAt(0).toUpperCase() + s.slice(1)
        return (
          <div key={s} className="bg-gray-50 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${STAFF_COLORS[cap] ?? 'bg-gray-100 text-gray-600'}`}>{cap}</span>
              <div className="flex gap-1">
                <button onClick={() => upd(s, { mode: 'work' })}
                  className={`text-[12px] font-semibold px-2.5 py-0.5 rounded-lg transition ${e.mode === 'work' ? 'bg-blue-600 text-white' : 'bg-gray-200 text-gray-500 hover:bg-gray-300'}`}>
                  Worked
                </button>
                <button onClick={() => upd(s, { mode: 'away' })}
                  className={`text-[12px] font-semibold px-2.5 py-0.5 rounded-lg transition ${e.mode === 'away' ? 'bg-orange-500 text-white' : 'bg-gray-200 text-gray-500 hover:bg-gray-300'}`}>
                  Away
                </button>
              </div>
            </div>
            {e.mode === 'work' ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Time In *</label>
                  <input type="time" value={e.timeIn} onChange={ev => upd(s, { timeIn: ev.target.value })} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>Time Out</label>
                  <input type="time" value={e.timeOut} onChange={ev => upd(s, { timeOut: ev.target.value })} className={inputCls} />
                </div>
              </div>
            ) : (
              <select value={e.status} onChange={ev => upd(s, { status: ev.target.value })} className={inputCls}>
                {ABSENCE_STATUSES.map(st => <option key={st} value={st}>{st}</option>)}
              </select>
            )}
          </div>
        )
      })}
      <div className="flex gap-2">
        <button onClick={() => doSave(false)} disabled={!anyFilled || saving}
          className="flex-1 bg-gray-600 hover:bg-gray-500 disabled:opacity-40 text-white text-xs font-semibold rounded-lg py-2 transition">
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button onClick={() => doSave(true)} disabled={!anyFilled || saving}
          className="flex-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold rounded-lg py-2 transition">
          {saving ? '…' : 'Complete'}
        </button>
      </div>
    </div>
  )
}



export function RoleTab({ role, username, viewingStaff }: { role: string; username: string; viewingStaff?: string }) {
  const [users, setUsers] = useState<AppUser[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState<number | null>(null)
  const canManageRoles = role === 'owner' || username === 'joe'
  // Role is account/login permissions, not "this person's records" -- a
  // per-person page shows just their one account card, not the full list.
  const visibleUsers = viewingStaff ? users.filter(u => u.username?.toLowerCase() === viewingStaff.toLowerCase()) : users

  useEffect(() => {
    fetch('/api/users').then(r => r.json())
      .then(d => { setUsers(Array.isArray(d) ? d : []); setLoading(false) })
      .catch(() => setLoading(false))
  }, [])

  async function changeRole(user: AppUser, newRole: string) {
    setSaving(user.id)
    const res = await fetch(`/api/users/${user.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: newRole }),
    })
    setSaving(null)
    if (res.ok) {
      const updated = await res.json()
      setUsers(prev => prev.map(u => u.id === user.id ? { ...u, ...updated } : u))
    }
  }

  if (!canManageRoles) {
    return <p className="py-10 text-center text-gray-400 text-sm">Only the owner can manage roles.</p>
  }

  if (loading) return <div className="py-10 text-center text-gray-400">Loading…</div>

  const ROLE_COLORS: Record<string, string> = {
    owner: 'bg-blue-100 text-blue-700',
    manager: 'bg-purple-100 text-purple-700',
    staff: 'bg-gray-100 text-gray-600',
  }

  return (
    <div className="space-y-2">
      {visibleUsers.length === 0 && viewingStaff && (
        <p className="py-10 text-center text-gray-400 text-sm">No login account found for {viewingStaff}.</p>
      )}
      {visibleUsers.map(u => {
        // Joe's owner-level access does not extend to editing the owner's own account
        const protectedFromMe = role !== 'owner' && (u.role === 'owner' || u.username?.toLowerCase() === 'grony')
        return (
          <div key={u.id} className="bg-white border border-gray-200 rounded-xl p-3 flex items-center gap-3">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-900">{u.display_name}</p>
              <p className="text-xs text-gray-400">@{u.username}{u.email ? ` · ${u.email}` : ''}</p>
            </div>
            <select
              value={u.role}
              onChange={e => changeRole(u, e.target.value)}
              disabled={saving === u.id || protectedFromMe}
              className="shrink-0 text-sm border border-gray-200 rounded-lg px-2 py-1.5 bg-white text-gray-700 outline-none focus:ring-1 focus:ring-blue-400 disabled:opacity-50">
              <option value="staff">Staff</option>
              <option value="manager">Manager</option>
              <option value="owner">Owner</option>
            </select>
            <span className={`shrink-0 text-[12px] font-semibold px-2 py-0.5 rounded-full ${ROLE_COLORS[u.role] ?? 'bg-gray-100 text-gray-500'}`}>
              {saving === u.id ? '…' : u.role}
            </span>
          </div>
        )
      })}
    </div>
  )
}

// ── ROTA TAB ──────────────────────────────────────────────────────────────────

type RotaEntry = {
  id: number
  staff_name: string
  rota_date: string
  sched_in: string | null
  sched_out: string | null
  is_off: boolean
  role: string | null
}

type Absence = {
  id: number
  staff_name: string
  start_date: string
  end_date: string
  reason: string | null
  absence_type: string
}

const ROTA_STAFF = ['joe', 'james', 'rawlings', 'bino'].map(staffLabel) // rows shown in the rota history: Rawlings's past rota stays visible
const ROTA_PLAN_STAFF = ROTA_STAFF.filter(s => isActiveStaff(s)) // who can be planned or added now
const ABSENCE_TYPES = ['travel', 'leave', 'sick', 'other']
const ROTA_MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December']

const ROTA_STAFF_COLORS: Record<string, string> = Object.fromEntries(ROTA_STAFF.map(n => [n, STAFF_BADGE_BORDER(n)]))

function hoursFromShift(entry: RotaEntry): number {
  if (entry.is_off || !entry.sched_in || !entry.sched_out) return 0
  const parse = (t: string) => {
    const m = t.match(/(\d+):(\d+)(am|pm)/i)
    if (!m) return 0
    let h = parseInt(m[1]), min = parseInt(m[2])
    if (m[3].toLowerCase() === 'pm' && h !== 12) h += 12
    if (m[3].toLowerCase() === 'am' && h === 12) h = 0
    return h + min / 60
  }
  return Math.max(0, parse(entry.sched_out) - parse(entry.sched_in))
}

// canManage gates Generate/Re-generate, editing a shift, and recording/
// removing absences -- everyone can still see the full schedule (it's
// shared), but only Joe/Grony's "Rota Builder" can actually change it.
export function RotaTab({ canManage }: { canManage: boolean }) {
  const today = new Date()
  const [subTab, setSubTab] = useState<'schedule' | 'absences'>('schedule')
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth() + 1)
  const [rota, setRota] = useState<RotaEntry[]>([])
  // Someone who no longer works here is listed only for months where the rota holds shifts they worked (their past records stay visible).
  const rotaPeople = ROTA_STAFF.filter(n => isActiveStaff(n) || rota.some(e => e.staff_name.toLowerCase() === n.toLowerCase() && !e.is_off))
  const [absences, setAbsences] = useState<Absence[]>([])
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [editEntry, setEditEntry] = useState<RotaEntry | null>(null)

  // Absence form
  const [showAbsForm, setShowAbsForm] = useState(false)
  const [absForm, setAbsForm] = useState({ staff_name: 'Joe', start_date: '', end_date: '', reason: '', absence_type: 'travel' })
  const [savingAbs, setSavingAbs] = useState(false)

  useEffect(() => {
    setLoading(true)
    fetch(`/api/rota?year=${year}&month=${month}`)
      .then(r => r.json()).then(d => { setRota(d); setLoading(false) })
  }, [year, month])

  useEffect(() => {
    fetch('/api/rota/absences').then(r => r.json()).then(setAbsences)
  }, [])

  async function generate() {
    setGenerating(true)
    const gr = await fetch('/api/rota/generate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ year, month, leaveStaff: [] }),
    })
    const gj = await gr.json().catch(() => ({})) as { data?: { applied?: string[]; unapplied?: string[] }; applied?: string[]; unapplied?: string[] }
    const ap = gj.data?.applied ?? gj.applied ?? [], un = gj.data?.unapplied ?? gj.unapplied ?? []
    if (ap.length || un.length) window.alert(`Availability changes used in the plan: ${ap.length}${ap.length ? '\n' + ap.slice(0, 12).join('\n') + (ap.length > 12 ? '\n…' : '') : ''}${un.length ? '\n\nNot applied:\n' + un.join('\n') : ''}`)
    const res = await fetch(`/api/rota?year=${year}&month=${month}`)
    setRota(await res.json())
    setGenerating(false)
  }

  async function saveEdit() {
    if (!editEntry) return
    const res = await fetch('/api/rota', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editEntry),
    })
    const updated = await res.json()
    setRota(prev => prev.map(e => e.id === updated.id ? updated : e))
    setEditEntry(null)
  }

  async function saveAbsence() {
    setSavingAbs(true)
    const res = await fetch('/api/rota/absences', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(absForm),
    })
    const created = await res.json()
    setAbsences(prev => [created, ...prev])
    setShowAbsForm(false)
    setSavingAbs(false)
  }

  async function deleteAbsence(id: number, staffName: string) {
    if (!confirm(`Remove this absence for ${staffName}?`)) return
    await fetch('/api/rota/absences', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    setAbsences(prev => prev.filter(a => a.id !== id))
  }

  const byDate = useMemo(() => {
    const map: Record<string, RotaEntry[]> = {}
    for (const e of rota) {
      if (!map[e.rota_date]) map[e.rota_date] = []
      map[e.rota_date].push(e)
    }
    return map
  }, [rota])

  const sortedDates = useMemo(() => Object.keys(byDate).sort(), [byDate])

  const hoursSummary = useMemo(() => {
    const h: Record<string, number> = {}
    for (const e of rota) h[e.staff_name] = (h[e.staff_name] ?? 0) + hoursFromShift(e)
    return h
  }, [rota])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end">
        <div className="flex gap-1">
          <button onClick={() => setSubTab('schedule')}
            className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition ${subTab === 'schedule' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
            Schedule
          </button>
          <button onClick={() => setSubTab('absences')}
            className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition ${subTab === 'absences' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'}`}>
            Absences
          </button>
        </div>
      </div>

      {/* ── SCHEDULE SUB-TAB ── */}
      {subTab === 'schedule' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 flex-wrap">
            <select value={month} onChange={e => setMonth(Number(e.target.value))}
              className="bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm font-medium outline-none focus:ring-2 focus:ring-blue-400">
              {ROTA_MONTHS.map((m, i) => <option key={i+1} value={i+1}>{m}</option>)}
            </select>
            <select value={year} onChange={e => setYear(Number(e.target.value))}
              className="bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm font-medium outline-none focus:ring-2 focus:ring-blue-400">
              {[2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            {canManage && (
              <button onClick={generate} disabled={generating}
                className="bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-sm font-semibold px-4 py-2 rounded-xl transition">
                {generating ? 'Generating…' : rota.length ? 'Re-generate' : 'Generate'}
              </button>
            )}
          </div>

          {rota.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {rotaPeople.map(s => {
                const h = hoursSummary[s] ?? 0
                const target = s === 'Bino' ? 100 : 210
                const pct = Math.min(100, Math.round((h / target) * 100))
                return (
                  <div key={s} className="bg-white border border-gray-200 rounded-xl p-3">
                    <div className="flex justify-between items-center mb-1">
                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${ROTA_STAFF_COLORS[s]}`}>{s}</span>
                      <span className="text-xs text-gray-400">{target}h</span>
                    </div>
                    <p className="text-lg font-bold text-gray-900">{h.toFixed(1)}h</p>
                    <div className="mt-1.5 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full transition-all ${pct >= 90 ? 'bg-green-500' : pct >= 70 ? 'bg-yellow-400' : 'bg-red-400'}`}
                        style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {loading && <p className="py-8 text-center text-gray-400">Loading…</p>}
          {!loading && rota.length === 0 && (
            <p className="py-8 text-center text-gray-400 text-sm">
              No rota for {ROTA_MONTHS[month-1]} {year}{canManage ? '. Click Generate to create one.' : ' yet.'}
            </p>
          )}

          {editEntry && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={() => setEditEntry(null)}>
              <div className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-3 shadow-xl" onClick={e => e.stopPropagation()}>
                <p className="font-bold text-gray-900">{editEntry.staff_name} — {fmtDate(editEntry.rota_date)}</p>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={editEntry.is_off}
                    onChange={e => setEditEntry(prev => prev ? {...prev, is_off: e.target.checked} : prev)}
                    className="w-4 h-4 accent-blue-600" />
                  <span className="text-sm text-gray-700">Day Off</span>
                </label>
                {!editEntry.is_off && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={labelCls}>Start time</label>
                        <input value={editEntry.sched_in ?? ''} placeholder="8:00am"
                          onChange={e => setEditEntry(prev => prev ? {...prev, sched_in: e.target.value} : prev)}
                          className={inputCls} />
                      </div>
                      <div>
                        <label className={labelCls}>End time</label>
                        <input value={editEntry.sched_out ?? ''} placeholder="5:00pm"
                          onChange={e => setEditEntry(prev => prev ? {...prev, sched_out: e.target.value} : prev)}
                          className={inputCls} />
                      </div>
                    </div>
                    <div>
                      <label className={labelCls}>Role</label>
                      <select value={editEntry.role ?? 'normal'}
                        onChange={e => setEditEntry(prev => prev ? {...prev, role: e.target.value} : prev)}
                        className={inputCls}>
                        <option value="opener">Opener</option>
                        <option value="closer">Closer</option>
                        <option value="normal">Normal</option>
                      </select>
                    </div>
                  </>
                )}
                <div className="flex gap-2">
                  <button onClick={saveEdit} className="flex-1 bg-green-600 text-white text-sm font-semibold rounded-xl py-2.5">Save</button>
                  <button onClick={() => setEditEntry(null)} className="px-4 py-2.5 bg-gray-100 text-gray-600 text-sm font-semibold rounded-xl">Cancel</button>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {sortedDates.map(dateStr => {
              const dow = new Date(dateStr + 'T00:00:00').getDay()
              const isSun = dow === 0
              if (isSun) return null
              const dayEntries = byDate[dateStr] ?? []
              const allOff = dayEntries.every(e => e.is_off)
              return (
                <div key={dateStr} className={`bg-white border rounded-xl overflow-hidden ${allOff ? 'border-gray-100 opacity-60' : 'border-gray-200'}`}>
                  <div className="px-3 py-2 bg-gray-50 border-b border-gray-100 flex items-center gap-2">
                    <span className="text-xs font-bold text-gray-700">{fmtDate(dateStr)}</span>
                    {allOff && <span className="text-xs text-gray-400">— all off</span>}
                  </div>
                  <div className="divide-y divide-gray-50">
                    {rotaPeople.map(staff => {
                      const e = dayEntries.find(x => x.staff_name === staff)
                      if (!e) return null
                      return (
                        <button key={staff} onClick={() => canManage && setEditEntry({...e})} disabled={!canManage}
                          className={`w-full flex items-center gap-3 px-3 py-2 text-left transition ${canManage ? 'hover:bg-gray-50' : 'cursor-default'}`}>
                          <span className={`shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full w-16 text-center ${ROTA_STAFF_COLORS[staff]}`}>{staff}</span>
                          {e.is_off ? (
                            <span className="text-xs text-gray-400">OFF</span>
                          ) : (
                            <div className="flex items-center gap-2 text-sm">
                              <span className="text-gray-900 font-medium">{e.sched_in} – {e.sched_out}</span>
                              {e.role && e.role !== 'normal' && (
                                <span className={`text-xs font-semibold px-1.5 py-0.5 rounded ${e.role === 'opener' ? 'bg-yellow-100 text-yellow-700' : 'bg-indigo-100 text-indigo-700'}`}>
                                  {e.role}
                                </span>
                              )}
                              <span className="text-xs text-gray-400">{hoursFromShift(e).toFixed(1)}h</span>
                            </div>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ── ABSENCES SUB-TAB ── */}
      {subTab === 'absences' && (
        <div className="space-y-3">
          {canManage && (
            <button onClick={() => setShowAbsForm(v => !v)}
              className="bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold px-4 py-2 rounded-xl transition">
              + Record Absence
            </button>
          )}

          {showAbsForm && canManage && (
            <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
              <p className="text-sm font-semibold text-gray-900">New Absence</p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Staff</label>
                  <select value={absForm.staff_name} onChange={e => setAbsForm(f => ({...f, staff_name: e.target.value}))} className={inputCls}>
                    {ROTA_PLAN_STAFF.map(s => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>Type</label>
                  <select value={absForm.absence_type} onChange={e => setAbsForm(f => ({...f, absence_type: e.target.value}))} className={inputCls}>
                    {ABSENCE_TYPES.map(t => <option key={t} value={t}>{t.charAt(0).toUpperCase()+t.slice(1)}</option>)}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>From</label>
                  <input type="date" value={absForm.start_date} onChange={e => setAbsForm(f => ({...f, start_date: e.target.value}))} className={inputCls} />
                </div>
                <div>
                  <label className={labelCls}>To</label>
                  <input type="date" value={absForm.end_date} onChange={e => setAbsForm(f => ({...f, end_date: e.target.value}))} className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Reason (optional)</label>
                <input value={absForm.reason} onChange={e => setAbsForm(f => ({...f, reason: e.target.value}))} placeholder="Details…" className={inputCls} />
              </div>
              <div className="flex gap-2">
                <button onClick={saveAbsence} disabled={savingAbs || !absForm.start_date || !absForm.end_date}
                  className="flex-1 bg-green-600 hover:bg-green-500 disabled:opacity-40 text-white text-sm font-semibold rounded-xl py-3 transition">
                  {savingAbs ? 'Saving…' : 'Save'}
                </button>
                <button onClick={() => setShowAbsForm(false)} className="px-4 py-3 bg-gray-100 text-gray-600 text-sm font-semibold rounded-xl">Cancel</button>
              </div>
            </div>
          )}

          {absences.length === 0 && !showAbsForm && (
            <p className="py-8 text-center text-gray-400 text-sm">No absences recorded.</p>
          )}
          <div className="space-y-2">
            {absences.map(a => (
              <div key={a.id} className="bg-white border border-gray-200 rounded-xl p-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${ROTA_STAFF_COLORS[a.staff_name] ?? 'bg-gray-100 text-gray-600'}`}>{a.staff_name}</span>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 capitalize`}>{a.absence_type}</span>
                  </div>
                  <p className="text-sm text-gray-800 mt-1 font-medium">{fmtDate(a.start_date)} → {fmtDate(a.end_date)}</p>
                  {a.reason && <p className="text-xs text-gray-400 mt-0.5">{a.reason}</p>}
                </div>
                {canManage && (
                  <button onClick={() => deleteAbsence(a.id, a.staff_name)}
                    className="shrink-0 text-xs text-red-500 font-semibold px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 transition">
                    Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ── ANALYTICS TAB ────────────────────────────────────────────────────────────

export function AnalyticsTab({ viewingStaff }: { viewingStaff?: string } = {}) {
  const [recent, setRecent] = useState<RecentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [activeStaff, setActiveStaff] = useState<string[]>(viewingStaff ? [viewingStaff] : STAFF)

  useEffect(() => {
    fetch('/api/staff-times/today')
      .then(r => r.json())
      .then(d => {
        const rows = Array.isArray(d.recent) ? d.recent : []
        setRecent(rows.filter((r: RecentRow) => r.staff_name !== '__shop_open__'))
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [])

  function toggleStaff(s: string) {
    setActiveStaff(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s])
  }

  const filtered = useMemo(() => recent.filter(r => activeStaff.includes(r.staff_name)), [recent, activeStaff])

  function durationMins(r: RecentRow): number | null {
    if (!r.actual_in || !r.actual_out) return null
    const i = parseTimeMins(r.actual_in), o = parseTimeMins(r.actual_out)
    if (i == null || o == null) return null
    return o >= i ? o - i : (o + 1440) - i
  }

  // Monthly hours per staff
  const monthlyData = useMemo(() => {
    const map: Record<string, Record<string, number>> = {}
    for (const r of filtered) {
      const mins = durationMins(r)
      if (mins == null) continue
      const monthKey = r.work_date.slice(0, 7)
      if (!map[monthKey]) map[monthKey] = {}
      map[monthKey][r.staff_name] = (map[monthKey][r.staff_name] ?? 0) + mins / 60
    }
    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, vals]) => ({
        month: monthKeyShort(month),
        ...Object.fromEntries(STAFF.map(s => [s, Math.round((vals[s] ?? 0) * 10) / 10])),
      }))
  }, [filtered])

  // All-time leaderboard
  const leaderboard = useMemo(() => {
    const totals: Record<string, number> = {}
    for (const r of filtered) {
      const mins = durationMins(r)
      if (mins == null) continue
      totals[r.staff_name] = (totals[r.staff_name] ?? 0) + mins
    }
    return STAFF.filter(s => activeStaff.includes(s))
      .map(s => ({ staff: s, hours: Math.round((totals[s] ?? 0) / 6) / 10 }))
      .sort((a, b) => b.hours - a.hours)
  }, [filtered, activeStaff])

  // Tenure: first recorded date per staff (proxy -- app doesn't track hire dates)
  const tenure = useMemo(() => {
    const first: Record<string, string> = {}
    for (const r of recent) {
      if (!activeStaff.includes(r.staff_name)) continue
      if (!first[r.staff_name] || r.work_date < first[r.staff_name]) first[r.staff_name] = r.work_date
    }
    const today = new Date().toISOString().slice(0, 10)
    return STAFF.filter(s => activeStaff.includes(s)).map(s => {
      const since = first[s]
      return { staff: s, since, months: since ? monthsBetween(since, today) : 0 }
    }).sort((a, b) => b.months - a.months)
  }, [recent, activeStaff])

  // Punctuality: average clock-in time
  const punctuality = useMemo(() => {
    const sums: Record<string, { total: number; count: number }> = {}
    for (const r of filtered) {
      const i = parseTimeMins(r.actual_in)
      if (i == null) continue
      if (!sums[r.staff_name]) sums[r.staff_name] = { total: 0, count: 0 }
      sums[r.staff_name].total += i
      sums[r.staff_name].count++
    }
    return STAFF.filter(s => activeStaff.includes(s)).map(s => {
      const v = sums[s]
      return { staff: s, avgMins: v ? Math.round(v.total / v.count) : null }
    }).sort((a, b) => (a.avgMins ?? 9999) - (b.avgMins ?? 9999))
  }, [filtered, activeStaff])

  // Day-of-week pattern (avg hours, combined across active staff)
  const dowData = useMemo(() => {
    const sums = Array(7).fill(0), counts = Array(7).fill(0)
    for (const r of filtered) {
      const mins = durationMins(r)
      if (mins == null) continue
      const dow = new Date(r.work_date + 'T00:00:00').getDay()
      sums[dow] += mins; counts[dow]++
    }
    const labels = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat']
    return labels.map((l, i) => ({ day: l, avgHours: counts[i] ? Math.round((sums[i] / counts[i] / 60) * 10) / 10 : 0 }))
  }, [filtered])

  // Busiest month highlight
  const busiestMonth = useMemo(() => {
    if (!monthlyData.length) return null
    let best = monthlyData[0], bestTotal = -1
    for (const row of monthlyData as any[]) {
      const total = STAFF.reduce((s, st) => s + (row[st] ?? 0), 0)
      if (total > bestTotal) { bestTotal = total; best = row }
    }
    return { month: (best as any).month, total: Math.round(bestTotal * 10) / 10 }
  }, [monthlyData])

  if (loading) return <div className="py-10 text-center text-gray-400">Loading…</div>

  return (
    <div className="space-y-5">
      {/* Staff filter chips -- locked/hidden on a per-person page */}
      {!viewingStaff && (
        <div className="flex gap-1.5 flex-wrap">
          {STAFF.map(s => (
            <button key={s} onClick={() => toggleStaff(s)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold capitalize transition
                ${activeStaff.includes(s) ? 'text-white' : 'bg-gray-100 text-gray-400'}`}
              style={activeStaff.includes(s) ? { backgroundColor: STAFF_CHART_COLORS[s] } : {}}>
              {s}
            </button>
          ))}
        </div>
      )}

      {recent.length === 0 ? (
        <p className="py-10 text-center text-gray-400 text-sm">No staff time data yet.</p>
      ) : (
        <>
          {/* Busiest month highlight */}
          {busiestMonth && (
            <div className="bg-blue-50 border border-blue-100 rounded-xl p-4">
              <p className="text-xs text-blue-600 font-medium">Busiest month</p>
              <p className="text-lg font-bold text-gray-900">{busiestMonth.month} — {busiestMonth.total}h total</p>
            </div>
          )}

          {/* Monthly hours comparison */}
          <div className="bg-white border border-gray-200 rounded-xl p-3">
            <p className="text-sm font-semibold text-gray-700 mb-2">Monthly Hours — Staff Comparison</p>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={monthlyData} margin={{ left: -20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip wrapperStyle={{ fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {STAFF.filter(s => activeStaff.includes(s)).map(s => (
                  <Bar key={s} dataKey={s} fill={STAFF_CHART_COLORS[s]} radius={[3, 3, 0, 0]} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* All-time leaderboard */}
          <div className="bg-white border border-gray-200 rounded-xl p-3">
            <p className="text-sm font-semibold text-gray-700 mb-2">All-Time Total Hours</p>
            <ResponsiveContainer width="100%" height={Math.max(120, leaderboard.length * 44)}>
              <BarChart data={leaderboard} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis dataKey="staff" type="category" tick={{ fontSize: 12 }} width={70} className="capitalize" />
                <Tooltip wrapperStyle={{ fontSize: 12 }} formatter={(v: any) => [`${v}h`, 'Total']} />
                <Bar dataKey="hours" radius={[0, 4, 4, 0]}>
                  {leaderboard.map(row => <Cell key={row.staff} fill={STAFF_CHART_COLORS[row.staff]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Tenure */}
          <div className="bg-white border border-gray-200 rounded-xl p-3">
            <p className="text-sm font-semibold text-gray-700 mb-0.5">Tenure (Active Since)</p>
            <p className="text-[12px] text-gray-400 mb-2">Based on earliest recorded clock-in — not necessarily actual hire date.</p>
            <div className="space-y-2">
              {tenure.map(t => (
                <div key={t.staff} className="flex items-center justify-between text-sm">
                  <span className="font-semibold capitalize" style={{ color: STAFF_CHART_COLORS[t.staff] }}>{t.staff}</span>
                  <span className="text-gray-600">{t.since ? fmtDate(t.since) : '—'}</span>
                  <span className="text-gray-400 text-xs">{t.months} mo{t.months !== 1 ? 's' : ''}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Punctuality */}
          <div className="bg-white border border-gray-200 rounded-xl p-3">
            <p className="text-sm font-semibold text-gray-700 mb-0.5">Punctuality — Average Clock-In Time</p>
            <p className="text-[12px] text-gray-400 mb-2">Lower (earlier) is better. Based on all recorded clock-ins.</p>
            <div className="space-y-2">
              {punctuality.map(p => (
                <div key={p.staff} className="flex items-center justify-between text-sm">
                  <span className="font-semibold capitalize" style={{ color: STAFF_CHART_COLORS[p.staff] }}>{p.staff}</span>
                  <span className="text-gray-700 font-medium">{p.avgMins != null ? minsTo12h(p.avgMins) : '—'}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Day-of-week pattern */}
          <div className="bg-white border border-gray-200 rounded-xl p-3">
            <p className="text-sm font-semibold text-gray-700 mb-2">Average Hours by Day of Week</p>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={dowData} margin={{ left: -20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip wrapperStyle={{ fontSize: 12 }} formatter={(v: any) => [`${v}h`, 'Avg']} />
                <Bar dataKey="avgHours" fill="#6366f1" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  )
}

// ── MAIN ──────────────────────────────────────────────────────────────────────

function StaffClientInner({ role, username, embedded, openAddSignal }: { role: string; username: string; embedded?: boolean; openAddSignal?: number }) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  const initialTab = searchParams.get('tab')
  const [tab, setTabState] = useState<Tab>(TABS.includes(initialTab as Tab) ? (initialTab as Tab) : 'Times')

  const setTab = useCallback((t: Tab) => {
    setTabState(t)
    const p = new URLSearchParams(searchParams.toString())
    p.set('tab', t)
    router.replace(`${pathname}?${p.toString()}`, { scroll: false })
  }, [searchParams, router, pathname])

  // Driven by the RoleBar "+" shortcut menu -- lands back on Times even if
  // another Staff sub-tab was open.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (openAddSignal) setTab('Times')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openAddSignal])

  return (
    <div className="py-4 space-y-4">
      {!embedded && <h1 className="text-xl font-bold text-gray-900">Staff</h1>}

      <div className="flex gap-1 overflow-x-auto pb-1">
        {TABS.map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`shrink-0 flex flex-col items-center gap-0.5 px-3 py-2 rounded-xl text-[12px] font-semibold transition
              ${tab === t ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>
            {TAB_ICONS[t]}
            {t}
          </button>
        ))}
      </div>

      {tab === 'Times' && <TimesTab username={username} role={role} openAddSignal={openAddSignal} />}
      {tab === 'Payslips' && <PayslipsTab role={role} username={username} />}
      {tab === 'Profiles' && <TeamProfilesTab />}
      {tab === 'Penalty Points' && <ViolationsTab role={role} username={username} />}
      {tab === 'Role' && <RoleTab role={role} username={username} />}
      {tab === 'Analytics' && <AnalyticsTab />}
    </div>
  )
}

export default function StaffClient({ role, username, embedded, openAddSignal }: { role: string; username: string; embedded?: boolean; openAddSignal?: number }) {
  return (
    <Suspense fallback={<div className="py-10 text-center text-gray-400">Loading…</div>}>
      <StaffClientInner role={role} username={username} embedded={embedded} openAddSignal={openAddSignal} />
    </Suspense>
  )
}
