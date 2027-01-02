'use client'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import ListEngine, { FormSheet, type EngineChip, type EngineCol, type EnginePage, type SortOption } from './ListEngine'
import { LAW_AREAS } from '@/lib/lawAreas'
import { openTaskCard } from '@/components/TaskTile'
import { pageOfLaw, ALL_PAGES } from '@/lib/taskPage'
import { ASSIGNMENTS } from '@/lib/assignment'
import { COLUMN_OF_LAW } from '@/lib/columnFixes'
import { ACTIVE_STAFF, staffLabel } from '@/lib/staffList'
import { isManagerName } from '@/lib/signers'

// The rulebook as a table (15 Dec 2026), in the same layout as the Tasks list. Rules and tasks are different things, but each rule can name the tasks that keep it:
//  - mode 'rules' (the Rules page): only the Rules (law types standing and app). Beside each rule, in the same row: its Task or tasks (two or more stack in the row),
//    when each comes round, who does it and how long it takes. A rule with no task is kept all day, never "done" (Task shows a dash).
//    The owner and Joe tap a rule's Task cell to link tasks to it; a grey ? task is the app's suggestion (same topic), to accept or turn down.
//  - mode 'tasks' ("All set tasks" on the Tasks page): the set tasks (recurring, fix, weekly), each with the Rule it keeps; tap to pick the rule.
//  - mode 'both' (Rules and tasks, 15 Dec 2026): every rule (R) and task (T) in one list, grouped by the app page it belongs to, the first column holding the
//    wording with its R or T marker and the other columns the usual ones (when, for, takes, points, kind, and the linked task or rule).
// person: only what that person is answerable for.
type Law = { target_measure?: string | null; flag_key?: string | null; month_day?: number | null; id: number; law_type: string; category: string | null; sub: string; text: string; title: string | null; audience: string | null; assignment: string | null; points: number | null
  frequency: string | null; days: string | null; law_time: string | null; minutes: number | null; flag_per_day: number | null; target_n: number | null; target_scale: string | null }
type Data = { rules: Law[]; tasks: Law[]; links: { rule: number; task: number }[]; suggestions: { rule: number; task: number }[]; pages?: Record<number, string>; pageNames?: string[]; canEdit: boolean }
type TaskBit = { id: number; title: string; when: string; who: string; mins: number | null; pts: number | null; suggested: boolean }
type Row = { measure?: string | null; flagKey?: string | null; isRule: boolean; band?: number; empty?: boolean; key: string; id: number; title: string; page: string; kind: string; pts: number | null; who: string; when: string; mins?: number; text: string; card: string; tasks: TaskBit[]; rule?: { id: number; text: string; suggested: boolean } | null }
const KIND: Record<string, string> = { standing: 'Rule', app: 'Checked by app', recurring: 'Task', flag: 'Fix task', target: 'Weekly task' }
const dash = <span className="text-gray-300">—</span>
const t = (s: string | null | undefined) => String(s ?? '').replace(/\s+/g, ' ').trim()
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const WHO: Record<string, string> = { managers: 'Manager', ceo: 'Grony', opener: 'Opener', closer: 'Closer', staff: 'Staff', everyone: 'Everyone', all: 'Everyone' }
const whoOf = (l: Law) => { const a = t(l.assignment).toLowerCase(); return a.startsWith('person:') ? cap(a.slice(7)) : WHO[a] ?? (l.audience === 'managers' ? 'Managers' : a ? cap(a) : 'Everyone') }
const whenOf = (l: Law) => (l.law_type === 'flag' ? 'When rows exist' : l.law_type === 'target' ? 'Weekly target' : [t(l.law_time).slice(0, 5), cap(t(l.frequency)), t(l.days)].filter(Boolean).join(' · '))
const nameOf = (l: Law) => t(l.title) || t(l.text).slice(0, 80)
const LINE = 13

