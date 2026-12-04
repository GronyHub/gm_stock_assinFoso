'use client'
import { useMemo } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { dShort, dash, how, useJson } from './HubListKit'
import type { HubCtx } from './useHubState'

// A Manage group as one list (Adverts, or Shop checks): a row per page (how its tasks went in the last 30 days) and two coverage rows (items with an audio advert, items with a photo). Tap a row to open that channel's page.
type R = { key: string; label: string; icon: string; kind: 'channel' | 'coverage'; laws: number; tiles: number; done: number; notDone: number; lastDone: string | null; lastBy: string | null; have: number | null; total: number | null }
const nm = (s: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '')
const pct = (r: R) => (r.total ? Math.round(((r.total - (r.have ?? 0)) / r.total) * 100) : 0)
const COLS: Record<string, EngineCol<R>> = {
  tiles: { label: 'Tasks', w: 46, tip: 'Daily and weekly tasks set for this channel', render: r => (r.kind === 'channel' ? (r.tiles ? <span className="text-gray-800">{r.tiles}</span> : <span className="font-bold text-red-600">0</span>) : null), sort: r => (r.kind === 'channel' ? r.tiles : null) },
  done: { label: 'Done', w: 46, tip: 'Times a task was done in the last 30 days', render: r => (r.kind === 'channel' ? (r.done ? <span className="font-semibold text-green-700">{r.done}</span> : r.tiles ? <span className="font-bold text-red-600">0</span> : dash) : null), sort: r => (r.kind === 'channel' ? r.done : null) },
  notDone: { label: 'Not done', w: 58, tip: 'Times a task was marked not done in the last 30 days', render: r => (r.kind === 'channel' ? (r.notDone ? <span className="font-bold text-orange-600">{r.notDone}</span> : dash) : null), sort: r => (r.kind === 'channel' ? r.notDone : null) },
  last: { label: 'Last done', w: 62, tip: 'The latest time a task of this channel was done', render: r => (r.kind === 'channel' ? (r.lastDone ? <span className="text-gray-800">{dShort(r.lastDone)}</span> : dash) : null), sort: r => (r.kind === 'channel' ? r.lastDone : null) },
  by: { align: 'left', label: 'By', w: 62, tip: 'Who did it last', render: r => (r.lastBy ? <span className="text-gray-700">{nm(r.lastBy)}</span> : dash) },
  laws: { label: 'Laws', w: 46, tip: 'Live laws for this channel', render: r => (r.kind === 'channel' ? (r.laws ? <span className="text-gray-800">{r.laws}</span> : <span className="font-bold text-red-600">0</span>) : null), sort: r => (r.kind === 'channel' ? r.laws : null) },
  have: { label: 'Have', w: 50, tip: 'Items that have it', render: r => (r.have != null ? <span className="font-semibold text-green-700">{r.have}</span> : null), sort: r => r.have },
  total: { label: 'Of', w: 50, tip: 'Items that should have it', render: r => (r.total != null ? <span className="text-gray-800">{r.total}</span> : null), sort: r => r.total },
  missing: { label: 'Missing', w: 58, tip: 'Share of items without it', render: r => (r.total ? <span className={`font-bold ${pct(r) > 50 ? 'text-red-600' : pct(r) > 0 ? 'text-orange-600' : 'text-green-700'}`}>{pct(r)}%</span> : null), sort: r => (r.total ? pct(r) : null) },
}
const PAGES: EnginePage[] = [
  { title: 'How is each channel doing?', line: 'The last 30 days. Tap a row to open it.', keys: ['tiles', 'done', 'notDone', 'last'], how: [how('Tasks', 'Daily and weekly tasks set for the channel. Red 0 means nothing is set.'), how('Done, Not done', 'Times in the last 30 days.'), how('Last done', 'The latest time a task of the channel was done.')] },
  { title: 'The rules and who', line: 'Live laws and who did the last task.', keys: ['laws', 'by'], how: [how('Laws', 'Live laws for the channel. Red 0 means it has no law yet.'), how('By', 'Who did the last task.')] },
  { title: 'What is missing?', line: 'Items with an audio advert, items with a photo.', keys: ['have', 'total', 'missing'], how: [how('Have, Of', 'Items that have it, out of those that should.'), how('Missing', 'Share without it. Red over half.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const CHIPS: EngineChip<R>[] = [
  { key: 'idle', kind: 'flag', label: 'Nothing done', test: r => r.kind === 'channel' && r.tiles > 0 && r.done === 0, fix: fix('Nothing done in 30 days', 'These channels have tasks but none was done.', ['tiles', 'done', 'last']) },
  { key: 'notdone', kind: 'flag', label: 'Not done', test: r => r.kind === 'channel' && r.notDone > 0, sort: { key: 'notDone', dir: -1 }, fix: fix('Tasks marked not done', 'Most first.', ['notDone', 'done', 'last']) },
  { key: 'nolaw', kind: 'flag', label: 'No laws', test: r => r.kind === 'channel' && r.laws === 0, fix: fix('Channels with no law', 'Add a law so the channel has a rule.', ['laws', 'tiles']) },
  { key: 'missing', kind: 'flag', label: 'Missing', test: r => r.kind === 'coverage' && pct(r) > 0, sort: { key: 'missing', dir: -1 }, fix: fix('Items still without', 'Most missing first.', ['have', 'total', 'missing']) },
]

export default function HubAdvertsList({ h, group = 'adverts' }: { h: HubCtx; group?: 'adverts' | 'shop' }) {
  const { data, loading } = useJson<{ rows: R[] }>(`/api/adverts-list?group=${group}`, { rows: [] })
  const rows = useMemo(() => data?.rows ?? [], [data])
  return (
    <ListEngine<R> lawsArea={group === 'shop' ? 'clean,display,equipment,service,security' : 'adverts'} lawsTitle={group === 'shop' ? 'Shop checks' : undefined} persistKey={group} rows={rows} rowKey={r => r.key} leftHeader={group === 'shop' ? 'Check' : 'Channel'} leftWidth={128} chipsOneLine searchText={r => r.label}
      leftCell={r => <span className="min-w-0 truncate pl-2 pr-1 font-semibold text-blue-700"><span aria-hidden="true" className="mr-1">{r.icon}</span>{r.label}</span>} cols={COLS} pages={group === 'shop' ? PAGES.slice(0, 2) : PAGES} chips={group === 'shop' ? CHIPS.filter(c => c.key !== 'missing') : CHIPS}
      onRowClick={r => h.setShop({ tab: `m:${r.key}` as never })}
      edgeClass={r => (r.kind === 'channel' ? (r.tiles > 0 && r.done === 0 ? 'border-l-red-400' : r.notDone > 0 ? 'border-l-orange-400' : 'border-l-transparent') : pct(r) > 50 ? 'border-l-red-400' : 'border-l-transparent')}
      emptyText={loading ? 'Loading…' : 'Nothing to show.'} />
  )
}
