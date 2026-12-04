'use client'
import { useMemo, useState } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { dash, how, useJson } from './HubListKit'
import { LawTraining } from './TrainingRecords'
import HubLawsInline from './HubLawsInline'
import { LAW_AREAS, lawInArea } from '@/lib/lawAreas'
import { LAW_TYPES } from '@/lib/lawCategories'

// A page's laws as a compact list: a row per law with its type, when, who, the points, and how it went in the last 30 days. Tap a law to read it (its dos and don'ts) or to open the full law page to edit it or record a violation.
type Law = { id: number; text: string; title?: string | null; category: string | null; subcategory: string | null; law_type: string; days: string | null; law_time: string | null; frequency: string | null; dos: string | null; donts: string | null; assignment?: string; points?: number; status?: string; code?: string | null }
type Rec = { done: { law_id: number | null }[]; missed: { law_id?: number | null }[]; points: { law_id: number | null; points: number }[] }
type Row = { id: number; title: string; text: string; type: string; typeLabel: string; when: string; who: string; pts: number; done: number; missed: number; viol: number; dos: string; donts: string; sub: string }
const typeLabel = (k: string) => LAW_TYPES.find(t => t.key === k)?.label ?? k
const short = (k: string) => ({ recurring: 'Task', standing: 'Rule', app: 'App', flag: 'Flag', target: 'Target' } as Record<string, string>)[k] ?? k
const firstSentence = (t: string) => { const one = t.replace(/\s+/g, ' ').trim(); const m = one.match(/^(.{15,90}?)[.:!?](\s|$)/); return m ? m[1] : one.slice(0, 80) }
const whoOf = (a?: string) => (!a || a === 'all' ? 'All' : a === 'managers' ? 'Mgrs' : a.charAt(0).toUpperCase() + a.slice(1))
const COLS: Record<string, EngineCol<Row>> = {
  type: { align: 'left', label: 'Type', w: 44, tip: 'Task (done on a schedule), Rule (always applies), App (the app checks it), Flag, Target (weekly)', render: r => <span className={r.type === 'recurring' ? 'font-semibold text-indigo-700' : r.type === 'flag' || r.type === 'target' ? 'font-semibold text-amber-700' : 'text-gray-600'}>{short(r.type)}</span>, sort: r => r.type },
  when: { align: 'left', label: 'When', w: 130, tip: 'The days and time it applies', render: r => <span className="block truncate text-gray-700">{r.when || '—'}</span> },
  who: { align: 'left', label: 'Who', w: 44, tip: 'Who it is for', render: r => <span className="text-gray-700">{r.who}</span> },
  pts: { label: 'Pts', w: 30, tip: 'Penalty points if it is broken', render: r => (r.pts ? <span className="font-semibold text-red-600">{r.pts}</span> : dash), sort: r => r.pts },
  done: { label: 'Done', w: 40, tip: 'Times done in the last 30 days', render: r => (r.done ? <span className="font-semibold text-green-700">{r.done}</span> : dash), sort: r => r.done },
  missed: { label: 'Not done', w: 46, tip: 'Times missed in the last 30 days', render: r => (r.missed ? <span className="font-bold text-orange-600">{r.missed}</span> : dash), sort: r => r.missed },
  viol: { label: 'Viol.', w: 38, tip: 'Violations recorded in the last 30 days', render: r => (r.viol ? <span className="font-bold text-red-600">{r.viol}</span> : dash), sort: r => r.viol },
  dos: { align: 'left', label: 'Do', w: 200, tip: 'What to do', render: r => <span className="block truncate text-gray-700">{r.dos.replace(/\n+/g, ' · ') || '—'}</span> },
  donts: { align: 'left', label: "Don't", w: 200, tip: 'What not to do', render: r => <span className="block truncate text-gray-700">{r.donts.replace(/\n+/g, ' · ') || '—'}</span> },
  sub: { align: 'left', label: 'Topic', w: 110, tip: 'The topic the law belongs to', render: r => <span className="block truncate text-gray-600">{r.sub || '—'}</span> },
}
const PAGES: EnginePage[] = [
  { title: 'The laws', line: 'Tap a law to read it.', keys: ['type', 'when', 'who', 'pts'], how: [how('Type', 'Task (done on a schedule), Rule (always applies), App (the app checks it), Flag, Target (a weekly number).'), how('When', 'The days and time it applies.'), how('Who', 'All staff, the managers, or one person.'), how('Pts', 'Penalty points if it is broken.')] },
  { title: 'How it went', line: 'The last 30 days.', keys: ['done', 'missed', 'viol'], how: [how('Done', 'Times it was done.'), how('Not done', 'Times it was missed.'), how('Viol.', 'Violations recorded.')] },
  { title: 'What to do', line: 'Do and Don\'t, and its topic.', keys: ['dos', 'donts', 'sub'], how: [how('Do, Don\'t', 'What to do and what not to do.')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const CHIPS: EngineChip<Row>[] = [
  { key: 'missed', kind: 'flag', label: 'Not done', test: r => r.missed > 0, sort: { key: 'missed', dir: -1 }, fix: fix('Laws not done', 'Most missed first.', ['missed', 'done', 'pts']) },
  { key: 'viol', kind: 'flag', label: 'Violations', test: r => r.viol > 0, sort: { key: 'viol', dir: -1 }, fix: fix('Laws with violations', 'Most first.', ['viol', 'pts', 'who']) },
  { key: 'recurring', kind: 'info', label: 'Tasks', test: r => r.type === 'recurring', fix: fix('Recurring tasks', 'Done on a schedule.', ['when', 'who', 'done', 'missed']) },
  { key: 'standing', kind: 'info', label: 'Rules', test: r => r.type === 'standing', fix: fix('Standing rules', 'Always apply.', ['who', 'pts', 'viol']) },
  { key: 'app', kind: 'info', label: 'App', test: r => r.type === 'app' || r.type === 'flag', fix: fix('Checked by the app', 'The app raises a flag.', ['type', 'pts', 'viol']) },
  { key: 'target', kind: 'info', label: 'Weekly', test: r => r.type === 'target', fix: fix('Weekly targets', 'A number each week.', ['who', 'pts', 'viol']) },
]

export default function HubLawsList({ area }: { area: string }) {
  const mgrOk = true   // the training block hides itself for anyone but the owner and Joe
  const a = LAW_AREAS.find(x => x.key === area)
  const cats = Array.from(new Set((a?.match ?? []).map(m => m.cat)))
  const { data: laws, loading } = useJson<Law[]>(`/api/page-laws?cats=${encodeURIComponent(cats.join('|'))}`, [])
  const { data: rec } = useJson<Rec>(`/api/area-record?area=${encodeURIComponent(area)}&days=30`, { done: [], missed: [], points: [] })
  const [sel, setSel] = useState<Row | null>(null)
  const [full, setFull] = useState(false)
  const rows: Row[] = useMemo(() => (Array.isArray(laws) ? laws : []).filter(l => a && lawInArea(a, l) && l.status !== 'retired' && l.status !== 'draft').map(l => {
    const cnt = (xs: { law_id?: number | null }[] | undefined) => (xs ?? []).filter(x => x.law_id === l.id).length
    const when = [l.days ? l.days.split(',').map(d => d.trim().slice(0, 3)).join(' ') : '', l.law_time ?? '', l.frequency && l.frequency !== 'daily' ? l.frequency : ''].filter(Boolean).join(' · ')
    return { id: l.id, title: l.title || firstSentence(l.text), text: l.text, type: l.law_type, typeLabel: typeLabel(l.law_type), when, who: whoOf(l.assignment), pts: Number(l.points ?? 0), done: cnt(rec?.done), missed: cnt(rec?.missed), viol: (rec?.points ?? []).filter(x => x.law_id === l.id).length, dos: l.dos ?? '', donts: l.donts ?? '', sub: l.subcategory ?? '' }
  }), [laws, rec, a])
  return (
    <>
      <ListEngine<Row> persistKey={`laws-${area}`} rows={rows} rowKey={r => String(r.id)} leftHeader="Law" leftWidth={170} chipsOneLine searchText={r => `${r.title} ${r.text} ${r.sub}`}
        leftCell={r => <span className="min-w-0 truncate pl-2 pr-1 font-semibold text-gray-900">{r.title}</span>} cols={COLS} pages={PAGES} chips={CHIPS} onRowClick={setSel}
        edgeClass={r => (r.viol > 0 ? 'border-l-red-400' : r.missed > 0 ? 'border-l-orange-400' : 'border-l-transparent')}
        titleExtra={<button type="button" onClick={() => setFull(true)} className="chip-sm shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#14213D]">Full page</button>}
        emptyText={loading ? 'Loading…' : 'No laws for this page yet.'} />
      {sel && (
        <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={() => setSel(null)}>
          <div className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="mb-2 flex items-start justify-between gap-2"><p className="text-[15px] font-bold text-gray-900">{sel.title}</p><button type="button" onClick={() => setSel(null)} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button></div>
            <p className="text-[12px] font-bold uppercase text-gray-500">{sel.typeLabel}{sel.sub ? ` · ${sel.sub}` : ''}{sel.when ? ` · ${sel.when}` : ''}{sel.pts ? ` · ${sel.pts} pt${sel.pts === 1 ? '' : 's'}` : ''}</p>
            <p className="mt-1 whitespace-pre-line text-[13px] text-gray-800">{sel.text}</p>
            {sel.dos && <><p className="mt-2 text-[11px] font-bold uppercase text-green-700">Do</p><p className="whitespace-pre-line text-[13px] text-gray-800">{sel.dos}</p></>}
            {sel.donts && <><p className="mt-2 text-[11px] font-bold uppercase text-red-700">Do not</p><p className="whitespace-pre-line text-[13px] text-gray-800">{sel.donts}</p></>}
            <p className="mt-2 text-[12px] text-gray-500">Last 30 days: {sel.done} done, {sel.missed} not done, {sel.viol} violation{sel.viol === 1 ? '' : 's'}.</p>
            {mgrOk && <LawTraining lawId={sel.id} title={sel.title} />}
            <button type="button" onClick={() => { setSel(null); setFull(true) }} className="mt-3 w-full rounded-xl bg-gray-100 py-2.5 text-[14px] font-semibold text-blue-700">Open the full page: edit it or record a violation</button>
          </div>
        </div>
      )}
      {full && (
        <div className="fixed inset-0 z-[90] flex flex-col bg-white">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2"><p className="text-[15px] font-bold text-[#14213D]">📜 {a?.label} laws</p><button type="button" onClick={() => setFull(false)} className="rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-bold text-gray-700">Close</button></div>
          <div className="min-h-0 flex-1 overflow-y-auto"><HubLawsInline area={area} /></div>
        </div>
      )}
    </>
  )
}
