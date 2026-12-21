'use client'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import type { MyDayItem } from '@/lib/myDay'
import ClockNotices from '@/components/ClockNotices'
import PenaltyDecisions from '@/components/PenaltyDecisions'
import ClockApprovals from '@/components/ClockApprovals'
import TaskEngineList, { lineOf, howOfItem, columnOfItem, barTabOfPage } from '@/app/(protected)/item/_hub/TaskEngineList'
import TaskTile, { openTaskCard, TaskRow, TaskTable, DensityToggle, tileGrid, useTileDensity, type TileDensity } from '@/components/TaskTile'


const TONE = { now: 'border-red-300 bg-red-50', soon: 'border-amber-300 bg-amber-50', later: 'border-gray-200 bg-white' } as const
const TAG = { now: 'Now', soon: 'Today', later: 'Any time' } as const

// Waiting for me: everything the signed-in person owes or must decide, from every part of the app, most urgent first.
// everyone: the Team page's Tasks, every person's rows in one table with a Who column (read-only, like a person's page); extraTools sit on the table's button row.
// The last list each view showed, kept while the app stays open: it is drawn at once when the page opens again and replaced when the new list arrives (19 Dec 2026: the page sat on "Nothing waiting" for a long time before the real list came).
const lastSeen = new Map<string, { items: MyDayItem[]; who: Record<string, string[]> }>()
export default function MyDayClient({ onNavigate, forName = '', lens = 'todo', team = false, everyone = false, extraTools, density: densityProp }: { onNavigate?: (i: MyDayItem) => void; forName?: string; lens?: 'todo' | 'notdone' | 'all'; team?: boolean; everyone?: boolean; extraTools?: React.ReactNode; density?: TileDensity } = {}) {
  const [items, setItems] = useState<MyDayItem[] | null>(null)
  // The owner and Joe may record a staff member's task for them and change a task in its rule (14 Dec 2026).
  const { data: session } = useSession()
  const su = session?.user as { username?: string | null; name?: string | null; role?: string | null } | undefined
  const meName = String(su?.username ?? su?.name ?? '').toLowerCase()
  const boss = su?.role === 'owner' || meName === 'joe'
  const [ownDensity, setDensity] = useTileDensity()
  const [filter, setFilter] = useState<'all' | 'waiting' | 'overdue' | 'done'>('all')
  const density = densityProp ?? ownDensity
  const [owners, setOwners] = useState<Record<string, string[]>>({})
  // A supervisor looking at a team member's list gets it from that person's own page (forName): read-only, with a reminder button.
  const who = forName
  const [msg, setMsg] = useState('')
  const viewKey = (w = who) => (everyone ? 'everyone' : team ? 'team' : `${lens}:${w}`)
  const load = (w = who) => fetch('/api/my-day?' + (everyone ? 'everyone=1' : team ? 'team=1' : `lens=${lens}` + (w ? `&for=${encodeURIComponent(w)}` : '')), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => { setItems(d?.items ?? []); setOwners(d?.who ?? {}); if (d?.items) lastSeen.set(viewKey(w), { items: d.items, who: d.who ?? {} }) }).catch(() => setItems(p => p ?? []))
  useEffect(() => { const seen = lastSeen.get(viewKey(forName)); setItems(seen ? seen.items : null); if (seen) setOwners(seen.who); void load(forName) }, [forName, lens, team, everyone])   // eslint-disable-line react-hooks/exhaustive-deps
  // Whatever gets done leaves the list (it is then in Done): refresh when the tab is shown again and every minute.
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'visible') void load(forName) }
    document.addEventListener('visibilitychange', again); window.addEventListener('focus', again)
    window.addEventListener('my-day-changed', again)   // the To do table saved a change: the list reads it again at once
    const t = setInterval(again, 60000)
    return () => { document.removeEventListener('visibilitychange', again); window.removeEventListener('focus', again); window.removeEventListener('my-day-changed', again); clearInterval(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forName, lens, team, everyone])
  async function remind() {
    const r = await fetch('/api/my-day/remind', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: who }) })
    const j = await r.json().catch(() => ({}))
    setMsg(r.ok ? (j.message ?? 'Reminder sent.') : (j.error ?? 'Could not send.')); setTimeout(() => setMsg(''), 4000)
  }
  // A supervisor looking at someone else's list: a checklist task opens in Waiting for team (where it can be read, and answered or overruled); a standing duty opens the page where it is done.
  const taskId = (i: MyDayItem) => /(?:^|:)(?:task|tasknext|taskdone)-(\d+)$/.exec(i.key)?.[1]
  const open = (path: string) => { if (window.parent !== window) window.parent.postMessage({ type: 'open-path', path }, window.location.origin); else window.location.href = path }
  const viewing = !!who || everyone   // someone else's rows: tap opens where it is read, nothing is answered here
  // Every task opens where it is solved (19 Dec 2026): a fix task opens its rows on the list, a task with a form or a page opens that, and anything else opens its card, so a tap is never dead.
  const flagKeyOf = (i: MyDayItem) => /(?:^|:)flag-[^-]+-(.+)$/.exec(i.key)?.[1]
  const barOf = (i: MyDayItem) => (i.tile ? undefined : barTabOfPage(i.page))   // a target or a weekly tick opens the page it is worked on
  const openBar = (k: string) => (window.parent !== window ? window.parent : window).dispatchEvent(new CustomEvent('open-bar-tab', { detail: { key: k } }))
  const canTap = (i: MyDayItem) => !!(flagKeyOf(i) || barOf(i) || i.lawId || (viewing ? (taskId(i) || i.href) : (i.href || i.hub)))
  const go = (i: MyDayItem) => {
    if (onNavigate) { onNavigate(i); return }
    const fk = flagKeyOf(i)
    if (viewing) {
      const t = taskId(i)
      if (t) open(`/todo?tile=${t}`); else if (fk) (window.parent !== window ? window.parent : window).postMessage({ type: 'open-flag', key: fk }, window.location.origin); else if (i.href) open(i.href); else if (barOf(i)) openBar(barOf(i)!); else if (i.lawId) openTaskCard(`/laws?law=${i.lawId}`)
      return
    }
    if (i.hub) window.parent.postMessage({ type: 'open-personal', tab: i.hub }, window.location.origin)
    else if (fk) (window.parent !== window ? window.parent : window).postMessage({ type: 'open-flag', key: fk }, window.location.origin)
    else if (i.href) window.location.href = i.href
    else if (barOf(i)) openBar(barOf(i)!)
    else if (i.lawId) openTaskCard(`/laws?law=${i.lawId}`)
  }
  // A checklist task on today's list is recorded on its own line: your own always; someone else's only by the owner or Joe (saved as ticked for them).
  const rowWho = (i: MyDayItem) => (everyone ? i.key.split(':')[0] : who || meName)
  const actOf = (i: MyDayItem) => {
    if (!i.tile || i.tile.kind === 'properties' || i.state === 'miss') return undefined
    const p = rowWho(i), mine = !p || p === meName
    if (!mine && !boss) return undefined
    return { tileId: i.tile.id, tap: i.tile.kind === 'tap', recorded: i.state === 'done' || i.state === 'not', forWho: mine ? undefined : p }
  }
  // CCTV reviews keep their duty tile (no separate card any more).
  const everything = items?.filter(i => !(i.inline && !viewing && lens !== 'notdone' && !i.key.startsWith('cctv-'))) ?? []
  // "Done" holds only what was really finished; an "all clear" tile (nothing waiting) is not work done.
  const isDone = (i: MyDayItem) => (i.state === 'done' || i.state === 'not') && !i.clear
  const isOver = (i: MyDayItem) => !i.state && i.count > 0 && (i.key.startsWith('task-') || i.key === 'tasks-more' || i.urgency === 'now')
  const isOpen = (i: MyDayItem) => !i.state && !isOver(i)
  const filtered = filter === 'done' ? everything.filter(isDone) : filter === 'overdue' ? everything.filter(isOver) : filter === 'waiting' ? everything.filter(isOpen) : everything
  const shown = lens === 'notdone' || team ? everything : filtered
  // The Everyone list (15 Dec 2026): a task that is on several people's lists (the same title, kind and state, for example Clock times to approve
  // for Grony and Joe) shows once, under the first person, with the others named on it.
  const listed: (MyDayItem & { also?: string[] })[] = everyone ? (() => {
    const m = new Map<string, MyDayItem & { also?: string[] }>()
    for (const i of shown) { const k = `${i.title}|${i.type ?? ''}|${i.state ?? ''}`, e = m.get(k); if (e) { if (i.who && i.who !== e.who) (e.also ??= []).push(i.who) } else m.set(k, { ...i }) }
    return [...m.values()]
  })() : shown
  const waiting = everything.filter(i => i.urgency !== 'later').reduce((n, i) => n + i.count, 0)
  const overdue = everything.filter(i => i.urgency === 'now').reduce((n, i) => n + i.count, 0)
  const name = who ? who.charAt(0).toUpperCase() + who.slice(1) : ''
  return (
    <div className="mx-auto max-w-2xl space-y-1 py-1">
      {/* One compact row: counts on the left, refresh and remind as icons on phones (words from sm up). The tab already names the list. */}
      {(team || lens === 'notdone') && (
        <div className="flex items-center gap-1.5 px-2">
        <p className="min-w-0 flex-1 text-xs font-semibold text-gray-700">
          {!(who || team || lens === 'notdone' || onNavigate) && <span className="mr-2 text-base font-extrabold text-[#14213D]">Me</span>}
          {!team && lens !== 'notdone' && items ? <span className="flex flex-nowrap gap-1 overflow-x-auto [scrollbar-width:none]">{([['all', 'Everything', everything.length], ['waiting', 'To do', everything.filter(isOpen).length], ['overdue', 'Overdue', everything.filter(isOver).length], ['done', 'Done', everything.filter(isDone).length]] as const).map(([k, label, n]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} className={`shrink-0 whitespace-nowrap rounded-full px-2 py-px text-[11px] font-bold ${filter === k ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'}`}>{label} {n}</button>
          ))}</span> : null}
          {items && (team || lens === 'notdone') ? `${shown.reduce((n, i) => n + i.count, 0)} not done today. A point only if still undone at day end.` : ''}
        </p>
        {!densityProp && density !== 'full' && <DensityToggle density={density} onChange={setDensity} />}
        {who && (lens === 'notdone' ? shown.length > 0 : true) && <button type="button" onClick={() => void remind()} title={`Remind ${name}`} aria-label={`Remind ${name}`} className="shrink-0 rounded-lg bg-[#14213D] px-2 py-1 text-xs font-bold text-white">🔔<span className="hidden sm:inline"> Remind {name}</span></button>}
        <button type="button" onClick={() => void load()} title="Refresh" aria-label="Refresh" className="shrink-0 rounded-lg bg-gray-100 px-1.5 py-0.5 text-xs font-bold text-gray-700">↻<span className="hidden sm:inline"> Refresh</span></button>
      </div>
      )}
      {msg && <p className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs text-white">{msg}</p>}
      {!viewing && !team && lens !== 'notdone' && <ClockNotices onChange={() => void load()} />}
      {!viewing && !team && lens !== 'notdone' && <div className={tileGrid(density)}><ClockApprovals density={density} /></div>}
      {!viewing && !team && lens !== 'notdone' && <PenaltyDecisions onChange={() => void load()} />}
      {items === null && (
        <div className="space-y-1 px-1 py-2" aria-label="Loading the tasks">{[0, 1, 2, 3, 4, 5, 6].map(i => <div key={i} className="h-6 animate-pulse rounded bg-gray-100" style={{ width: `${96 - (i % 3) * 9}%` }} />)}<p className="pt-1 text-center text-[12px] text-gray-400">Loading the tasks…</p></div>)}
      {items && !shown.length && <p className="rounded-xl bg-green-50 p-3 text-sm font-bold text-green-800">✅ {team || lens === 'notdone' ? 'Nothing is overdue.' : `Nothing is waiting${everyone ? ' for anyone' : who ? ` for ${name}` : ' for you'}.`}</p>}
      {density === 'full' ? (items === null ? null :
        <TaskEngineList tools={<>{extraTools}{who && (lens === 'notdone' ? shown.length > 0 : true) && <button type="button" onClick={() => void remind()} title={`Remind ${name}`} aria-label={`Remind ${name}`} className="chip-xs flex h-5 shrink-0 items-center rounded-full border border-white/50 px-1 text-[10px]">🔔<span className="hidden sm:inline"> Remind {name}</span></button>}<button type="button" onClick={() => void load()} title="Refresh" aria-label="Refresh" className="chip-xs flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/50 p-0 text-[10px]">↻<span className="hidden sm:inline"> Refresh</span></button></>} persistKey={`tlist-${everyone ? 'team' : who || 'me'}`} hideWho={everyone ? false : !!who || !team} emptyText="Nothing waiting." bands={everyone} onChanged={() => void load()} rows={listed.map(i => ({ ...lineOf({ how: howOfItem(i), col: columnOfItem(i), act: actOf(i), lawHref: i.lawId ? `/laws?law=${i.lawId}&embed=1` : undefined, editHref: boss && i.lawId ? `/laws?law=${i.lawId}` : undefined, key: i.key, time: i.time ?? (i.state ? '' : TAG[i.urgency]), title: i.title, who: i.who, type: i.type, category: i.category, page: i.page, detail: i.detail, count: i.count,
            mark: i.state === 'done' ? 'done' : i.state === 'not' ? 'no' : isOver(i) ? 'miss' : undefined, onOpen: canTap(i) ? () => go(i) : undefined }), also: i.also?.join(', ') }))} />
      ) : (
      <div className={tileGrid(density)}>
        {shown.map(i => (
          <TaskTile key={i.key} density={density} icon={i.icon} time={i.time ?? (i.state ? undefined : TAG[i.urgency])} title={i.title} detail={i.detail} who={i.who} category={i.category} type={i.type} badge={i.count}
            mark={i.state === 'done' ? 'done' : i.state === 'not' ? 'no' : isOver(i) ? 'miss' : undefined}
            tone={i.state === 'done' ? 'border-green-400 bg-green-50' : i.state === 'not' ? 'border-gray-300 bg-gray-100' : i.urgency === 'now' ? 'border-red-300 bg-red-50' : i.urgency === 'soon' ? 'border-amber-300 bg-amber-50' : 'border-gray-200 bg-white'}
            onClick={canTap(i) ? () => go(i) : undefined} />))}
      </div>
      )}
    </div>
  )
}
