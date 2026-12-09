'use client'
import { Fragment, useState, useEffect, useRef } from 'react'
import { useSession } from 'next-auth/react'
import { usePolling } from '@/lib/usePolling'
import { Linkify } from '@/lib/linkify'
import { formatDuration } from '@/lib/fmtDuration'
import { effectiveDurationSeconds } from '@/lib/workedDuration'
import { fmtClockTime } from '@/lib/clockTime'

// ─── Announcements ────────────────────────────────────────────────────────────
// Read-only feed -- composing (message/media/voice/reply/search) was
// removed from this panel entirely; it's just the activity log now.
type MediaItem = { url: string; type: string }
type Announcement = {
  id: number; author: string; body: string; media_urls: MediaItem[]; created_at: string
  reply_to_id?: number | null
  reply_to_author?: string | null
  reply_to_body?: string | null
  // Estimated time the activity itself took -- only set for activity types
  // that can actually compute one (currently live sale taps and a flat
  // amount for bills/expenses -- see lib/logger.ts's own comment on this
  // column and /api/sales/live-tap for the goods/services rule).
  estimated_duration_seconds?: number | null
  // The raw logActivity action string (e.g. "counted stock") -- feeds
  // effectiveDurationSeconds' default/override lookup for the Total column,
  // same as /api/staff-times/worked-today's own worked-time sum.
  category?: string | null
}

// GMT calendar date (YYYY-MM-DD) -- both the day-header grouping below and
// /api/announcements/daily-totals' own ?date= param key off this, so a
// post never gets grouped into a different day than the one its Total
// column total was actually computed for.
function dayKey(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10)
}

function dayLabel(iso: string): string {
  const day = dayKey(iso)
  const now = new Date()
  const today = now.toISOString().slice(0, 10)
  const yesterday = new Date(now.getTime() - 86400000).toISOString().slice(0, 10)
  if (day === today) return 'Today'
  if (day === yesterday) return 'Yesterday'
  const d = new Date(iso)
  return d.toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', timeZone: 'UTC',
    year: d.getUTCFullYear() !== now.getUTCFullYear() ? 'numeric' : undefined,
  })
}

function mediaKind(type: string): 'image' | 'video' | 'audio' {
  if (type.startsWith('video/')) return 'video'
  if (type.startsWith('audio/')) return 'audio'
  return 'image'
}