async function patch(body: Record<string, unknown>) {
  const r = await fetch('/api/rule-links', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  if (!r || !r.ok) { const j = await r?.json().catch(() => null); window.alert(j?.error ?? 'Could not save.'); return false }
  return true
}

export default function RulebookList({ mode, person, boss, tools, initialQuery }: { mode: 'rules' | 'tasks' | 'both'; person?: string; boss: boolean; tools?: ReactNode; initialQuery?: string }) {
  const [d, setD] = useState<Data | null>(null)
  const [addRule, setAddRule] = useState(false)   // the ＋ Rule form (19 Dec 2026): a rule added by hand under the page it belongs to
  const [sheet, setSheet] = useState<number | null>(null)   // the rule (or task) whose links are being changed
  const [moveHere, setMoveHere] = useState<string | null>(null)   // an empty page that an existing rule or task is being moved into
  const [pageSheet, setPageSheet] = useState<number | null>(null)   // the rule or task being moved to another page
  const [settingsFor, setSettingsFor] = useState<number | null>(null)   // the task whose settings are being changed
  const load = useCallback(() => { fetch('/api/rule-links', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setD((j?.data ?? j) as Data)).catch(() => setD({ rules: [], tasks: [], links: [], suggestions: [], canEdit: false })) }, [])
  useEffect(load, [load])
  const canEdit = boss && !!d?.canEdit
  const forPerson = (l: Law) => {
    if (!person) return true
    if (l.audience === 'managers') return isManagerName(person) || person === 'grony'
    const a = t(l.assignment).toLowerCase()
    return !a || /^(all|everyone|any|staff|opener|closer)$/.test(a) || a.includes(person) || (a.includes('manager') && (isManagerName(person) || person === 'grony'))
  }
  const rows: Row[] = useMemo(() => {
    if (!d) return []
    const taskById = new Map(d.tasks.map(x => [x.id, x])), ruleById = new Map(d.rules.map(x => [x.id, x]))
    const bit = (x: Law, suggested: boolean): TaskBit => ({ id: x.id, title: nameOf(x), when: whenOf(x), who: whoOf(x), mins: x.minutes, pts: x.points, suggested })
    const mkRule = (l: Law): Row => {
      const mine = d.links.filter(k => k.rule === l.id).map(k => taskById.get(k.task)).filter((x): x is Law => !!x).map(x => bit(x, false))
      const sug = d.suggestions.filter(k => k.rule === l.id).map(k => taskById.get(k.task)).filter((x): x is Law => !!x).map(x => bit(x, true))
      return { measure: l.target_measure ?? null, flagKey: l.flag_key ?? null, isRule: true, key: String(l.id), id: l.id, title: t(l.text) || t(l.title), text: t(l.text), page: d.pages?.[l.id] ?? pageOfLaw(l.category, l.sub) ?? 'Team', kind: KIND[l.law_type] ?? 'Rule', pts: l.points, who: whoOf(l), when: '', card: `/laws?law=${l.id}&embed=1`, tasks: [...mine, ...sug] }
    }
    const mkTask = (l: Law): Row => {
      const link = d.links.find(k => k.task === l.id), sug = d.suggestions.find(k => k.task === l.id)
      const rid = link?.rule ?? sug?.rule, rl = rid ? ruleById.get(rid) : undefined
      return { measure: l.target_measure ?? null, flagKey: l.flag_key ?? null, isRule: false, key: String(l.id), id: l.id, title: nameOf(l), text: t(l.text), page: d.pages?.[l.id] ?? pageOfLaw(l.category, l.sub) ?? 'Team', kind: KIND[l.law_type] ?? 'Task', pts: l.points, who: whoOf(l), when: whenOf(l), mins: l.minutes ?? undefined, card: `/laws?law=${l.id}&embed=1`, tasks: [], rule: rl ? { id: rl.id, text: t(rl.text), suggested: !link } : null }
    }
    if (mode === 'rules') return d.rules.filter(forPerson).map(mkRule)
    if (mode === 'tasks') return d.tasks.filter(forPerson).map(mkTask)
    // Both: grouped by page (A to Z, Team last), the rules of a page first and then its tasks.
    // A task linked to a rule is shown beside that rule (Task / Rule column), not again as a row of its own.
    const rules = d.rules.filter(forPerson), shown = new Set(rules.map(x => x.id))
    const items = [...rules.map(mkRule), ...d.tasks.filter(forPerson).filter(x => !d.links.some(k => k.task === x.id && shown.has(k.rule))).map(mkTask)]
    // Every page is a group, in the order of the bottom bar, even with nothing assigned: an empty one shows "Nothing yet" (not for one person's own view).
    const empties: Row[] = person ? [] : ALL_PAGES.filter(pg => !items.some(x => x.page === pg)).map(pg => ({ isRule: false, empty: true, key: `empty:${pg}`, id: -1, title: '', page: pg, kind: '', pts: null, who: '', when: '', text: '', card: '', tasks: [], rule: null }))
    const at = (pg: string) => { const i = ALL_PAGES.indexOf(pg); return i < 0 ? 999 : i }
    return [...items, ...empties].sort((x, y) => at(x.page) - at(y.page) || x.page.localeCompare(y.page) || Number(!!x.empty) - Number(!!y.empty) || Number(y.isRule) - Number(x.isRule))
  }, [d, mode, person])   // eslint-disable-line react-hooks/exhaustive-deps

  const tapCell = (r: Row, e: React.MouseEvent) => { if (canEdit) { e.stopPropagation(); setSheet(r.id) } }
  const stack = (r: Row, f: (b: TaskBit) => ReactNode) => (r.tasks.length ? <span className="block">{r.tasks.map(b => <span key={b.id} className={`block h-[13px] truncate leading-[13px] ${b.suggested ? 'italic text-gray-400' : 'text-gray-800'}`}>{f(b)}</span>)}</span> : null)
  const COLS: Record<string, EngineCol<Row>> = {
    // Rules page
    task: { align: 'left', label: 'Task', w: 190, tip: canEdit ? 'The tasks that keep this rule. Tap to add or remove (grey ? = the app suggests it)' : 'The tasks that keep this rule', render: r => <span onClick={e => tapCell(r, e)} className={`block ${canEdit ? 'cursor-pointer' : ''}`}>{stack(r, b => <>{b.suggested ? '? ' : ''}{b.title}</>) ?? (canEdit ? <span className="text-blue-600">＋ task</span> : dash)}</span>, sort: r => r.tasks.length },
    when: { align: 'left', label: 'When', w: 110, tip: 'When each task comes round', render: r => (mode === 'rules' ? (stack(r, b => b.when || '—') ?? dash) : r.when ? <span className="block truncate text-gray-800">{r.when}</span> : dash), sort: r => r.when },
    link: { align: 'left', label: 'Task / Rule', w: 240, tip: canEdit ? 'A rule shows the tasks that keep it; a task shows the rule it keeps. Tap to change (grey ? = the app suggests it)' : 'A rule shows the tasks that keep it; a task shows the rule it keeps', render: r => (r.isRule
      ? <span onClick={e => tapCell(r, e)} className={`block ${canEdit ? 'cursor-pointer' : ''}`}>{stack(r, b => <>{b.suggested ? '? ' : ''}{b.title}{b.when ? ` · ${b.when}` : ''}</>) ?? (canEdit ? <span className="text-blue-600">＋ task</span> : dash)}</span>
      : <span onClick={e => tapCell(r, e)} className={`block truncate ${canEdit ? 'cursor-pointer' : ''} ${r.rule?.suggested ? 'italic text-gray-400' : 'text-gray-800'}`}>{r.rule ? `${r.rule.suggested ? '? ' : ''}${r.rule.text}` : canEdit ? <span className="not-italic text-blue-600">＋ rule</span> : dash}</span>) },
    taskwho: { align: 'left', label: 'Who', w: 70, tip: 'Who does each task', render: r => (stack(r, b => b.who) ?? dash) },
    takes: { label: 'Takes', w: 40, tip: 'Minutes each task takes', render: r => (mode === 'rules' ? (stack(r, b => (b.mins ? `${b.mins}m` : '—')) ?? dash) : r.mins ? <span className="text-gray-600">{r.mins}m</span> : dash) },
    page: { align: 'left', label: 'Page', w: 96, tip: canEdit ? 'The page it belongs to. Tap to move it to another page' : 'The page it belongs to', render: r => <span onClick={e => { if (canEdit) { e.stopPropagation(); setPageSheet(r.id) } }} className={`block truncate text-gray-800 ${canEdit ? 'cursor-pointer underline decoration-dotted decoration-gray-400' : ''}`}>{r.page}</span>, sort: r => r.page },
    kind: { align: 'left', label: mode === 'rules' ? 'Checked by' : 'Kind', w: mode === 'both' ? 92 : 76, tip: mode === 'rules' ? 'Who checks it is kept: staff and supervisors, or the app itself' : 'Rule, rule checked by the app, task on a schedule, fix task, or weekly task', render: r => <span className="block truncate text-gray-600">{mode === 'rules' ? (r.kind === 'Checked by app' ? 'App' : 'Staff') : r.kind}</span>, sort: r => r.kind },
    pts: { label: 'Pts', w: 30, tip: 'Penalty points if it is broken or missed', render: r => (r.pts ? <span className="font-bold text-red-600">{r.pts}</span> : dash), sort: r => r.pts ?? 0 },
    who: { align: 'left', label: 'For', w: 64, tip: 'Who it is for', render: r => <span className="block truncate text-indigo-800">{r.who}</span>, sort: r => r.who },
    // Tasks page
    rule: { align: 'left', label: 'Rule it keeps', w: 260, tip: canEdit ? 'The rule behind this task. Tap to choose it (grey ? = the app suggests it)' : 'The rule behind this task', render: r => <span onClick={e => tapCell(r, e)} className={`block truncate ${canEdit ? 'cursor-pointer' : ''} ${r.rule?.suggested ? 'italic text-gray-400' : 'text-gray-800'}`}>{r.rule ? `${r.rule.suggested ? '? ' : ''}${r.rule.text}` : canEdit ? <span className="not-italic text-blue-600">＋ rule</span> : dash}</span> },
    card: { label: 'Card', w: 36, tip: 'Its card: what, how, why, the video', render: r => <a href={r.card} onClick={e => { e.stopPropagation(); if (openTaskCard(r.card)) e.preventDefault() }} className="font-bold text-blue-700">ⓘ</a> },
    edit: { label: 'Edit', w: 34, tip: 'Change it, including its schedule (owner and Joe)', render: r => (boss && ((r.flagKey && COLUMN_OF_LAW[r.flagKey]) || r.measure === 'counts') ? <span title="Its settings are in the column: hold the column header on Live" className="text-gray-400">⚙</span> : boss ? <a href={`/laws?law=${r.id}`} onClick={e => e.stopPropagation()} className="font-bold text-blue-700">✎</a> : dash) },
  }
  for (const c of Object.values(COLS)) { const r0 = c.render; c.render = r => (r.band != null || r.empty ? null : r0(r)) }   // a page's name band has no cells
  const page = (title: string, line: string, keys: string[], wide = false): EnginePage => ({ title, line, keys, how: [], wide })
  const pages = mode === 'both'
    ? [page('When', 'When it comes round, who it is for, how long it takes and the points if broken or missed.', ['when', 'who', 'takes', 'pts']), page('Kind', 'What kind it is, the page it sits under (tap to move it), and the tasks that keep a rule or the rule a task keeps.', ['kind', 'page', 'link'], true), page('Card', 'Its card and (owner and Joe) change it, including the schedule.', ['card', ...(boss ? ['edit'] : [])])]
    : mode === 'rules'
    ? [page('Task', 'The tasks that keep the rule, when each comes round, who does it and how long it takes.', ['task', 'when', 'taskwho', 'takes'], true), page('Rule', 'The page it belongs to, who checks it, the points if broken.', ['page', 'kind', 'pts', 'who']), page('Card', 'Its card and (owner and Joe) change it.', ['card', ...(boss ? ['edit'] : [])])]
    : [page('When', 'When it comes round, the page, the kind, the points if missed, and how long it takes.', ['when', 'page', 'kind', 'pts', 'takes']), page('Rule', 'The rule it keeps.', ['rule'], true), page('Who', 'Who does it.', ['who']), page('Card', 'Its card and (owner and Joe) change it, including the schedule.', ['card', ...(boss ? ['edit'] : [])])]
  const uniq = (f: (r: Row) => string) => Array.from(new Set(rows.filter(r => !r.empty).map(f).filter(Boolean))).sort()
  const chips: EngineChip<Row>[] = [
    ...(mode === 'both' ? [{ key: 't:r', label: 'Rules (R)', level: 'type', kind: 'info' as const, test: (r: Row) => r.isRule && !r.empty }, { key: 't:t', label: 'Tasks (T)', level: 'type', kind: 'info' as const, test: (r: Row) => !r.isRule && !r.empty }, ...(person ? [] : [{ key: 't:e', label: 'Empty pages', level: 'type', kind: 'info' as const, test: (r: Row) => !!r.empty }])] : []),
    ...(mode === 'both' ? [] : mode === 'rules'
      ? [{ key: 'l:has', label: 'Has a task', level: 'tasks', kind: 'info' as const, test: (r: Row) => r.tasks.some(b => !b.suggested) }, { key: 'l:sug', label: 'Task suggested', level: 'tasks', kind: 'info' as const, test: (r: Row) => !r.tasks.some(b => !b.suggested) && r.tasks.length > 0 }, { key: 'l:none', label: 'No task', level: 'tasks', kind: 'info' as const, test: (r: Row) => r.tasks.length === 0 }]
      : [{ key: 'l:has', label: 'Has a rule', level: 'rule', kind: 'info' as const, test: (r: Row) => !!r.rule && !r.rule.suggested }, { key: 'l:sug', label: 'Rule suggested', level: 'rule', kind: 'info' as const, test: (r: Row) => !!r.rule?.suggested }, { key: 'l:none', label: 'No rule', level: 'rule', kind: 'info' as const, test: (r: Row) => !r.rule }]),
    ...uniq(r => r.page).map(p => ({ key: `p:${p}`, label: p, level: 'page', kind: 'info' as const, test: (r: Row) => r.page === p })),
    ...uniq(r => r.kind).map(k => ({ key: `k:${k}`, label: mode === 'rules' ? (k === 'Checked by app' ? 'App checks' : 'Staff check') : k, level: 'kind', kind: 'info' as const, test: (r: Row) => r.kind === k })),
  ]
  const SORTS: SortOption[] = [
    { id: 'page', label: 'Page', hint: 'A to Z', key: 'page', dir: 1 },
    { id: 'pts', label: 'Points', hint: 'most first', key: 'pts', dir: -1 },
    ...(mode !== 'rules' ? [{ id: 'when', label: 'When', hint: 'earliest first', key: 'when', dir: 1 as const }] : [{ id: 'task', label: 'Tasks', hint: 'most first', key: 'task', dir: -1 as const }]),
    { id: 'name', label: mode === 'rules' ? 'Rule' : mode === 'tasks' ? 'Task' : 'Rule or task', hint: 'A to Z', key: '__left', dir: 1 },
  ]
  const pk = `rb-${mode}${person ? '-p' : ''}`
  const sheetRow = sheet != null ? rows.find(r => r.id === sheet) ?? null : null
  if (d === null) return <p className="px-2 py-3 text-[13px] text-gray-400">Loading…</p>
  const nSug = rows.filter(r => r.tasks.some(b => b.suggested) || r.rule?.suggested).length
  const perPage = new Map<string, { r: number; t: number }>()
  for (const r of rows) { if (r.empty) continue; const c = perPage.get(r.page) ?? { r: 0, t: 0 }; if (r.isRule) c.r++; else c.t++; perPage.set(r.page, c) }
  const accept = async () => { if (window.confirm(`Accept all ${d.suggestions.length} suggested links? You can still remove any one afterwards.`) && await patch({ action: 'accept-all' })) load() }
  return (
    <>
      {addRule && <FormSheet title="Add a rule" onClose={() => setAddRule(false)} fields={[
        { key: 'area', label: 'The page it belongs to', kind: 'select', value: LAW_AREAS[0]?.key ?? '', options: LAW_AREAS.map(a => [a.key, a.label] as [string, string]) },
        { key: 'title', label: 'Short name', kind: 'text', value: '' },
        { key: 'text', label: 'The rule, in plain words', kind: 'area', value: '' },
        { key: 'breaks', label: 'What breaks it', kind: 'text', value: '', hint: 'One line that says exactly what counts as breaking the rule.' },
        { key: 'points', label: 'Penalty points when it is broken', kind: 'number', value: '1', hint: '0 means no penalty.' },
      ]} onSave={async v => {
        const area = LAW_AREAS.find(a => a.key === v.area), m0 = area?.match[0], text = String(v.text ?? '').trim(), breaks = String(v.breaks ?? '').trim(), pts = Math.round(Number(v.points))
        if (!m0) return 'Choose the page.'; if (!text) return 'Write the rule.'; if (!breaks) return 'Say what breaks it.'
        const blank = (await import('../../laws/LawsClient')).lawBlank(m0.cat)
        const r = await fetch('/api/page-laws', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...blank, subcategory: m0.subs?.[0] ?? '', law_type: 'standing', title: String(v.title ?? '').trim(), text, minutes: null, violations: [{ text: breaks, points: Number.isFinite(pts) && pts >= 0 && pts <= 20 ? pts : 1, by: 'staff' }] }) }).catch(() => null)
        const j = await r?.json().catch(() => ({})) as { error?: string } | undefined
        if (!r || !r.ok) return j?.error ?? 'Could not add the rule.'
        load(); return null
      }} />}
      <ListEngine<Row> searchToggle chipsSlotId={`${pk}-chips`} titleExtra={<><span id={`${pk}-chips`} className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]" />{canEdit && nSug > 0 && <button type="button" onClick={() => void accept()} title="Accept every suggested link" className="chip-xs flex h-5 shrink-0 items-center rounded-full border border-white/50 px-1.5 text-[10px] font-bold">✓ {nSug} suggested</button>}{canEdit && mode === 'rules' && <button type="button" onClick={() => setAddRule(true)} className="chip-xs flex h-5 shrink-0 items-center rounded-full border border-white/50 px-1.5 text-[10px] font-bold">＋ Rule</button>}{tools}</>} noFlagsColumn noLawsPage chips={chips} chipsOneLine
        levelLabels={{ type: 'TYPE', tasks: 'TASKS', rule: 'RULE', page: 'PAGE', kind: mode === 'rules' ? 'CHECKED BY' : 'KIND' }} sortOptions={SORTS} rows={rows} rowKey={r => r.key} persistKey={pk}
        leftHeader={mode === 'rules' ? 'Rule' : mode === 'tasks' ? 'Task' : 'Rule or task'} leftWidth={mode === 'rules' ? 170 : mode === 'both' ? 200 : 180} leftSort={r => r.title.toLowerCase()} searchText={r => `${r.title} ${r.page} ${r.kind} ${r.who} ${r.tasks.map(b => b.title).join(' ')} ${r.rule?.text ?? ''}`}
        // The whole rule (or task), wrapped over as many lines as it needs; the row is as tall as the longer of that and its stacked tasks.
        leftCell={r => (r.band != null
          ? <span className="block min-w-0 truncate pl-1.5 text-[10px] font-extrabold uppercase tracking-wide leading-[14px] text-[#14213D]">{r.page} Page · {perPage.get(r.page)?.r ?? 0} R · {perPage.get(r.page)?.t ?? 0} T</span>
          : r.empty
          ? <span className="flex min-w-0 items-center gap-2 pl-1.5 text-[11px] italic leading-[16px] text-gray-400">Nothing yet{canEdit && <button type="button" onClick={e => { e.stopPropagation(); setMoveHere(r.page) }} className="not-italic font-bold text-blue-600">＋ Move one here</button>}</span>
          : <span className="flex min-w-0 items-start gap-1 py-0.5 pl-1.5 pr-1 text-[11px] leading-[13px] text-gray-900">
              {mode === 'both' && <span title={r.isRule ? 'Rule' : 'Task'} className={`mt-px shrink-0 rounded px-1 text-[9px] font-extrabold leading-[12px] ${r.isRule ? 'bg-blue-100 text-blue-800' : 'bg-green-100 text-green-800'}`}>{r.isRule ? 'R' : 'T'}</span>}
              <span className="min-w-0 whitespace-normal break-words">{r.title}</span></span>)}
        rowHeight={r => (r.band != null ? 20 : r.empty ? 18 : 6 + LINE * Math.max(1, Math.ceil(r.title.length / (mode === 'rules' ? 28 : mode === 'both' ? 26 : 30)), r.tasks.length))}
        initialQuery={initialQuery}
        {...(mode === 'both' ? { groupKey: (r: Row) => r.page, groupRow: (r: Row): Row => ({ ...r, key: `band:${r.page}`, band: 1, tasks: [], rule: null }) } : {})} cols={COLS} pages={pages} onRowClick={r => { if (r.band != null || r.empty) return; if (!openTaskCard(r.card)) window.location.href = r.card }}
        emptyText={mode === 'rules' ? 'No rules here.' : mode === 'tasks' ? 'No set tasks here.' : 'No rules or tasks here.'} />
      {sheetRow && <LinkSheet mode={sheetRow.isRule ? 'rules' : 'tasks'} row={sheetRow} data={d} onClose={() => setSheet(null)} onChanged={load} onSettings={id => setSettingsFor(id)} />}
      {moveHere != null && <MoveHereSheet page={moveHere} data={d} onClose={() => setMoveHere(null)} onChanged={load} />}
      {pageSheet != null && <PageSheet id={pageSheet} data={d} onClose={() => setPageSheet(null)} onChanged={load} />}
      {settingsFor != null && <TaskSettings task={d.tasks.find(x => x.id === settingsFor) ?? null} onClose={() => setSettingsFor(null)} onChanged={load} />}
    </>
  )
}

