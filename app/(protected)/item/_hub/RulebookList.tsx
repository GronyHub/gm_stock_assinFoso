'use client'
import { useEffect, useState, type ReactNode } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage, type SortOption } from './ListEngine'
import { openTaskCard } from '@/components/TaskTile'
import { pageOfLaw } from '@/lib/taskPage'
import { isManagerName } from '@/lib/signers'

// The rulebook as a table (15 Dec 2026), in the same layout as the Tasks list. Rules and tasks are kept apart:
//  - mode 'rules': only the Rules (law type standing) and the Rules checked by the app (law type app). A rule is kept or broken, never done:
//    no times, no Done column. This is the Rules page on the bottom bar.
//  - mode 'tasks': only the set tasks (law types recurring, flag, target): every task that comes round on a schedule, for the owner and Joe
//    to check and change. This is "All set tasks" on the Tasks page; the day's own tasks are on Tasks itself.
// person: only what that person is answerable for (a managers-only item for the managers).
type Law = { id: number; title: string | null; text: string; category: string | null; subcategory: string | null; law_type: string | null; points: number | null; audience: string | null; assignment: string | null; status?: string | null
  dos: string | null; donts: string | null; frequency: string | null; days: string | null; law_time: string | null; minutes: number | null; quiz_n?: number }
type Row = { key: string; id: number; title: string; text: string; page: string; kind: string; pts: number | null; who: string; when: string; mins?: number; dos: string; donts: string; quiz: number; card: string }
const RULE_TYPES = ['standing', 'app'], TASK_TYPES = ['recurring', 'flag', 'target']
const KIND: Record<string, string> = { standing: 'Rule', app: 'Checked by app', recurring: 'Task', flag: 'Fix task', target: 'Weekly task' }
const dash = <span className="text-gray-300">—</span>
const t = (s: string | null | undefined) => String(s ?? '').replace(/\s+/g, ' ').trim()
const whoOf = (l: Law) => (l.audience === 'managers' ? 'Managers' : t(l.assignment) && !/^(all|everyone|any)$/i.test(t(l.assignment)) ? t(l.assignment).replace(/^./, c => c.toUpperCase()) : 'Everyone')
const whenOf = (l: Law) => [t(l.law_time).slice(0, 5), t(l.frequency), t(l.days)].filter(Boolean).join(' · ')

