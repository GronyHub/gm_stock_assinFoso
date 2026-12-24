'use client'
import { useEffect, useState } from 'react'
import { parseTimeMins } from '@/lib/staffTimes'
import { usePolling } from '@/lib/usePolling'
import StaffAvatar from '@/components/StaffAvatar'
import { useTeamName, useTopRow, saveTopRow, type TopRow } from '@/lib/usePropertyTypes'

type StaffRow = { staff_name: string; actual_in: string; actual_out: string | null; on_break: boolean; worked_seconds: number }
type RosterEntry = { username: string; active: boolean; photo_url?: string | null }
type Status = 'present' | 'break' | 'out' | 'absent'

// "2hr 10min" / "45min" / "3hr" -- deliberately "hr"/"min" rather than
// lib/fmtDuration.ts's "2h 30m" (that one's shared with the Log tab's Time
// column, a different, denser context).
function fmtHrMin(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes))
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h > 0 && m > 0) return `${h}hr ${m}min`
  if (h > 0) return `${h}hr`
  return `${m}min`
}

// The thin top row's short time: 2h10, 45m, 3h.
const fmtShort = (totalMinutes: number) => { const m = Math.max(0, Math.round(totalMinutes)), h = Math.floor(m / 60); return h > 0 ? `${h}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}` : `${m}m` }
const initialsOf = (n: string) => n.trim().slice(0, 2).toUpperCase()