// The sheet that links tasks to a rule (mode rules) or picks the rule for a task (mode tasks).
function LinkSheet({ mode, row, data, onClose, onChanged, onSettings }: { mode: 'rules' | 'tasks'; row: Row; data: Data; onClose: () => void; onChanged: () => void; onSettings: (taskId: number) => void }) {
  const [q, setQ] = useState('')
  const linked = new Set((mode === 'rules' ? data.links.filter(k => k.rule === row.id).map(k => k.task) : data.links.filter(k => k.task === row.id).map(k => k.rule)))
  const sug = new Set(mode === 'rules' ? data.suggestions.filter(k => k.rule === row.id).map(k => k.task) : data.suggestions.filter(k => k.task === row.id).map(k => k.rule))
  const pool = (mode === 'rules' ? data.tasks : data.rules)
  const me = (mode === 'rules' ? data.rules : data.tasks).find(x => x.id === row.id)
  const ql = q.trim().toLowerCase()
  const list = pool.filter(x => !ql || `${x.title ?? ''} ${x.text} ${x.category ?? ''} ${x.sub}`.toLowerCase().includes(ql))
    .sort((a, b) => (Number(linked.has(b.id)) - Number(linked.has(a.id))) || (Number(sug.has(b.id)) - Number(sug.has(a.id))) || (Number(b.category === me?.category) - Number(a.category === me?.category)) || (Number(b.sub === me?.sub) - Number(a.sub === me?.sub)))
    .slice(0, 80)
  // Adding a task to a rule opens that task's settings straight away, so it is placed beside the rule and assigned in one go.
  const act = async (id: number, action: 'add' | 'remove' | 'dismiss') => { if (await patch({ rule: mode === 'rules' ? row.id : id, task: mode === 'rules' ? id : row.id, action })) { onChanged(); if (action === 'add' && mode === 'rules') onSettings(id) } }
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Link" className="mx-auto flex max-h-[85vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="border-b border-gray-200 px-3 py-2">
          <p className="text-[11px] font-bold uppercase text-gray-500">{mode === 'rules' ? 'Tasks that keep this rule' : 'The rule this task keeps'}</p>
          <p className="line-clamp-2 text-[13px] font-semibold">{row.title}</p>
          {mode === 'tasks' && <button type="button" onClick={() => onSettings(row.id)} className="mt-1 rounded bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-800">⚙ This task's settings (when, who, how long)</button>}
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={mode === 'rules' ? 'Search tasks' : 'Search rules'} className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-[13px]" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.map(x => {
            const on = linked.has(x.id), s = sug.has(x.id)
            return (
              <div key={x.id} className={`flex items-center gap-2 border-b border-gray-100 px-3 py-1 ${on ? 'bg-green-50' : ''}`}>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[12px] leading-snug">{mode === 'rules' ? nameOf(x) : t(x.text)}</p>
                  <p className="truncate text-[10px] text-gray-500">{pageOfLaw(x.category, x.sub) ?? ''}{mode === 'rules' ? ` · ${whenOf(x)}` : ''}{s ? ' · suggested' : ''}</p>
                </div>
                {on
                  ? <span className="flex gap-1">{mode === 'rules' && <button type="button" onClick={() => onSettings(x.id)} className="rounded bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-800">⚙</button>}<button type="button" onClick={() => void act(x.id, 'remove')} className="rounded bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-600">Remove</button></span>
                  : <span className="flex gap-1"><button type="button" onClick={() => void act(x.id, 'add')} className="rounded bg-green-600 px-2 py-0.5 text-[11px] font-bold text-white">{s ? 'Accept' : 'Add'}</button>{s && <button type="button" onClick={() => void act(x.id, 'dismiss')} className="rounded bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-700">No</button>}</span>}
              </div>
            )
          })}
          {list.length === 0 && <p className="px-3 py-3 text-[13px] text-gray-500">Nothing matches.</p>}
        </div>
        <div className="flex items-center gap-2 border-t border-gray-200 p-2">
          <a href="/laws" className="text-[11px] font-bold text-blue-700">＋ A new {mode === 'rules' ? 'task' : 'rule'} is made in the rulebook ↗</a>
          <button type="button" onClick={onClose} className="ml-auto rounded-xl bg-[#14213D] px-4 py-1.5 text-sm font-bold text-white">Done</button>
        </div>
      </div>
    </div>
  )
}