function MediaGrid({ items }: { items: MediaItem[] }) {
  if (!items.length) return null
  const audio = items.filter(m => mediaKind(m.type) === 'audio')
  const visual = items.filter(m => mediaKind(m.type) !== 'audio')
  return (
    <div className="mt-1 space-y-0.5">
      {visual.length > 0 && (
        <div className={`grid gap-1 ${visual.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {visual.map((m, i) => (
            mediaKind(m.type) === 'video' ? (
              <video key={i} src={m.url} controls className="w-full rounded-lg max-h-64 object-cover bg-black" />
            ) : (
              <a key={i} href={m.url} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={m.url} alt="" className="w-full rounded-lg max-h-64 object-cover" />
              </a>
            )
          ))}
        </div>
      )}
      {audio.map((m, i) => (
        <audio key={i} src={m.url} controls className="w-full h-9" />
      ))}
    </div>
  )
}

// Number of columns the shared <table> header declares -- Time/Activity/
// Staff/Duration/Total -- kept as one constant so the colSpan on
// date-header and rich-post rows can't silently drift out of sync with the
// header. Qty/Gap/Item/SP/CP/PF/SOH used to live here too (the same columns
// Live Sale's Log mode shows) -- dropped since they only ever populated for
// a live sale tap ('—' for every other activity type, i.e. almost every row
// here) and duplicated what Log mode's own table already shows in full.
const FEED_COLUMNS = 5

// One feed row (or two, when a date header precedes it). Returns <tr>s
// directly (no wrapping element) so every row -- auto-logged or a rich
// historical post with media/a reply -- lives in the same <table>, sharing
// one header and one scroll region instead of each row scrolling
// independently.
function PostRow({ p, showDateHeader, staffDayTotalSeconds, durationOverrides, canDelete, onDelete }: {
  p: Announcement
  showDateHeader: boolean
  staffDayTotalSeconds: number
  durationOverrides: Record<string, number>
  canDelete: boolean
  onDelete: (id: number) => void
}) {
  const isAutoLogged = (p.media_urls ?? []).length === 0 && !p.reply_to_id && p.body && !p.body.includes('\n') && p.body.length <= 60
  const durationSeconds = effectiveDurationSeconds(p.category, p.estimated_duration_seconds, durationOverrides)
  return (
    <>
      {showDateHeader && (
        <tr>
          <td colSpan={FEED_COLUMNS} className="text-center py-1 bg-gray-50/60">
            <span className="text-[12px] font-semibold text-gray-500 bg-gray-100 rounded-full px-1.5 py-0.5">
              {dayLabel(p.created_at)}
            </span>
          </td>
        </tr>
      )}
      {isAutoLogged ? (
        // Auto-logged activity row -- Time/Activity/Staff/Duration/Total
        // each get their own aligned column. Activity stays single-line
        // (whitespace-nowrap, not wrapped or truncated) -- the shared table
        // wrapper scrolls horizontally when it's long.
        <tr className="hover:bg-gray-50">
          <td className="pl-2 pr-1 py-0.5 text-gray-400 text-[12px] whitespace-nowrap">{fmtClockTime(p.created_at)}</td>
          <td className="px-1 py-0.5 text-gray-800 text-[12px] whitespace-nowrap">{p.body}</td>
          <td className="px-1 py-0.5 font-semibold text-gray-700 capitalize whitespace-nowrap text-[12px]">{p.author}</td>
          <td className="px-1 py-0.5 text-gray-400 text-[12px] whitespace-nowrap">{durationSeconds > 0 ? formatDuration(durationSeconds) : '—'}</td>
          <td className="px-1 pr-2 py-0.5 text-gray-500 font-semibold text-[12px] whitespace-nowrap">{formatDuration(staffDayTotalSeconds)}</td>
        </tr>
      ) : (
        <tr>
          <td colSpan={FEED_COLUMNS} className="p-0">
            <div className="px-2 py-1 space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-gray-700 capitalize">{p.author}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[12px] text-gray-400">
                    {fmtClockTime(p.created_at)}
                    {!!durationSeconds && <span className="text-gray-400"> · Dur {formatDuration(durationSeconds)}</span>}
                  </span>
                  {canDelete && (
                    <button onClick={() => onDelete(p.id)} className="text-gray-300 hover:text-red-500 font-bold leading-none">×</button>
                  )}
                </div>
              </div>
              {p.reply_to_id && (
                <div className="text-[12px] text-gray-500 bg-gray-50 border-l-2 border-gray-300 rounded px-1.5 py-0.5">
                  <span className="font-semibold capitalize">{p.reply_to_author ?? 'Unknown'}</span>
                  {p.reply_to_body && <>: {p.reply_to_body.slice(0, 60)}{p.reply_to_body.length > 60 ? '…' : ''}</>}
                </div>
              )}
              {p.body && <Linkify text={p.body} as="p" className="text-[12px] text-gray-800 whitespace-pre-wrap leading-snug" />}
              <MediaGrid items={p.media_urls ?? []} />
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

// Home is the record of what people did at the shop: sales, counts, ticked tasks, signed laws and quizzes, clock matters. Penalty points and decisions are not here:
// they live in Violations.
const isPenalty = (p: { category?: string | null }) => /penalty|violation|sanction|suspension|dismissal/.test(String(p.category ?? '').toLowerCase())
const KINDS: { key: string; label: string; test: (c: string) => boolean }[] = [
  { key: 'tasks', label: 'Tasks', test: c => /task|checklist/.test(c) },
  { key: 'laws', label: 'Tasks and rules', test: c => /law|closing report/.test(c) },
  { key: 'clock', label: 'Clock', test: c => /clock|time entry/.test(c) },
  { key: 'sales', label: 'Sales', test: c => /sale|receipt/.test(c) },
  { key: 'stock', label: 'Stock', test: c => /count|item|stock|purchase order|bill/.test(c) },
]
const kindOf = (p: { category?: string | null }) => KINDS.find(k => k.test(String(p.category ?? '').toLowerCase()))?.key ?? 'other'

const KIND_LOOK: Record<string, { label: string; cls: string }> = {
  tasks: { label: 'Task', cls: 'bg-green-100 text-green-800' },
  laws: { label: 'Task or rule', cls: 'bg-indigo-100 text-indigo-800' },
  clock: { label: 'Clock', cls: 'bg-amber-100 text-amber-900' },
  sales: { label: 'Sale', cls: 'bg-blue-100 text-blue-800' },
  stock: { label: 'Stock', cls: 'bg-teal-100 text-teal-800' },
  other: { label: 'Other', cls: 'bg-gray-100 text-gray-700' },
}

// Phone layout of the record: one card per entry, every fact on it (who, when, what, how long, the day's total so far). No sideways scrolling.
function FeedCard({ p, header, total, overrides, canDelete, onDelete }: { p: Announcement; header: boolean; total: number; overrides: Record<string, number>; canDelete: boolean; onDelete: (id: number) => void }) {
  const look = KIND_LOOK[kindOf(p)]
  const dur = effectiveDurationSeconds(p.category, p.estimated_duration_seconds, overrides)
  return (
    <Fragment>
      {header && <li className="sticky top-0 z-10 border-y border-gray-200 bg-gray-50 px-3 py-1.5 text-[12px] font-semibold uppercase tracking-wide text-gray-500">{dayLabel(p.created_at)}</li>}
      <li className="flex items-start gap-3 border-b border-gray-100 px-3 py-2.5">
        <span aria-hidden="true" className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#14213D] text-[13px] font-semibold uppercase text-white">{(p.author || '?').charAt(0)}</span>
        <div className="min-w-0 flex-1">
          {p.reply_to_id && <p className="mb-1 rounded border-l-2 border-gray-300 bg-gray-50 px-1.5 py-0.5 text-[12px] text-gray-500"><span className="font-semibold capitalize">{p.reply_to_author ?? 'Unknown'}</span>{p.reply_to_body ? `: ${p.reply_to_body.slice(0, 80)}${p.reply_to_body.length > 80 ? '…' : ''}` : ''}</p>}
          {p.body && <Linkify text={p.body} as="p" className="whitespace-pre-wrap break-words text-[14px] leading-snug text-gray-900" />}
          <MediaGrid items={p.media_urls ?? []} />
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-gray-500">
            <span className="font-semibold capitalize text-gray-700">{p.author}</span>
            <span>{fmtClockTime(p.created_at)}</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${look.cls}`}>{look.label}</span>
            {dur > 0 && <span>Took {formatDuration(dur)}</span>}
            {total > 0 && <span>Day total {formatDuration(total)}</span>}
          </p>
        </div>
        {canDelete && <button type="button" onClick={() => onDelete(p.id)} aria-label="Delete this post" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-lg text-gray-300 hover:text-red-500">×</button>}
      </li>
    </Fragment>
  )
}

function AnnouncementsPanel({ forStaff }: { forStaff?: string }) {
  const { data: session } = useSession()
  const role = (session?.user as any)?.role
  const canDelete = ['owner', 'manager'].includes(role)

  const [posts, setPosts] = useState<Announcement[]>([])
  const [hasMore, setHasMore] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)

  const PAGE_SIZE = 30
  const authorQ = forStaff ? `author=${encodeURIComponent(forStaff)}` : ''
  const [kind, setKind] = useState('')
  const [find, setFind] = useState('')
  const [staff, setStaff] = useState('')
  const [when, setWhen] = useState('')
  const [action, setAction] = useState('')

  // Each staff member's running cumulative total for the day, keyed by
  // announcement id -- straight from /api/announcements/daily-totals rather
  // than summed from `posts` itself, which is only ever a paginated window
  // (the latest 30, or however much "load more" has pulled in) and would
  // under-count a busy staff member's day until every one of today's
  // announcements happened to have been scrolled into view. The server
  // accumulates oldest-first per author; the feed here still displays
  // newest-first, so each row just looks up its own id regardless of
  // render order -- the most recent post of the day for someone shows
  // their full day's total so far, their first post shows just its own
  // duration.
  const [runningTotals, setRunningTotals] = useState<Record<number, number>>({})

  // Owner-configurable per-action duration overrides (Settings > Activity
  // Times) -- see lib/workedDuration.ts's own comment. Fetched once and
  // re-polled at the same background-data cadence as everything else here
  // (usePolling, not a raw setInterval, so a backgrounded tab isn't still
  // hitting the database), so a change made there shows up here without a
  // full page reload.
  const [durationOverrides, setDurationOverrides] = useState<Record<string, number>>({})
  function loadDurations() {
    fetch('/api/activity-durations').then(r => r.ok ? r.json() : null).then(d => {
      if (d?.overrides) setDurationOverrides(d.overrides)
    }).catch(() => {})
  }
  useEffect(() => { loadDurations() }, [])
  usePolling(loadDurations, 600000)

  async function loadDailyTotal(day: string) {
    try {
      const res = await fetch(`/api/announcements/daily-totals?date=${day}`)
      if (!res.ok) return
      const d = await res.json()
      if (d && typeof d === 'object' && !Array.isArray(d)) {
        setRunningTotals(prev => ({ ...prev, ...d }))
      }
    } catch {}
  }

  // Merges rather than replaces, so posts loaded further back via "Load older"
  // don't get wiped out by the next 15s poll (which only ever asks for the
  // latest page) -- that was why older announcements used to disappear.
  function load() {
    loadDailyTotal(new Date().toISOString().slice(0, 10))
    fetch('/api/announcements' + (authorQ ? `?${authorQ}` : ''))
      .then(r => r.json())
      .then((d: Announcement[]) => {
        if (!Array.isArray(d)) return
        setPosts(prev => {
          if (prev.length === 0) {
            if (d.length < PAGE_SIZE) setHasMore(false)
            return d
          }
          const existingIds = new Set(prev.map(p => p.id))
          const fresh = d.filter(p => !existingIds.has(p.id))
          if (fresh.length === 0) return prev
          return [...fresh, ...prev].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        })
      })
      .catch(() => {})
  }

  async function loadMore() {
    if (loadingMore || !hasMore || posts.length === 0) return
    setLoadingMore(true)
    try {
      const oldest = posts[posts.length - 1]
      const res = await fetch(`/api/announcements?before=${encodeURIComponent(oldest.created_at)}${authorQ ? `&${authorQ}` : ''}`)
      const d: Announcement[] = await res.json()
      if (Array.isArray(d) && d.length > 0) {
        setPosts(prev => {
          const existingIds = new Set(prev.map(p => p.id))
          const older = d.filter(p => !existingIds.has(p.id))
          return [...prev, ...older]
        })
        for (const day of new Set(d.map(p => dayKey(p.created_at)))) loadDailyTotal(day)
        if (d.length < PAGE_SIZE) setHasMore(false)
      } else {
        setHasMore(false)
      }
    } catch {
      // leave hasMore as-is -- the scroll-into-view sentinel just retries next time
    } finally {
      setLoadingMore(false)
    }
  }

  // Auto-loads older announcements as the bottom sentinel scrolls into view.
  const sentinelRef = useRef<HTMLDivElement>(null)
  const sentinelRef2 = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const els = [sentinelRef.current, sentinelRef2.current].filter(Boolean) as HTMLDivElement[]
    if (!els.length) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) loadMore()
    }, { rootMargin: '200px' })
    els.forEach(el => observer.observe(el))
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [posts.length, hasMore])

  useEffect(() => { load() }, [])
  // Was under Neon's 5-minute auto-suspend window; bumped to match the
  // 10-minute "background data" tier used elsewhere so a quiet moment can
  // actually let the database sleep.
  usePolling(load, 600000)

  // Clears the Home badge -- opening this panel means the user has seen
  // whatever's currently posted, even before scrolling through it.
  useEffect(() => {
    fetch('/api/announcements/mark-read', { method: 'POST' }).catch(() => {})
  }, [])

  async function removePost(id: number) {
    if (!confirm('Delete this post?')) return
    await fetch('/api/announcements', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    load()
  }

  const dayAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
  const inWhen = (p: Announcement) => {
    if (!when) return true
    const d = dayKey(p.created_at)
    if (when === 'today') return d === dayKey(new Date().toISOString())
    if (when === 'yesterday') return d === dayAgo(1)
    if (when === 'week') return d >= dayAgo(6)
    if (when === 'month') return d >= dayAgo(29)
    return true
  }
  const people = Array.from(new Set(posts.map(p => (p.author || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b))
  const actions = Array.from(new Set(posts.filter(p => !isPenalty(p)).map(p => String(p.category ?? '').trim().toLowerCase()).filter(Boolean))).sort()
  const shown = posts.filter(p => !isPenalty(p) && (!kind || kindOf(p) === kind) && (!staff || (p.author || '').toLowerCase() === staff.toLowerCase()) && (!action || String(p.category ?? '').trim().toLowerCase() === action) && inWhen(p) && (!find.trim() || (p.body ?? '').toLowerCase().includes(find.trim().toLowerCase())))
  const filtering = !!(kind || staff || when || action || find.trim())
  const clearAll = () => { setKind(''); setStaff(''); setWhen(''); setAction(''); setFind('') }

  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div className="space-y-1 border-b border-gray-200 p-2">
        <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
          <select value={kind} onChange={e => setKind(e.target.value)} aria-label="Type" className="min-w-0 rounded-lg border border-gray-300 bg-white p-2 text-[14px] sm:p-1.5 sm:text-[12px]">
            <option value="">All types</option>{KINDS.map(k => <option key={k.key} value={k.key}>{k.label}</option>)}<option value="other">Other</option>
          </select>
          <select value={staff} onChange={e => setStaff(e.target.value)} aria-label="Staff" className="min-w-0 rounded-lg border border-gray-300 bg-white p-2 text-[14px] sm:p-1.5 sm:text-[12px]">
            <option value="">All staff</option>{people.map(n => <option key={n} value={n} className="capitalize">{n}</option>)}
          </select>
          <select value={when} onChange={e => setWhen(e.target.value)} aria-label="When" className="min-w-0 rounded-lg border border-gray-300 bg-white p-2 text-[14px] sm:p-1.5 sm:text-[12px]">
            <option value="">Any day</option><option value="today">Today</option><option value="yesterday">Yesterday</option><option value="week">Last 7 days</option><option value="month">Last 30 days</option>
          </select>
          <select value={action} onChange={e => setAction(e.target.value)} aria-label="Activity" className="min-w-0 rounded-lg border border-gray-300 bg-white p-2 text-[14px] sm:p-1.5 sm:text-[12px]">
            <option value="">All activities</option>{actions.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
        <input value={find} onChange={e => setFind(e.target.value)} placeholder="Search the record (a task or rule, an item, a name)" aria-label="Search the record" className="w-full rounded-lg border border-gray-300 p-2 text-[14px] sm:p-1.5 sm:text-[12px]" />
        {filtering && <p className="flex items-center justify-between text-[12px] text-gray-500"><span>{shown.length} shown{hasMore ? ' so far' : ''}</span><button type="button" onClick={clearAll} className="font-semibold text-blue-700">Clear filters</button></p>}
      </div>
      {posts.length === 0 ? (
        <p className="text-[12px] text-gray-400 text-center py-3">No announcements yet.</p>
      ) : (
        <>
        <ol className="sm:hidden" aria-label="What was done">
          {shown.map((p, i) => <FeedCard key={p.id} p={p} header={i === 0 || dayKey(p.created_at) !== dayKey(shown[i - 1].created_at)} total={runningTotals[p.id] ?? 0} overrides={durationOverrides} canDelete={canDelete} onDelete={removePost} />)}
          {shown.length === 0 && <li className="px-3 py-8 text-center text-sm text-gray-500">Nothing matches. Try another filter or search.</li>}
          {hasMore && <li><div ref={sentinelRef} className="h-1" /></li>}
          {loadingMore && <li className="py-3 text-center text-xs text-gray-400">Loading…</li>}
        </ol>
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full border-collapse">
            <thead className="sticky top-0 z-10 bg-white">
              <tr className="text-[12px] font-semibold text-gray-400 uppercase tracking-wide border-b border-gray-200">
                <th className="text-left pl-2 pr-1 py-0.5 whitespace-nowrap">Time</th>
                <th className="text-left px-1 py-0.5">Activity</th>
                <th className="text-left px-1 py-0.5 whitespace-nowrap">Staff</th>
                <th className="text-left px-1 py-0.5 whitespace-nowrap">Duration</th>
                <th className="text-left px-1 pr-2 py-0.5 whitespace-nowrap">Total</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p, i) => (
                <PostRow key={p.id} p={p}
                  showDateHeader={i === 0 || dayKey(p.created_at) !== dayKey(shown[i - 1].created_at)}
                  staffDayTotalSeconds={runningTotals[p.id] ?? 0}
                  durationOverrides={durationOverrides}
                  canDelete={canDelete} onDelete={removePost} />
              ))}
              {hasMore && <tr><td colSpan={FEED_COLUMNS}><div ref={sentinelRef2} className="h-1" /></td></tr>}
              {loadingMore && <tr><td colSpan={FEED_COLUMNS} className="text-[12px] text-gray-400 text-center py-2">Loading…</td></tr>}
            </tbody>
          </table>
        </div>
        </>
      )}
    </div>
  )
}

// Flags moved to Grony Cash's and Grony Manage's own Tasks left-pane items
// so this page stays announcement-focused and the feed never gets pushed
// down.
// forStaff: one person's own record (their profile's Done tab). Without it, the whole team's record (the Shop's Home).
export default function TodayPage({ forStaff }: { forStaff?: string } = {}) {
  return (
    <div className="py-2">
      <AnnouncementsPanel forStaff={forStaff} />
    </div>
  )
}
