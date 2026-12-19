'use client'
import type { ReactNode } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage, type SortOption } from './ListEngine'
import { openTaskCard, shortStatus } from '@/components/TaskTile'
import { areaForCategory } from '@/lib/lawAreas'
import { pageOfArea, teamPageOf } from '@/lib/taskPage'
import { LAW_TO_CHIP } from '@/lib/flagChipMap'
import { CHIP_COLUMN_LABEL } from '@/lib/columnFixes'

// The task lists (Me, a person's Tasks, past and coming days) on the same list engine as the cash and stock lists: edge to edge, very small type,
// the task frozen on the left and swipe pages for the rest: When (time, status, how long), Where from (the page or topic, the kind, who), Note, and Card.
export type TaskLine = {
  key: string; time: string; mins?: string; title: string; who?: string; kind?: string; from?: string; status: string; tone: string; note?: string
  onOpen?: () => void; lawHref?: string
  rank?: number   // for sorting by status: 0 late or missed, 1 due now or today, 2 later or planned, 3 done
  act?: { tileId: number; tap: boolean; recorded: boolean; forWho?: string }   // a task that can be recorded right on its line (a plain Yes / Not done task); other kinds open their form with Answer.
  // forWho: the owner or Joe recording a staff member's task for them (saved under that person, marked as ticked by the owner or Joe)
  editHref?: string   // the owner and Joe: the task's rule, to change the task itself
  band?: number       // a name band above a person's run of rows (the number of their rows); not a task
  also?: string       // the same task is on other people's lists too (shown once, with their names)
  col?: string        // the column of the page the problem is solved in (No photo: Photo, No selling price: SP)
  how?: 'Tap' | 'Form' | 'Page' | 'Info'   // how it is done: Tap = a yes or no tap on the row, Form = a form to fill, Page = work on a page of the app, Info = only to read
}
const dash = <span className="text-gray-300">—</span>
// How a task is done (19 Dec 2026): a yes or no tap on its own row (swept the shop, laminator off), a form (a question, persons, a note), work on a page of the app (count, no cost price, no photo), or only to read.
// The bottom-bar page a task's page name stands for: a target, a weekly tick or a check on that page opens it (19 Dec 2026).
const BAR_OF_PAGE: Record<string, string> = { count: 'count', counts: 'count', live: 'live', 'sales log': 'log', time: 'times', rota: 'rota', customers: 'customers', vendors: 'vendors', orders: 'orders', bills: 'bills', adverts: 'b:advertfiles', video: 'b:advertfiles', 'audio adverts': 'b:advertfiles', 'shop checks': 'b:shopchecks', 'cash left': 'cash', profit: 'profit' }
export const barTabOfPage = (page?: string): string | undefined => (page ? BAR_OF_PAGE[page.trim().toLowerCase()] : undefined)
export const howOfItem = (i: { key: string; tile?: { kind: string } | null; href?: string; hub?: string; page?: string }): 'Tap' | 'Form' | 'Page' | 'Info' =>
  i.tile ? (i.tile.kind === 'tap' ? 'Tap' : 'Form') : /(?:^|:)flag-[^-]+-/.test(i.key) || i.href || i.hub || barTabOfPage(i.page) ? 'Page' : 'Info'