// Move a rule or task to the page it belongs to (the page its topic gives it is only the starting point).
function PageSheet({ id, data, onClose, onChanged }: { id: number; data: Data; onClose: () => void; onChanged: () => void }) {
  const law = [...data.rules, ...data.tasks].find(x => x.id === id)
  const auto = law ? pageOfLaw(law.category, law.sub) ?? 'Team' : 'Team', cur = data.pages?.[id] ?? auto
  const go = async (page: string) => { if (await patch({ action: 'page', law: id, page })) { onChanged(); onClose() } }
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Move to a page" className="mx-auto flex max-h-[80vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="border-b border-gray-200 px-3 py-2"><p className="text-[11px] font-bold uppercase text-gray-500">Move to a page</p><p className="line-clamp-2 text-[13px] font-semibold">{law ? t(law.text) || nameOf(law) : ''}</p></div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {(data.pageNames ?? []).map(p => (
            <button key={p} type="button" onClick={() => void go(p === auto ? '' : p)} className={`flex w-full items-center gap-2 border-b border-gray-100 px-3 py-1.5 text-left text-[13px] ${p === cur ? 'bg-green-50 font-bold' : ''}`}>
              <span className="w-4">{p === cur ? '✓' : ''}</span>{p}{p === auto && <span className="text-[10px] text-gray-400">(its topic's page)</span>}
            </button>))}
        </div>
        <div className="p-2"><button type="button" onClick={onClose} className="w-full rounded-xl bg-gray-100 py-1.5 text-sm font-bold text-gray-700">Close</button></div>
      </div>
    </div>
  )
}

// A task's settings: how often, the time, the days, the day of the month, how long it takes, and who does it. The daily checklist follows at once.
const DAYS: [string, string][] = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']]
function TaskSettings({ task, onClose, onChanged }: { task: Law | null; onClose: () => void; onChanged: () => void }) {
  const [f, setF] = useState(() => ({ frequency: t(task?.frequency) || 'daily', time: t(task?.law_time).slice(0, 5), days: t(task?.days).split(',').map(x => x.trim()).filter(Boolean), minutes: String(task?.minutes ?? 5), month_day: String(task?.month_day ?? ''), assignment: t(task?.assignment) || 'managers' }))
  if (!task) return null
  const recurring = task.law_type === 'recurring'
  const person = f.assignment.startsWith('person:') ? f.assignment.slice(7) : ''
  const save = async () => { if (await patch({ action: 'settings', task: task.id, ...f, days: f.days })) { onChanged(); onClose() } }
  const lab = 'block text-[10px] font-semibold text-gray-600'
  return (
    <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Task settings" className="mx-auto w-full max-w-md space-y-2 rounded-t-2xl bg-white p-3 pb-5 text-gray-900" onClick={e => e.stopPropagation()}>
        <p className="text-[11px] font-bold uppercase text-gray-500">Task settings</p>
        <p className="line-clamp-2 text-[13px] font-semibold">{nameOf(task)}</p>
        {recurring && <>
          <div className="grid grid-cols-3 gap-2">
            <label className={lab}>How often<select value={f.frequency} onChange={e => setF(x => ({ ...x, frequency: e.target.value }))} className="mt-px w-full rounded border border-gray-300 px-1 py-1 text-[13px] font-normal text-gray-900"><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
            <label className={lab}>Time<input type="time" value={f.time} onChange={e => setF(x => ({ ...x, time: e.target.value }))} className="mt-px w-full rounded border border-gray-300 px-1 py-1 text-[13px] font-normal text-gray-900" /></label>
            <label className={lab}>Minutes<input type="number" min={1} value={f.minutes} onChange={e => setF(x => ({ ...x, minutes: e.target.value }))} className="mt-px w-full rounded border border-gray-300 px-1 py-1 text-[13px] font-normal text-gray-900" /></label>
          </div>
          {f.frequency !== 'monthly'
            ? <div><span className={lab}>Days{f.frequency === 'daily' ? ' (none ticked: every day)' : ''}</span><div className="mt-0.5 flex gap-1">{DAYS.map(([k, l]) => <button key={k} type="button" onClick={() => setF(x => ({ ...x, days: x.days.includes(k) ? x.days.filter(d => d !== k) : [...x.days, k] }))} className={`flex-1 rounded py-1 text-[11px] font-bold ${f.days.includes(k) ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{l}</button>)}</div></div>
            : <label className={lab}>Day of the month<input type="number" min={1} max={31} value={f.month_day} onChange={e => setF(x => ({ ...x, month_day: e.target.value }))} className="mt-px w-24 rounded border border-gray-300 px-1 py-1 text-[13px] font-normal text-gray-900" /></label>}
        </>}
        <label className={lab}>Who does it
          <select value={person ? 'person' : f.assignment} onChange={e => setF(x => ({ ...x, assignment: e.target.value === 'person' ? `person:${ACTIVE_STAFF[0]}` : e.target.value }))} className="mt-px w-full rounded border border-gray-300 px-1 py-1 text-[13px] font-normal text-gray-900">
            {ASSIGNMENTS.filter(a => a.key !== 'all').map(a => <option key={a.key} value={a.key}>{a.label}</option>)}
          </select></label>
        {person && <label className={lab}>Which person<select value={person} onChange={e => setF(x => ({ ...x, assignment: `person:${e.target.value}` }))} className="mt-px w-full rounded border border-gray-300 px-1 py-1 text-[13px] font-normal text-gray-900">{ACTIVE_STAFF.map(n => <option key={n} value={n}>{staffLabel(n)}</option>)}</select></label>}
        {!recurring && <p className="text-[11px] text-gray-500">This is a {task.law_type === 'flag' ? 'fix task' : 'weekly task'}: the app works out when it is due, so only who does it can be set here.</p>}
        <p className="text-[10px] text-gray-400">The points and the wording are changed with ✎ Edit on the Card page.</p>
        <div className="flex gap-2"><button type="button" onClick={() => void save()} className="flex-1 rounded-xl bg-green-600 py-2 text-sm font-bold text-white">Save</button><button type="button" onClick={onClose} className="rounded-xl bg-gray-100 px-4 py-2 text-sm font-bold text-gray-700">Cancel</button></div>
      </div>
    </div>
  )
}

// "Move one here": choose an existing rule or task to move onto an empty page. Items on the catch-all Team page come first.
function MoveHereSheet({ page, data, onClose, onChanged }: { page: string; data: Data; onClose: () => void; onChanged: () => void }) {
  const [q, setQ] = useState('')
  const all = [...data.rules.map(x => ({ x, r: true })), ...data.tasks.map(x => ({ x, r: false }))].map(({ x, r }) => ({ x, r, cur: data.pages?.[x.id] ?? pageOfLaw(x.category, x.sub) ?? 'Team' })).filter(i => i.cur !== page)
  const ql = q.trim().toLowerCase()
  const list = all.filter(i => !ql || `${t(i.x.text)} ${nameOf(i.x)} ${i.cur}`.toLowerCase().includes(ql)).sort((a, b) => Number(b.cur === 'Team') - Number(a.cur === 'Team')).slice(0, 80)
  const go = async (id: number, x: Law) => { const auto = pageOfLaw(x.category, x.sub) ?? 'Team'; if (await patch({ action: 'page', law: id, page: page === auto ? '' : page })) { onChanged(); onClose() } }
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Move one here" className="mx-auto flex max-h-[85vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="border-b border-gray-200 px-3 py-2"><p className="text-[11px] font-bold uppercase text-gray-500">Move to {page}</p>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search rules and tasks" className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-[13px]" /></div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.map(({ x, r, cur }) => (
            <button key={x.id} type="button" onClick={() => void go(x.id, x)} className="flex w-full items-start gap-2 border-b border-gray-100 px-3 py-1.5 text-left">
              <span className={`mt-px shrink-0 rounded px-1 text-[9px] font-extrabold leading-[12px] ${r ? 'bg-blue-100 text-blue-800' : 'bg-green-100 text-green-800'}`}>{r ? 'R' : 'T'}</span>
              <span className="min-w-0 flex-1"><span className="line-clamp-2 text-[12px] leading-snug">{r ? t(x.text) : nameOf(x)}</span><span className="block text-[10px] text-gray-500">now on {cur}</span></span>
            </button>))}
          {list.length === 0 && <p className="px-3 py-3 text-[13px] text-gray-500">Nothing matches.</p>}
        </div>
        <div className="p-2"><button type="button" onClick={onClose} className="w-full rounded-xl bg-gray-100 py-1.5 text-sm font-bold text-gray-700">Close</button></div>
      </div>
    </div>
  )
}