// Sits right above the mode-switch tabs: one chip per active staff member
// (see `roster`, the same list backing the pane's own "Staff Members"
// section), not just whoever's clocked in today -- the whole point is being
// able to see everyone's status (and tap through to their tasks/duties) at a
// glance, including who hasn't shown up. A colored dot carries that status:
// green = present (clocked in, not on break), red = on break, clocked out,
// or never clocked in today at all -- absent additionally gets its name
// struck through, since "not here at all" reads differently from "was here,
// stepped away". Worked time comes from /api/staff-times/worked-today, which
// sums today's announcements' estimated_duration_seconds; total time is from
// clock-in to now (or to clock-out time if already logged out) -- neither
// applies to someone absent, so their chip has no second line. A trailing
// "Shop" entry sums both figures across everyone present today; tapping it
// opens the Shop on Done (onOpenShop). Tapping a person's own chip instead opens their whole personal
// page (StaffMemberModal -- the same page the pane's own "Staff Members"
// row opens, just as a modal here), landing on its Times tab, rather than
// a narrow detail-only modal -- this works identically whether they're
// present or absent today. Polls for new activity/clock/break changes and
// ticks its own clock every 30 seconds.
export default function PresentStaffBar({ includeSelf, showPoints = true, roster, selfName, onOpenStaff, onOpenShop, embedded, vertical, salesTotal, salesBy, waitingBy, activeStaff, shopActive }: {
  includeSelf?: boolean   // the thin top row shows everyone, the signed-in person too
  showPoints?: boolean    // penalty points on each person (owner level only; staff do not see each other's points)
  // Phone: slim rows lined up in the left sidebar under the signed-in person's own button (photo with status ring, points, sales; no names, no hours -- tap a row for their times).
  vertical?: boolean
  activeStaff?: string | null   // the person whose profile is open: their button is highlighted like the selected item in the left sidebar
  shopActive?: boolean          // the Shop is open
  // What each person has recorded today (lowercase name -> cedis), from the hub's own live sale list.
  salesBy?: Record<string, number>
  // Tapping the Team box (was Shop) opens the Team page (staff: Done).
  onOpenShop?: () => void
  // For supervisors: how many things wait for each person (lowercase name), shown as a red count on their avatar.
  waitingBy?: Record<string, { total: number; now: number }>
  roster: RosterEntry[]
  // The signed-in person (their button is the one at the top of the sidebar, so it is left out here) and what to do when a chip is tapped:
  // the hub opens that person's page in its right pane.
  selfName: string
  onOpenStaff: (name: string, tab?: string) => void
  // True when portaled into Nav's own top bar (desktop only -- see
  // lib/navSlot.ts and item/page.tsx) instead of rendered as this
  // component's usual standalone full-width row: drops the border/
  // background/padding that made sense as a lone row but would otherwise
  // read as a floating box sitting inside Nav's own strip.
  embedded?: boolean
  // Today's running sales total, already formatted (e.g. "₵1,014"). Desktop
  // shows this as its own bold badge ahead of this whole bar (see
  // item/page.tsx's navSlotEl portal) since Nav's strip has room to spare --
  // mobile doesn't have an equivalent second place to put it, so on request
  // it renders right here instead, next to the Total chip it's most related
  // to, rather than costing its own extra row above this one.
  salesTotal?: string
}) {
  const top = useTopRow()   // what each box shows (Settings > Top row)
  const teamLabel = useTeamName()   // the Team box's name (Settings > Team box name; it was "Shop" until 14 Dec 2026)
  const [staff, setStaff] = useState<StaffRow[]>([])
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    let cancelled = false
    function load() {
      fetch('/api/staff-times/worked-today').then(r => r.ok ? r.json() : null).then(d => {
        if (!cancelled && Array.isArray(d?.staff)) setStaff(d.staff)
      }).catch(() => {})
    }
    load()
    return () => { cancelled = true }
  }, [])
  // Worked-time totals don't need second-level freshness -- was a raw
  // setInterval with no pause-when-hidden guard, unlike every other poll in
  // the app (see usePolling's own comment), so a forgotten background tab
  // kept hitting the database every 60s indefinitely. This bar is always
  // mounted (sits above the mode-switch tabs regardless of which tab is
  // open), so it was one of the steadiest Neon compute-hour drivers. Bumped
  // to the same 10-minute "background data" tier used everywhere else, past
  // Neon's 5-minute auto-suspend window, so a quiet moment can actually let
  // the database sleep.
  usePolling(() => {
    fetch('/api/staff-times/worked-today').then(r => r.ok ? r.json() : null).then(d => {
      if (Array.isArray(d?.staff)) setStaff(d.staff)
    }).catch(() => {})
  }, 600000)

  useEffect(() => {
    const tick = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(tick)
  }, [])

  const [pts, setPts] = useState<Record<string, number>>({})
  useEffect(() => {
    let live = true
    const load = () => fetch('/api/penalties/summary', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => { if (live && d?.points) setPts(d.points) }).catch(() => {})
    void load(); const t = setInterval(load, 5 * 60 * 1000)
    return () => { live = false; clearInterval(t) }
  }, [])
  if (roster.length === 0) return null

  // Ghana runs on UTC year-round with no DST, so "now in Ghana" is just UTC
  // now -- using getUTCHours/getUTCMinutes rather than the viewing device's
  // own local getters keeps elapsed time correct no matter what timezone
  // the device viewing this bar happens to be set to.
  const nowMins = now.getUTCHours() * 60 + now.getUTCMinutes()

  // One entry per roster member (not per worked-today row) -- someone absent
  // has no row in `staff` at all, so they're matched by name (case-
  // insensitive: staff_times.staff_name and /api/staff/status's username
  // aren't guaranteed identical case, same reasoning as worked-today's own
  // author-matching) and just falls through to the 'absent' branch below.
  const computed = roster.map(r => {
    const match = staff.find(s => s.staff_name.toLowerCase() === r.username.toLowerCase())
    if (!match) {
      return { staff_name: r.username, photo_url: r.photo_url, status: 'absent' as Status, totalMins: null as number | null, workedMins: 0 }
    }
    const inMins = parseTimeMins(match.actual_in)
    const isLoggedOut = match.actual_out != null
    const totalMins = isLoggedOut
      ? (outMins => outMins != null && inMins != null ? outMins - inMins : null)(parseTimeMins(match.actual_out))
      : (inMins != null ? Math.max(0, nowMins - inMins) : null)
    const workedMins = match.worked_seconds / 60
    const status: Status = isLoggedOut ? 'out' : (match.on_break ? 'break' : 'present')
    return { staff_name: r.username, photo_url: r.photo_url, status, totalMins, workedMins }
  })
  const totalWorkedMins = computed.reduce((sum, c) => sum + c.workedMins, 0)
  const totalPresentMins = computed.reduce((sum, c) => sum + (c.totalMins ?? 0), 0)

  if (vertical) {
    const others = computed.filter(s => s.staff_name.toLowerCase() !== selfName.toLowerCase())
    return (
      <div data-team-list className="flex flex-col gap-1 px-1 pt-1">
        {others.map(s => {
          const k = s.staff_name.toLowerCase(), w = waitingBy?.[k], p = pts[k]
          const on = !!activeStaff && activeStaff.toLowerCase() === k
          return (
            <button key={s.staff_name} type="button" data-keep-embed data-team-card onClick={() => onOpenStaff(s.staff_name, 'times')}
              title={`${s.staff_name}: ${s.status === 'absent' ? 'not clocked in today' : s.status === 'break' ? 'on break' : s.status === 'out' ? 'clocked out' : 'clocked in'}${s.totalMins != null ? ` · ${fmtHrMin(s.workedMins)}/${fmtHrMin(s.totalMins)}` : ''}`}
              className={`relative flex w-full min-w-0 flex-col items-start gap-px rounded-lg px-1 py-0.5 text-left ${on ? 'bg-white/35 ring-2 ring-white' : 'bg-white/10 hover:bg-white/20'} ${s.status === 'absent' ? 'opacity-60' : ''}`}>
              {(w?.total ?? 0) > 0 && <span className={`absolute -right-1 -top-1 z-10 min-w-[16px] rounded-full px-1 text-center text-[12px] font-extrabold leading-4 text-white ${w!.now ? 'bg-red-600' : 'bg-amber-500'}`}>{w!.total > 99 ? '99+' : w!.total}</span>}
              <span className="flex w-full min-w-0 flex-wrap items-center gap-1">
                <span className={`shrink-0 rounded-full border-[3px] ${s.status === 'present' || s.status === 'break' ? 'border-green-500' : 'border-red-600'}`}><StaffAvatar name={s.staff_name} url={s.photo_url} size={18} /></span>
                {p !== undefined && <span className={`rounded-full px-1 py-px text-[12px] font-extrabold leading-none ${p >= 20 ? 'bg-red-600 text-white' : p >= 10 ? 'bg-amber-400 text-gray-900' : 'bg-green-500 text-white'}`}>⚖{p}</span>}
              </span>
              <span className="text-[14px] font-extrabold leading-tight text-green-300 tabular-nums">₵{((salesBy ?? {})[k] ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
            </button>
          )
        })}
        {/* Just the shop's total for today: Waiting for team and Shop have their own buttons in the menu below. */}
        <div title={`The shop today: total sales · worked ${fmtHrMin(totalWorkedMins)} of ${fmtHrMin(totalPresentMins)} present`}
          className="flex w-full min-w-0 flex-col items-start gap-px rounded-lg bg-white/5 px-1 py-0.5 text-left">
          <span className="text-[14px] font-bold leading-tight text-white">👥 {teamLabel}</span>
          {salesTotal && <span className="text-[14px] font-extrabold leading-tight text-green-300 tabular-nums">{salesTotal}</span>}
        </div>
      </div>
    )
  }

  return (
    <>
      {/* Each entry is a small two-line chip (name, then worked/total on its
          own smaller line beneath) rather than one long inline string --
          stacking is what lets everyone plus Total actually fit on one row
          on a narrow phone screen instead of wrapping. flex-nowrap +
          overflow-x-auto is the fallback for whenever there are enough
          people to show at once that they still don't all fit -- scrolls
          sideways instead of wrapping to a second row either way. */}
      <div className={embedded
        ? 'flex items-stretch gap-1 flex-nowrap shrink-0'
        : `${includeSelf ? 'px-1 py-0.5 gap-0.5' : 'px-1.5 py-1 gap-1'} border-b border-gray-200 bg-gray-50 flex items-stretch flex-nowrap overflow-x-auto shrink-0 [scrollbar-width:none]`}>
        {computed.filter(s => includeSelf || s.staff_name.toLowerCase() !== selfName.toLowerCase()).map(s => (
          <button key={s.staff_name} type="button" onClick={() => onOpenStaff(s.staff_name, 'times')}
            title={s.status === 'absent' ? 'Not clocked in today' : s.status === 'break' ? 'On break' : s.status === 'out' ? 'Clocked out' : 'View time details'}
            className={`relative shrink-0 flex flex-col items-center justify-center gap-px ${includeSelf ? 'px-1 pt-px pb-[3px]' : 'px-1.5 py-0.5'} rounded-lg border shadow-sm transition ${activeStaff && activeStaff.toLowerCase() === s.staff_name.toLowerCase() ? 'border-[#14213D] bg-amber-100 ring-[3px] ring-[#14213D] shadow-md' : 'border-gray-300 bg-white hover:bg-gray-100 active:bg-gray-200'} ${s.status === 'absent' ? 'opacity-60' : ''}`}>
            {(!includeSelf || top.waiting) && (waitingBy?.[s.staff_name.toLowerCase()]?.total ?? 0) > 0 && <span title={`${waitingBy![s.staff_name.toLowerCase()].total} waiting for ${s.staff_name}${waitingBy![s.staff_name.toLowerCase()].now ? `, ${waitingBy![s.staff_name.toLowerCase()].now} overdue` : ''}`} className={`absolute ${includeSelf ? '-left-1 -top-1.5 min-w-[14px] text-[10px] leading-[14px]' : '-right-1 -top-1 min-w-[16px] text-[12px] leading-4'} z-10 rounded-full px-1 text-center font-extrabold text-white ${waitingBy![s.staff_name.toLowerCase()].now ? 'bg-red-600' : 'bg-amber-500'}`}>{waitingBy![s.staff_name.toLowerCase()].total > 99 ? '99+' : waitingBy![s.staff_name.toLowerCase()].total}</span>}
            {includeSelf ? (
              // One slim line (14 Dec 2026, half the old height): photo, today's sales, points (owner and Joe), and a thin bar under it for
              // worked time against time at the shop. Initials and the waiting count only if switched on in Settings > Top row.
              <span className="flex flex-col items-stretch">
                <span className="flex items-center gap-0.5 leading-none">
                  <span className={`shrink-0 rounded-full border-2 ${s.status === 'present' || s.status === 'break' ? 'border-green-500' : 'border-red-600'} ${s.status === 'absent' ? 'grayscale' : ''}`}><StaffAvatar name={s.staff_name} url={s.photo_url} size={14} /></span>
                  {top.initials && <span className={`text-[9px] font-extrabold text-gray-700 ${s.status === 'absent' ? 'line-through' : ''}`}>{initialsOf(s.staff_name)}</span>}
                  {top.sales && <span title="Sales this person has recorded today" className="text-[11px] font-extrabold text-green-700 whitespace-nowrap tabular-nums">₵{((salesBy ?? {})[s.staff_name.toLowerCase()] ?? 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}</span>}
                  {top.points && showPoints && pts[s.staff_name.toLowerCase()] !== undefined && <span title={`${s.staff_name}: penalty points so far`} className={`text-[9px] font-extrabold ${pts[s.staff_name.toLowerCase()] >= 20 ? 'text-red-600' : pts[s.staff_name.toLowerCase()] >= 10 ? 'text-amber-600' : 'text-green-600'}`}>⚖{pts[s.staff_name.toLowerCase()]}</span>}
                </span>
                {top.names && <span className={`max-w-[88px] truncate text-center text-[7px] font-semibold leading-none text-gray-600 ${s.status === 'absent' ? 'line-through' : ''}`}>{s.staff_name.charAt(0).toUpperCase() + s.staff_name.slice(1)}</span>}
                {top.timeBar && <TimeBar worked={s.workedMins} present={s.status !== 'absent' ? s.totalMins : null} />}
              </span>
            ) : (<>
            <span className="text-[12px] font-semibold text-gray-700 leading-tight whitespace-nowrap flex items-center gap-1">
              <span className={`shrink-0 rounded-full border-[3px] ${s.status === 'present' || s.status === 'break' ? 'border-green-500' : 'border-red-600'}`}><StaffAvatar name={s.staff_name} url={s.photo_url} size={18} /></span>
              <span className={`hidden sm:inline ${s.status === 'absent' ? 'line-through' : ''}`}>{s.staff_name}</span>
              {showPoints && pts[s.staff_name.toLowerCase()] !== undefined && <span title={`${s.staff_name}: penalty points so far`} className={`rounded-full px-1 py-px text-[12px] font-extrabold leading-none ${pts[s.staff_name.toLowerCase()] >= 20 ? 'bg-red-600 text-white' : pts[s.staff_name.toLowerCase()] >= 10 ? 'bg-amber-400 text-gray-900' : 'bg-green-500 text-white'}`}>⚖{pts[s.staff_name.toLowerCase()]}</span>}
            </span>
            <span title="Sales this person has recorded today" className="text-[12px] font-extrabold text-green-700 leading-tight whitespace-nowrap tabular-nums">₵{((salesBy ?? {})[s.staff_name.toLowerCase()] ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
            {s.status !== 'absent' && s.totalMins != null && (
              <span className="text-[12px] text-gray-400 leading-tight whitespace-nowrap">{fmtHrMin(s.workedMins)}/{fmtHrMin(s.totalMins)}</span>
            )}
            </>)}
          </button>
        ))}
        <button type="button" onClick={() => onOpenShop?.()} title={`${teamLabel}: everyone's tasks, times, points and the rest (name set in Settings > Team box name)`}
          className={`relative shrink-0 flex flex-col items-center justify-center gap-px ${includeSelf ? 'px-1 pt-px pb-[3px]' : 'px-1.5 py-0.5'} rounded-lg border shadow-sm transition ${shopActive ? 'border-[#14213D] bg-amber-100 ring-[3px] ring-[#14213D] shadow-md' : 'border-gray-300 bg-gray-100 hover:bg-gray-200 active:bg-gray-300'}`}>
          {includeSelf ? (<span className="flex flex-col items-stretch">
            <span className="flex items-center gap-0.5 leading-none"><span className="text-[9px] font-extrabold text-gray-700">{teamLabel.toUpperCase()}</span>{top.sales && salesTotal && <span title="Today's total sales so far" className="text-[11px] font-extrabold text-green-700 whitespace-nowrap tabular-nums">{salesTotal}</span>}</span>
            {top.timeBar && <TimeBar worked={totalWorkedMins} present={totalPresentMins || null} />}
          </span>) : (<>
          <span className="text-[12px] font-semibold text-gray-700 leading-tight whitespace-nowrap">{teamLabel.toUpperCase()}</span>
          {/* Today's total sales sits inside this box, like each person's own amount sits in theirs. */}
          {salesTotal && <span title="Today's total sales so far" className="text-[12px] leading-tight font-extrabold text-green-700 whitespace-nowrap tabular-nums">{salesTotal}</span>}
          <span className="text-[12px] text-gray-400 leading-tight whitespace-nowrap">{fmtHrMin(totalWorkedMins)}/{fmtHrMin(totalPresentMins)}</span>
          </>)}
        </button>
      </div>
    </>
  )
}

// Worked time against time at the shop, as a thin bar (14 Dec 2026): the share is in the bar's fill; hold a finger on it for the times.
function TimeBar({ worked, present }: { worked: number; present: number | null }) {
  if (!present) return <span className="absolute inset-x-1 bottom-px block h-[2px] rounded-full bg-gray-200" />
  const pct = Math.max(0, Math.min(100, Math.round((worked / present) * 100)))
  const h = (m: number) => `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, '0')}`
  return (
    <span title={`Worked ${h(worked)} of ${h(present)} at the shop (${pct}%)`} className="absolute inset-x-1 bottom-px block h-[2px] overflow-hidden rounded-full bg-gray-200">
      <span className={`block h-full ${pct >= 60 ? 'bg-green-500' : pct >= 35 ? 'bg-amber-400' : 'bg-red-500'}`} style={{ width: `${pct}%` }} />
    </span>
  )
}

// Settings > Top row: tick what each box in the top photo row shows. Opened by the 'open-top-row-settings' event.
const TOP_CHOICES: [keyof TopRow, string][] = [['sales', "Today's sales (₵)"], ['points', 'Penalty points (owner and Joe only)'], ['timeBar', 'Time bar: worked against time at the shop'], ['names', 'Name in tiny letters under the picture'], ['initials', 'Initials'], ['waiting', 'Count of waiting tasks']]
export function TopRowSettings() {
  const cur = useTopRow()
  const [open, setOpen] = useState(false)
  const [v, setV] = useState<TopRow>(cur)
  useEffect(() => { const f = () => { setV(cur); setOpen(true) }; window.addEventListener('open-top-row-settings', f); return () => window.removeEventListener('open-top-row-settings', f) }, [cur])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={() => setOpen(false)}>
      <div role="dialog" aria-label="Top row" className="mx-auto w-full max-w-md space-y-1 rounded-t-2xl bg-white p-3 pb-6 text-gray-900" onClick={e => e.stopPropagation()}>
        <p className="text-sm font-bold">Top row</p>
        <p className="text-[12px] text-gray-500">What each photo box at the top shows, for everyone.</p>
        {TOP_CHOICES.map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 border-b border-gray-100 py-1 text-[13px]"><input type="checkbox" checked={v[k]} onChange={e => setV(x => ({ ...x, [k]: e.target.checked }))} />{label}</label>
        ))}
        <button type="button" onClick={async () => { if (await saveTopRow(v)) setOpen(false) }} className="w-full rounded-xl bg-[#14213D] py-2 text-sm font-bold text-white">Save</button>
      </div>
    </div>
  )
}