// The column of the page a fix task is solved in, from the fix's key in the task's own key.
export const columnOfItem = (i: { key: string }): string | undefined => { const fk = /(?:^|:)flag-[^-]+-(.+)$/.exec(i.key)?.[1]; return fk ? CHIP_COLUMN_LABEL[LAW_TO_CHIP[fk] ?? fk] : undefined }
const HOW_TONE: Record<string, string> = { Tap: 'bg-green-100 text-green-800', Form: 'bg-blue-100 text-blue-800', Page: 'bg-indigo-100 text-indigo-800', Info: 'bg-gray-100 text-gray-600' }
// A small tag in front of each task says what kind it is (19 Dec 2026), and a person's rows run late first, then due, then later, then done, and inside each by kind: tasks, targets, fixes, the rest.
const kindTag = (k: string) => (/^task$/i.test(k) ? 'Task' : /target/i.test(k) ? 'Tgt' : /fix/i.test(k) ? 'Fix' : /assign/i.test(k) ? 'Given' : /not sched/i.test(k) ? 'No time' : k.slice(0, 5))
const kindTone = (k: string) => (/^task$/i.test(k) ? 'bg-green-100 text-green-800' : /target/i.test(k) ? 'bg-sky-100 text-sky-800' : /fix/i.test(k) ? 'bg-red-100 text-red-800' : /not sched/i.test(k) ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-700')
const kindRank = (k?: string) => (/^task$/i.test(k ?? '') ? 0 : /target/i.test(k ?? '') ? 1 : /fix/i.test(k ?? '') ? 2 : /not sched/i.test(k ?? '') ? 3 : 4)
// Records a plain task from its line: Done, Done earlier (a time), or Not done (with the reason the rules ask for). The list is then reloaded.
let changed: (() => void) | undefined
async function recordTap(tileId: number, value: 'Done' | 'Not done', extra: { note?: string; done_at?: string } = {}, forWho?: string) {
  if (forWho && !window.confirm(`Record this for ${forWho.charAt(0).toUpperCase() + forWho.slice(1)}? It is saved as ticked by you.`)) return
  const r = await fetch('/api/daily-checks/tap', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tile_id: tileId, value, ...extra, ...(forWho ? { for: forWho } : {}) }) }).catch(() => null)
  if (!r || !r.ok) { const j = await r?.json().catch(() => null); window.alert(j?.error ?? 'Could not record it.'); return }
  changed?.()
}
const btn = '!min-h-0 !min-w-0 h-[18px] shrink-0 rounded px-1.5 text-[11px] font-bold leading-[18px]'   // the phone rule makes every button 36px tall: these sit inside a 22px row
// The two groups of a person's list (19 Dec 2026, owner): daily tasks (tasks, fix tasks, clock, not scheduled, anything else) and weekly targets (targets and weekly ticks).
const groupOf = (r: { kind?: string; rank?: number }) => (/target|weekly/i.test(r.kind ?? '') ? 'Weekly targets' : r.rank === 0 ? 'Overdue tasks' : 'Daily routines')
const GROUP_ORDER = ['Overdue tasks', 'Daily routines', 'Weekly targets']
const mins = (t: string) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : 9999 }
const SORTS: SortOption[] = [
  { id: 'time', label: 'Time', hint: 'earliest first', key: 'time', dir: 1 },
  { id: 'status', label: 'Status', hint: 'late first', key: 'status', dir: 1 },
  { id: 'kind', label: 'Kind', hint: 'A to Z', key: 'kind', dir: 1 },
  { id: 'from', label: 'From', hint: 'A to Z', key: 'from', dir: 1 },
  { id: 'col', label: 'Column', hint: 'A to Z', key: 'col', dir: 1 },
  { id: 'how', label: 'How', hint: 'A to Z', key: 'how', dir: 1 },
  { id: 'who', label: 'Who', hint: 'A to Z', key: 'who', dir: 1 },
  { id: 'task', label: 'Task', hint: 'A to Z', key: '__left', dir: 1 },
]
const COLS: Record<string, EngineCol<TaskLine>> = {
  col: { label: 'Column', w: 46, align: 'left', tip: 'The column of the page where the problem is solved: No photo is the Photo column, No selling price the SP column.', render: r => (r.col ? <span className="rounded bg-slate-100 px-1 text-[10px] font-bold text-slate-700">{r.col}</span> : dash), sort: r => r.col ?? '' },
  how: { label: 'How', w: 36, align: 'left', tip: 'How it is done. Tap: a yes or no tap on its own row. Form: a form to fill. Page: work on a page of the app (it opens when you tap the task). Info: only to read.', render: r => (r.how ? <span className={`rounded px-1 text-[9px] font-extrabold uppercase ${HOW_TONE[r.how]}`}>{r.how}</span> : dash), sort: r => r.how ?? '' },
  // One Do cell (19 Dec 2026): ✓ ✗ ⏱ side by side for a task recorded on its line, Answer for one with a form, → for a task done on another page.
  do: { label: 'Do', w: 80, align: 'left', tip: 'Record it here: ✓ done, ✗ not done (with the reason), ⏱ done earlier. Answer opens a task with a form. → opens the page where it is done.', render: r => (r.act ? <span className="flex items-center gap-1">{COLS.yes.render(r)}{COLS.no.render(r)}{COLS.earlier.render(r)}</span> : r.onOpen ? COLS.go.render(r) : dash) },
  yes: { label: 'Done', w: 40, tip: 'Record it as done now (a task with a form opens it: Answer)', render: r => (!r.act ? dash : r.act.recorded ? <span className="font-bold text-green-700">✓</span> : r.act.tap ? <button type="button" onClick={e => { e.stopPropagation(); void recordTap(r.act!.tileId, 'Done', {}, r.act!.forWho) }} className={`${btn} bg-green-600 text-white`}>✓</button> : <button type="button" onClick={e => { e.stopPropagation(); r.onOpen?.() }} className={`${btn} bg-blue-600 text-white`}>Answer</button>) },
  no: { label: 'Not', w: 36, tip: 'Not done, with the reason (a real reason excuses the point)', render: r => (r.act?.tap && !r.act.recorded ? <button type="button" onClick={e => { e.stopPropagation(); const why = window.prompt('Why was it not done? (a real reason excuses the point)')?.trim(); if (why && why.length >= 4) void recordTap(r.act!.tileId, 'Not done', { note: why }, r.act!.forWho); else if (why) window.alert('Write the reason in a few words.') }} className={`${btn} bg-gray-500 text-white`}>✗</button> : dash) },
  earlier: { label: 'Earlier', w: 46, tip: 'It was done earlier: give the time', render: r => (r.act?.tap && !r.act.recorded ? <button type="button" onClick={e => { e.stopPropagation(); const t = window.prompt('What time was it done? (for example 09:40)')?.trim(); if (!t) return; if (!/^\d{1,2}:\d{2}$/.test(t)) { window.alert('Write the time like 09:40.'); return } void recordTap(r.act!.tileId, 'Done', { done_at: t.padStart(5, '0') }, r.act!.forWho) }} className={`${btn} bg-indigo-100 text-indigo-800`}>⏱</button> : dash) },
  time: { label: 'Time', w: 40, tip: 'When it is due', render: r => <span className="font-bold tabular-nums text-gray-800">{r.time || '—'}</span>, sort: r => mins(r.time) },
  status: { label: 'Status', w: 52, tip: 'Late, due today, done', render: r => (r.status ? <span className={`font-bold ${r.tone}`}>{r.status}</span> : dash), sort: r => (r.rank ?? 2) * 10000 + mins(r.time) },
  takes: { label: 'Takes', w: 38, tip: 'How long it takes', render: r => (r.mins ? <span className="text-gray-600">{r.mins}</span> : dash) },
  from: { align: 'left', label: 'Page', w: 58, tip: 'The page of the app the task comes from (Live, Count, Time, Team...)', render: r => (r.from ? <span className="block truncate text-gray-800">{r.from}</span> : dash), sort: r => r.from ?? '' },
  // From and kind in one column (15 Dec 2026: they read as one idea): "Time · Decision", "Live · Fix task".
  fromkind: { align: 'left', label: 'From · Kind', w: 118, tip: 'The page it comes from, and what kind of task it is', render: r => <span className="block truncate"><span className="text-gray-800">{r.from}</span>{r.kind ? <span className="text-gray-500"> · {r.kind}</span> : null}</span>, sort: r => `${r.from ?? ''} ${r.kind ?? ''}` },
  kind: { align: 'left', label: 'Kind', w: 70, tip: 'Task, decision, review, fix task...', render: r => (r.kind ? <span className="block truncate text-gray-600">{r.kind}</span> : dash), sort: r => r.kind ?? '' },
  who: { align: 'left', label: 'Who', w: 46, tip: 'Who it falls on', render: r => (r.who ? <span className="block truncate font-semibold text-indigo-800">{r.who}</span> : dash), sort: r => r.who ?? '' },
  note: { align: 'left', label: 'Note', w: 230, tip: 'More about it', render: r => (r.note ? <span className="block truncate text-gray-600">{r.note}</span> : dash) },
  card: { label: 'Card', w: 36, tip: "The task's own card: what, how, why, the rule", render: r => (r.lawHref ? <a href={r.lawHref} onClick={e => { e.stopPropagation(); if (openTaskCard(r.lawHref!)) e.preventDefault() }} className="font-bold text-blue-700">ⓘ</a> : dash) },
  // Go: the page where the work is done (approvals, fix tasks, decisions). A task recorded on its own line (Done / Not / Earlier) has no Go.
  go: { label: 'Go', w: 34, tip: 'Open the page where this is done', render: r => (r.onOpen && !r.act ? <button type="button" onClick={e => { e.stopPropagation(); r.onOpen!() }} className="!min-h-0 !min-w-0 h-[18px] rounded bg-[#14213D] px-1.5 text-[11px] font-bold leading-[18px] text-white">→</button> : dash) },
  edit: { label: 'Edit', w: 34, tip: 'Change the task itself, in its rule (owner and Joe)', render: r => (r.editHref ? <a href={r.editHref} onClick={e => e.stopPropagation()} className="font-bold text-blue-700">✎</a> : dash) },
}
for (const c of Object.values(COLS)) { const r0 = c.render; c.render = r => (r.band != null ? null : r0(r)) }
const page = (title: string, line: string, keys: string[], wide = false): EnginePage => ({ title, line, keys, how: [], wide })
// bands: the Everyone list: a thin name band above each person's rows replaces the Who column (15 Dec 2026).
export default function TaskEngineList({ rows, hideWho, persistKey, emptyText, onChanged, tools, bands }: { rows: TaskLine[]; hideWho?: boolean; persistKey: string; emptyText?: string; onChanged?: () => void; tools?: ReactNode; bands?: boolean }) {
  const noWhoCol = hideWho || bands
  const whoPos = new Map<string, number>(); rows.forEach(r => { const w = r.who ?? ''; if (!whoPos.has(w)) whoPos.set(w, whoPos.size) })
  const sorted = [...rows].sort((a, b) => (bands ? (whoPos.get(a.who ?? '') ?? 0) - (whoPos.get(b.who ?? '') ?? 0) : GROUP_ORDER.indexOf(groupOf(a)) - GROUP_ORDER.indexOf(groupOf(b))) || (a.rank ?? 2) - (b.rank ?? 2) || kindRank(a.kind) - kindRank(b.kind) || mins(a.time) - mins(b.time))
  changed = onChanged
  const canAct = rows.some(r => r.act)
  const pages = [
    // Do comes first: every choice the old pop-up gave is a column, so nothing needs opening (14 Dec 2026).
    ...(canAct || rows.some(r => r.onOpen) ? [page('Do', 'Record each task right here: ✓ done, ✗ not done (with the reason), ⏱ done earlier; → opens the page where the rest are done.', [...(noWhoCol ? [] : ['who']), 'status', 'how', 'from', 'col', 'do'])] : []),
    page('When', 'The time it is due, its kind, and how long it takes. (Who, status and the page are on the first page.)', ['time', 'kind', 'takes']),   // a team list: Who comes first, the rest is the same as a person's list
    page('Note', 'More about each task.', ['note'], true),
    page('Card', 'The task card, and (owner and Joe) change the task in its rule.', rows.some(r => r.editHref) ? ['card', 'edit'] : ['card']),
  ]
  // Filters by status, kind, the page it comes from and (on team lists) who: one chip for each value the list holds.
  const uniq = (f: (r: TaskLine) => string | undefined) => Array.from(new Set(rows.map(f).filter((x): x is string => !!x))).sort()
  const chips: EngineChip<TaskLine>[] = [
    { key: 'st:late', label: 'Late', level: 'status', kind: 'info', test: r => r.rank === 0 },
    { key: 'st:due', label: 'Due', level: 'status', kind: 'info', test: r => r.rank === 1 },
    { key: 'st:later', label: 'Later', level: 'status', kind: 'info', test: r => r.rank === 2 },
    { key: 'st:done', label: 'Done', level: 'status', kind: 'info', test: r => r.rank === 3 },
    ...uniq(r => r.kind).map(k => ({ key: `k:${k}`, label: k, level: 'kind', kind: 'info' as const, test: (r: TaskLine) => r.kind === k })),
    ...uniq(r => r.from).map(f => ({ key: `f:${f}`, label: f, level: 'from', kind: 'info' as const, test: (r: TaskLine) => r.from === f })),
    ...(hideWho ? [] : uniq(r => r.who).map(w => ({ key: `w:${w}`, label: w, level: 'who', kind: 'info' as const, test: (r: TaskLine) => r.who === w }))),
  ]
  return (
    <ListEngine<TaskLine> searchToggle chipsSlotId={`tl-chips-${persistKey}`} titleExtra={<><span id={`tl-chips-${persistKey}`} className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]" />{tools}</>} noFlagsColumn noLawsPage chips={chips} chipsOneLine levelLabels={{ status: 'STATUS', kind: 'KIND', from: 'FROM', who: 'WHO' }} sortOptions={SORTS} rows={sorted} rowKey={r => r.key} persistKey={persistKey}
      leftHeader="Task" leftWidth={140} leftSort={r => r.title.toLowerCase()} searchText={r => `${r.title} ${r.from ?? ''} ${r.kind ?? ''} ${r.who ?? ''}`}
      leftCell={r => (r.band != null
        ? <span className="block min-w-0 truncate bg-slate-100 pl-1.5 text-[10px] font-extrabold uppercase tracking-wide leading-[14px] text-red-600">{r.title} · {r.band}</span>
        : <span className="line-clamp-2 min-w-0 pl-1.5 pr-1 text-[11px] leading-[12px] text-gray-900">{r.kind ? <span className={`mr-1 rounded px-0.5 text-[8px] font-extrabold uppercase ${kindTone(r.kind)}`}>{kindTag(r.kind)}</span> : null}{r.title}{r.also ? <span className="text-[10px] text-gray-500"> · also {r.also}</span> : null}</span>)}
      rowHeight={r => (r.band != null ? 18 : r.title.length + (r.also ? 10 : 0) > 34 ? 28 : 22)}
      {...(!bands ? { groupKey: (r: TaskLine) => groupOf(r), groupRow: (r: TaskLine, n: number): TaskLine => ({ key: `band:${groupOf(r)}`, title: groupOf(r), time: '', status: '', tone: '', band: n }) } : {})}
      {...(bands ? { groupKey: (r: TaskLine) => r.who ?? '', groupRow: (r: TaskLine, n: number): TaskLine => ({ key: `band:${r.who ?? ''}`, title: r.who ?? '', time: '', status: '', tone: '', band: n }) } : {})}
      cols={COLS} pages={pages} onRowClick={r => r.onOpen?.()} emptyText={emptyText ?? 'Nothing here.'} />
  )
}