export default function RulebookList({ mode, person, boss, tools }: { mode: 'rules' | 'tasks'; person?: string; boss: boolean; tools?: ReactNode }) {
  const [laws, setLaws] = useState<Law[] | null>(null)
  useEffect(() => { fetch('/api/page-laws', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setLaws(((Array.isArray(j) ? j : j?.data) ?? []) as Law[])).catch(() => setLaws([])) }, [])
  const types = mode === 'rules' ? RULE_TYPES : TASK_TYPES
  const forPerson = (l: Law) => {
    if (!person) return true
    if (l.audience === 'managers') return isManagerName(person) || person === 'grony'
    const a = t(l.assignment).toLowerCase()
    return !a || /^(all|everyone|any|staff|opener|closer)$/.test(a) || a.includes(person) || (a.includes('manager') && (isManagerName(person) || person === 'grony'))
  }
  const rows: Row[] = (laws ?? []).filter(l => (!l.status || l.status === 'live') && types.includes(String(l.law_type)) && forPerson(l)).map(l => ({
    key: String(l.id), id: l.id, title: t(l.text) || t(l.title), text: t(l.text), page: pageOfLaw(l.category, l.subcategory) ?? 'Team',
    kind: KIND[String(l.law_type)] ?? 'Rule', pts: l.points, who: whoOf(l), when: whenOf(l), mins: l.minutes ?? undefined, dos: t(l.dos), donts: t(l.donts), quiz: Number(l.quiz_n ?? 0), card: `/laws?law=${l.id}&embed=1`,
  }))
  const COLS: Record<string, EngineCol<Row>> = {
    page: { align: 'left', label: 'Page', w: 80, tip: 'The page it belongs to', render: r => <span className="block truncate text-gray-800">{r.page}</span>, sort: r => r.page },
    kind: { align: 'left', label: mode === 'rules' ? 'Checked by' : 'Kind', w: 76, tip: mode === 'rules' ? 'Who checks it is kept: staff and supervisors, or the app itself' : 'Task on a schedule, fix task, or weekly task', render: r => <span className="block truncate text-gray-600">{mode === 'rules' ? (r.kind === 'Checked by app' ? 'App' : 'Staff') : r.kind}</span>, sort: r => r.kind },
    pts: { label: 'Pts', w: 30, tip: 'Penalty points if it is broken or missed', render: r => (r.pts ? <span className="font-bold text-red-600">{r.pts}</span> : dash), sort: r => r.pts ?? 0 },
    who: { align: 'left', label: 'Who', w: 64, tip: 'Who it is for', render: r => <span className="block truncate text-indigo-800">{r.who}</span>, sort: r => r.who },
    when: { align: 'left', label: 'When', w: 96, tip: 'Time and how often', render: r => (r.when ? <span className="block truncate text-gray-800">{r.when}</span> : dash), sort: r => r.when },
    mins: { label: 'Takes', w: 38, tip: 'Minutes it takes', render: r => (r.mins ? <span className="text-gray-600">{r.mins}m</span> : dash) },
    text: { align: 'left', label: 'What it says', w: 260, tip: 'The rule in full', render: r => <span className="block truncate text-gray-700">{r.text}</span> },
    dos: { align: 'left', label: 'Do', w: 200, tip: 'What to do', render: r => (r.dos ? <span className="block truncate text-green-800">{r.dos}</span> : dash) },
    donts: { align: 'left', label: "Don't", w: 200, tip: 'What not to do', render: r => (r.donts ? <span className="block truncate text-red-700">{r.donts}</span> : dash) },
    quiz: { label: 'Quiz', w: 34, tip: 'Quiz questions on it', render: r => (r.quiz ? <span className="text-gray-700">{r.quiz}</span> : dash) },
    card: { label: 'Card', w: 36, tip: 'Its card: what, how, why, the video', render: r => <a href={r.card} onClick={e => { e.stopPropagation(); if (openTaskCard(r.card)) e.preventDefault() }} className="font-bold text-blue-700">ⓘ</a> },
    edit: { label: 'Edit', w: 34, tip: 'Change it (owner and Joe)', render: r => (boss ? <a href={`/laws?law=${r.id}`} onClick={e => e.stopPropagation()} className="font-bold text-blue-700">✎</a> : dash) },
  }
  const page = (title: string, line: string, keys: string[], wide = false): EnginePage => ({ title, line, keys, how: [], wide })
  const pages = mode === 'rules'
    ? [page('Rule', 'The page it belongs to, who checks it, the points if broken.', ['page', 'kind', 'pts', 'who']), page('Do and don\'t', 'What to do and what not to do.', ['dos', 'donts'], true), page('Card', 'Its card, the quiz and (owner and Joe) change it.', ['card', 'quiz', ...(boss ? ['edit'] : [])])]
    : [page('When', 'When it comes round, the page, the kind and the points if missed.', ['when', 'page', 'kind', 'pts']), page('Who', 'Who does it and how long it takes.', ['who', 'mins']), page('Card', 'Its card and (owner and Joe) change it.', ['card', ...(boss ? ['edit'] : [])])]
  const uniq = (f: (r: Row) => string) => Array.from(new Set(rows.map(f).filter(Boolean))).sort()
  const chips: EngineChip<Row>[] = [
    ...uniq(r => r.page).map(p => ({ key: `p:${p}`, label: p, level: 'page', kind: 'info' as const, test: (r: Row) => r.page === p })),
    ...uniq(r => r.kind).map(k => ({ key: `k:${k}`, label: mode === 'rules' ? (k === 'Checked by app' ? 'App checks' : 'Staff check') : k, level: 'kind', kind: 'info' as const, test: (r: Row) => r.kind === k })),
    ...(person ? [] : uniq(r => r.who).map(w => ({ key: `w:${w}`, label: w, level: 'who', kind: 'info' as const, test: (r: Row) => r.who === w }))),
  ]
  const SORTS: SortOption[] = [
    { id: 'page', label: 'Page', hint: 'A to Z', key: 'page', dir: 1 },
    { id: 'pts', label: 'Points', hint: 'most first', key: 'pts', dir: -1 },
    ...(mode === 'tasks' ? [{ id: 'when', label: 'When', hint: 'earliest first', key: 'when', dir: 1 as const }] : []),
    { id: 'name', label: mode === 'rules' ? 'Rule' : 'Task', hint: 'A to Z', key: '__left', dir: 1 },
  ]
  const pk = `rb-${mode}${person ? '-p' : ''}`
  if (laws === null) return <p className="px-2 py-3 text-[13px] text-gray-400">Loading…</p>
  return (
    <ListEngine<Row> searchToggle chipsSlotId={`${pk}-chips`} titleExtra={<><span id={`${pk}-chips`} className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]" />{tools}</>} noFlagsColumn noLawsPage chips={chips} chipsOneLine
      levelLabels={{ page: 'PAGE', kind: mode === 'rules' ? 'CHECKED BY' : 'KIND', who: 'WHO' }} sortOptions={SORTS} rows={rows} rowKey={r => r.key} persistKey={pk}
      leftHeader={mode === 'rules' ? 'Rule' : 'Task'} leftWidth={210} leftSort={r => r.title.toLowerCase()} searchText={r => `${r.title} ${r.text} ${r.page} ${r.kind} ${r.who} ${r.dos} ${r.donts}`}
      // The whole rule, wrapped over as many lines as it needs (15 Dec 2026: the separate "What it says" column only repeated it).
      leftCell={r => <span className="block min-w-0 whitespace-normal break-words py-0.5 pl-1.5 pr-1 text-[11px] leading-[13px] text-gray-900">{r.title}</span>}
      rowHeight={r => 6 + 13 * Math.max(1, Math.ceil(r.title.length / 34))} cols={COLS} pages={pages} onRowClick={r => { if (!openTaskCard(r.card)) window.location.href = r.card }}
      emptyText={mode === 'rules' ? 'No rules here.' : 'No set tasks here.'} />
  )
}
