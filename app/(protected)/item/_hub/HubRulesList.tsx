'use client'
import { useMemo } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { dash, how, useJson } from './HubListKit'
import { LAW_AREAS } from '@/lib/lawAreas'
import type { HubCtx } from './useHubState'

// The Rules group as one list: a row per page with what it is and a count, so a row says something before it is opened. Tap a row to open that page.
type R = { key: string; label: string; icon: string; about: string; n: number | null; unit: string; tab: string }
const COLS: Record<string, EngineCol<R>> = {
  n: { label: 'Count', w: 44, tip: 'How many there are', render: r => (r.n != null ? <span className={`font-semibold ${r.key === 'drafts' && r.n > 0 ? 'text-orange-600' : 'text-gray-900'}`}>{r.n}</span> : dash), sort: r => r.n },
  unit: { align: 'left', label: 'Of', w: 84, tip: 'What the count is of', render: r => <span className="block truncate text-gray-600">{r.n != null ? r.unit : '—'}</span> },
  about: { align: 'left', label: 'What it is', w: 260, tip: 'What the page is for', render: r => <span className="block truncate text-gray-700">{r.about}</span> },
}
const PAGES: EnginePage[] = [
  { title: 'The rule book', line: 'Tap a row to open it.', keys: ['n', 'unit'], how: [how('Count', 'How many there are: tasks and rules, drafts to approve, question groups.')] },
  { title: 'What each is for', line: 'In a few words.', keys: ['about'], how: [] },
]
const CHIPS: EngineChip<R>[] = [
  { key: 'drafts', kind: 'flag', label: 'To approve', test: r => r.key === 'drafts' && (r.n ?? 0) > 0, fix: { title: 'Drafts waiting', line: 'Tasks and rules written and waiting for the owner.', keys: ['n', 'unit'], how: [] } },
]

export default function HubRulesList({ h }: { h: HubCtx }) {
  const { data } = useJson<{ staffLaws?: number; allLaws?: number; drafts?: number; groups?: number }>('/api/rules-list', {})
  const rows: R[] = useMemo(() => [
    { key: 'question_groups', label: 'Question groups', icon: '🧩', about: 'The questions staff answer at opening, closing and during the day', n: data?.groups ?? null, unit: 'groups', tab: 'm:question_groups' },
    { key: 'drafts', label: 'Drafts to approve', icon: '📜', about: 'Tasks and rules written and waiting for approval', n: data?.drafts ?? null, unit: 'drafts', tab: 'm:drafts' },
    { key: 'law_search', label: 'Search tasks and rules', icon: '🔎', about: 'Find any task or rule by a word or its code', n: data?.allLaws ?? null, unit: 'live tasks and rules', tab: 'm:law_search' },
    { key: 'tasks', label: 'Tasks and notices', icon: '📣', about: 'Notices and tasks sent to staff', n: null, unit: '', tab: 'tasks' },
    { key: 'guide', label: 'Owner guide', icon: '🧭', about: 'How the app works, for the owner', n: null, unit: '', tab: 'guide' },
    { key: 'app_info', label: 'App info', icon: 'ℹ️', about: 'Version and facts about the app', n: null, unit: '', tab: 'm:app_info' },
  ], [data])
  return (
    <ListEngine<R> lawsArea={LAW_AREAS.map(a => a.key).join(',')} lawsTitle="All" persistKey="rules" rows={rows} rowKey={r => r.key} leftHeader="Page" leftWidth={140} chipsOneLine searchText={r => `${r.label} ${r.about}`}
      leftCell={r => <span className="min-w-0 truncate pl-2 pr-1 font-semibold text-blue-700"><span aria-hidden="true" className="mr-1">{r.icon}</span>{r.label}</span>} cols={COLS} pages={PAGES} chips={CHIPS}
      onRowClick={r => h.setShop({ tab: r.tab as never })} edgeClass={r => (r.key === 'drafts' && (r.n ?? 0) > 0 ? 'border-l-orange-400' : 'border-l-transparent')} emptyText="Nothing to show." />
  )
}