// One task, whatever list it comes from, as a table line: the time split from its length, a short status (the time is not repeated), and the page it belongs to.
export function lineOf(x: { key: string; time?: string | null; title: string; who?: string | null; type?: string | null; category?: string | null; page?: string | null; detail?: string | null; count?: number; mark?: 'done' | 'miss' | 'no'; fallback?: string; onOpen?: () => void; lawHref?: string; editHref?: string; act?: TaskLine['act']; how?: TaskLine['how']; col?: string }): TaskLine {
  const st = shortStatus(x.detail, x.mark, x.count)
  const rank = x.mark === 'done' || x.mark === 'no' ? 3 : x.mark === 'miss' || /late|missed/i.test(st.text) ? 0 : /^(Now|Today|To confirm)$/i.test(st.text || x.fallback || '') || /^Today$/i.test(String(x.time ?? '')) ? 1 : 2
  const kind0 = x.type && !/^(Recurring task|Task \(done on a schedule\))$/i.test(x.type) ? x.type : 'Task'
  const kind = ({ 'Assigned task': 'Assigned', 'Weekly target': 'Target' } as Record<string, string>)[kind0] ?? kind0   // short enough for the Kind column
  const time0 = String(x.time ?? '') === 'Any time' ? 'Any' : x.time
  const [t, m] = String(time0 ?? '').split(' · ')
  return {
    key: x.key, time: t || '', mins: m ? m.replace(/\s*min$/, 'm') : undefined, title: x.title, who: x.who ?? undefined, kind,
    from: x.page || (x.category ? pageOfArea(areaForCategory(x.category)?.key) : undefined) || teamPageOf(x.key, x.type),   // a real page name; decisions, approvals, assigned and rule tasks name the Team chip they come from
    status: st.text || x.fallback || '', tone: st.tone, how: x.how, col: x.col, note: x.detail ?? undefined, onOpen: x.onOpen, lawHref: x.lawHref, editHref: x.editHref, act: x.act, rank,
  }
}
