'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { dash, dropJson, how, useJson } from './HubListKit'
import dynamic from 'next/dynamic'
import { useSession } from 'next-auth/react'
import { isOwnerLevel } from '@/lib/roles'
import { parseViolations } from '@/lib/lawViolations'
import { whyFor } from '@/lib/lawWhy'
import { tiersText } from '@/lib/penaltyRules'
import { hasTraining } from '../../laws/CategoryTraining'
import type { FullLaw } from '../../laws/LawsClient'
import { LawTraining } from './TrainingRecords'
import TaskRuleCard from './TaskRuleCard'
import { peekPendingLaw, clearPendingLaw } from '@/lib/pendingLaw'
const LawEditor = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.LawEditor })), { ssr: false, loading: () => <p className="p-6 text-center text-sm text-gray-400">Loading…</p> })
const LawLogViolation = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.LawLogViolation })), { ssr: false, loading: () => <p className="p-6 text-center text-sm text-gray-400">Loading…</p> })
const LawQuizSheet = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.LawQuizSheet })), { ssr: false, loading: () => <p className="p-6 text-center text-sm text-gray-400">Loading…</p> })
const LawWhy = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.LawWhy })), { ssr: false, loading: () => null })
const LawGroupSelect = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.LawGroupSelect })), { ssr: false, loading: () => null })
const LawFlagGuide = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.LawFlagGuide })), { ssr: false, loading: () => null })
const AreaMedia = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.AreaMedia })), { ssr: false, loading: () => <p className="p-6 text-center text-sm text-gray-400">Loading…</p> })
import { LAW_AREAS, lawInArea } from '@/lib/lawAreas'
import { AREA_CONFIG } from '@/lib/areaPages'
import { dShort } from './HubListKit'
import { scheduleText } from '@/lib/lawCategories'
import { LAW_TYPES } from '@/lib/lawCategories'

// A page's laws as a compact list: a row per law with its type, when, who, the points, and how it went in the last 30 days. Tap a law to read it (its dos and don'ts) or to open the full law page to edit it or record a violation.
type Law = FullLaw
type Rec = { done: { law_id: number | null; title?: string; day: string; recorded_by: string }[]; missed: { law_id?: number | null; day: string; title?: string; owner: string | null; reason: string | null }[]; points: { law_id: number | null; day: string; staff: string; points: number; reason: string }[] }
type Row = { id: number; title: string; text: string; type: string; typeLabel: string; when: string; who: string; pts: number; done: number; missed: number; viol: number; dos: string; donts: string; sub: string; draft: boolean; last: string; broken: string; why: string; records: string; trainedWho: string; open: number | null; flagKey: string; flagLinked?: boolean; other?: boolean; kind?: 'law' | 'channel' | 'coverage' | 'item'; rid?: string; ckey?: string; icon?: string; tiles?: number; lastDone?: string | null; lastBy?: string | null; lawsN?: number; have?: number | null; total?: number | null; fileUrl?: string | null; photo?: boolean; audio?: boolean; topic: string; trained: number | null; staffN: number; law: Law }
const LEFT_W = 215
// A law is shown whole on its row, so the row is as tall as its text needs (the same height in the frozen and the scrolling columns).
const textLines = (t: string, w: number) => t.split('\n').reduce((n, ln) => n + Math.max(1, Math.ceil(ln.length * 5.6 / Math.max(60, w - 14))), 0)
const TEXT_COLS: Record<string, (r: Row) => string> = { broken: r => r.broken, why: r => r.why, records: r => r.records, trainedWho: r => r.trainedWho }
const lawRowH = (r: Row, pageKeys: string[], pageW: number) => {
  const own = Math.ceil(((r.law?.code ? 7 : 0) + r.text.length) * 5.7 / (LEFT_W - 18))
  const page = Math.max(1, ...pageKeys.filter(k => TEXT_COLS[k]).map(k => textLines(TEXT_COLS[k](r), pageW || 145)))
  return Math.min(520, Math.max(26, Math.max(own, page) * 13 + 9))
}
const fmtDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const shortReason = (t: string) => t.replace(/\s*\((the law|the task|the rule):[^)]*\)/i, '').replace(/ on \d{4}-\d{2}-\d{2}/, '').trim()
const typeLabel = (k: string) => LAW_TYPES.find(t => t.key === k)?.label ?? k
const short = (k: string) => ({ recurring: 'Task', standing: 'Rule', app: 'App', flag: 'Fix task', target: 'Target' } as Record<string, string>)[k] ?? k
const firstSentence = (t: string) => { const one = t.replace(/\s+/g, ' ').trim(); const m = one.match(/^(.{15,90}?)[.:!?](\s|$)/); return m ? m[1] : one.slice(0, 80) }
const whoOf = (a?: string) => (!a || a === 'all' ? 'All' : a === 'managers' ? 'Mgrs' : a.charAt(0).toUpperCase() + a.slice(1))
const COLS: Record<string, EngineCol<Row>> = {
  type: { align: 'left', label: 'Type', w: 44, tip: 'Task (done on a schedule), Rule (always applies), App (the app checks it), Fix task, Target (weekly)', render: r => <span className={r.type === 'recurring' ? 'font-semibold text-indigo-700' : r.type === 'flag' || r.type === 'target' ? 'font-semibold text-amber-700' : 'text-gray-600'}>{short(r.type)}</span>, sort: r => r.type },
  when: { align: 'left', label: 'When', w: 130, tip: 'The days and time it applies', render: r => <span className="block truncate text-gray-700">{r.when || '—'}</span> },
  who: { align: 'left', label: 'Who', w: 44, tip: 'Who it is for', render: r => <span className="text-gray-700">{r.who}</span> },
  pts: { label: 'Pts', w: 30, tip: 'Penalty points if it is broken', render: r => (r.pts ? <span className="font-semibold text-red-600">{r.pts}</span> : dash), sort: r => r.pts },
  done: { label: 'Done', w: 40, tip: 'Times done in the last 30 days', render: r => (r.done ? <span className="font-semibold text-green-700">{r.done}</span> : dash), sort: r => r.done },
  missed: { label: 'Not done', w: 46, tip: 'Times missed in the last 30 days', render: r => (r.missed ? <span className="font-bold text-orange-600">{r.missed}</span> : dash), sort: r => r.missed },
  trained: { label: 'Trained', w: 52, tip: 'How many staff have been trained on this task or rule (a recorded training, or a quiz passed)', render: r => (r.trained == null ? dash : <span className={r.trained === 0 ? 'font-bold text-red-600' : r.trained < r.staffN ? 'font-semibold text-orange-600' : 'font-semibold text-green-700'}>{r.trained}/{r.staffN}</span>), sort: r => r.trained },
  broken: { align: 'left', label: 'If it is broken', w: 300, tip: 'What breaks this task or rule, the points, and who records it', render: r => <span className="block self-start whitespace-pre-line pt-[3px] text-[11px] leading-[13px] text-red-800">{r.broken || '—'}</span> },
  why: { align: 'left', label: 'Why it exists', w: 300, tip: 'Why the task or rule exists, what it solves and what happens if it is not done', render: r => <span className="block self-start whitespace-pre-line pt-[3px] text-[11px] leading-[13px] text-gray-800">{r.why || '—'}</span> },
  records: { align: 'left', label: 'Every record (30 days)', w: 300, tip: 'Every done, not done and violation record of this task or rule in the last 30 days', render: r => <span className="block self-start whitespace-pre-line pt-[3px] text-[11px] leading-[13px] text-gray-800">{r.records || '—'}</span> },
  trainedWho: { align: 'left', label: 'Trained', w: 300, tip: 'Who has been trained on this task or rule. Tap the task or rule to record a training', render: r => <span className="block self-start whitespace-pre-line pt-[3px] text-[11px] leading-[13px] text-gray-800">{r.trainedWho || '—'}</span> },
  open: { label: 'Open', w: 44, tip: 'Rows this fix task lists right now. Tap to open them', render: r => (r.open == null ? dash : r.open > 0 ? <button type="button" onClick={e => { e.stopPropagation(); window.postMessage({ type: 'open-flag', key: r.flagKey }, window.location.origin) }} className="font-bold text-red-600 underline">{r.open}</button> : <span className="font-semibold text-green-700">0</span>), sort: r => r.open },
  last: { align: 'left', label: 'Latest record', w: 260, tip: 'The latest record of this task or rule in the last 30 days: done, not done or a violation. Tap the task or rule for all of them', render: r => (r.last ? <span className="block truncate text-gray-800">{r.last}</span> : dash) },
  viol: { label: 'Viol.', w: 38, tip: 'Violations recorded in the last 30 days', render: r => (r.viol ? <span className="font-bold text-red-600">{r.viol}</span> : dash), sort: r => r.viol },
  dos: { align: 'left', label: 'Do', w: 200, tip: 'What to do', render: r => <span className="block truncate text-gray-700">{r.dos.replace(/\n+/g, ' · ') || '—'}</span> },
  donts: { align: 'left', label: "Don't", w: 200, tip: 'What not to do', render: r => <span className="block truncate text-gray-700">{r.donts.replace(/\n+/g, ' · ') || '—'}</span> },
  topic: { align: 'left', label: 'Topic', w: 96, tip: 'The topic (page) the task or rule belongs to', render: r => <span className="block truncate font-semibold text-indigo-700">{r.topic}</span>, sort: r => r.topic },
  sub: { align: 'left', label: 'Topic', w: 110, tip: 'The topic the task or rule belongs to', render: r => <span className="block truncate text-gray-600">{r.sub || '—'}</span> },
}
// The law columns are blank on a channel's own row, and the channel columns are blank on a law's row.
const isLaw = (r: Row) => !r.kind || r.kind === 'law'
const LAW_ONLY = ['type', 'when', 'who', 'pts', 'trained', 'broken', 'why', 'records', 'trainedWho', 'open', 'last', 'viol', 'dos', 'donts', 'topic', 'sub']
for (const k of LAW_ONLY) { const c = COLS[k], rd = c.render, so = c.sort; COLS[k] = { ...c, render: r => (isLaw(r) ? rd(r) : null), sort: so ? (r => (isLaw(r) ? so(r) : null)) : undefined } }
const pctMiss = (r: Row) => (r.total ? Math.round(((r.total - (r.have ?? 0)) / r.total) * 100) : 0)
const nmCap = (t: string | null | undefined) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '')
Object.assign(COLS, {
  tiles: { label: 'Tasks', w: 46, tip: 'Daily and weekly tasks set for this channel', render: (r: Row) => (r.kind === 'channel' ? (r.tiles ? <span className="text-gray-800">{r.tiles}</span> : <span className="font-bold text-red-600">0</span>) : null), sort: (r: Row) => (r.kind === 'channel' ? r.tiles ?? 0 : null) },
  lastDone: { label: 'Last done', w: 62, tip: 'The latest time a task of this channel was done', render: (r: Row) => (r.kind === 'channel' ? (r.lastDone ? <span className="text-gray-800">{dShort(r.lastDone)}</span> : dash) : null), sort: (r: Row) => (r.kind === 'channel' ? r.lastDone : null) },
  lastBy: { align: 'left', label: 'By', w: 62, tip: 'Who did it last', render: (r: Row) => (r.kind === 'channel' ? (r.lastBy ? <span className="text-gray-700">{nmCap(r.lastBy)}</span> : dash) : null) },
  lawsN: { label: 'Total', w: 46, tip: 'Live tasks and rules of this channel. Red 0 means it has no task or rule yet', render: (r: Row) => (r.kind === 'channel' ? (r.lawsN ? <span className="text-gray-800">{r.lawsN}</span> : <span className="font-bold text-red-600">0</span>) : null), sort: (r: Row) => (r.kind === 'channel' ? r.lawsN ?? 0 : null) },
  have: { label: 'Have', w: 50, tip: 'Items that have it', render: (r: Row) => (r.kind === 'coverage' ? <span className="font-semibold text-green-700">{r.have}</span> : null), sort: (r: Row) => (r.kind === 'coverage' ? r.have : null) },
  total: { label: 'Of', w: 50, tip: 'Items that should have it', render: (r: Row) => (r.kind === 'coverage' ? <span className="text-gray-800">{r.total}</span> : null), sort: (r: Row) => (r.kind === 'coverage' ? r.total : null) },
  missing: { label: 'Missing', w: 58, tip: 'Share of items without it', render: (r: Row) => (r.kind === 'coverage' && r.total ? <span className={`font-bold ${pctMiss(r) > 50 ? 'text-red-600' : pctMiss(r) > 0 ? 'text-orange-600' : 'text-green-700'}`}>{pctMiss(r)}%</span> : null), sort: (r: Row) => (r.kind === 'coverage' ? pctMiss(r) : null) },
  photo: { label: 'Photo', w: 58, tip: 'Does the item have a photo', render: (r: Row) => (r.kind === 'item' ? (r.photo ? <span className="font-semibold text-green-700">Photo</span> : <span className="font-bold text-red-600">None</span>) : null), sort: (r: Row) => (r.kind === 'item' ? (r.photo ? 1 : 0) : null) },
  audio: { label: 'Audio', w: 58, tip: 'Does the item have an audio advert', render: (r: Row) => (r.kind === 'item' ? (r.audio ? <span className="font-semibold text-green-700">Audio</span> : <span className="font-bold text-red-600">None</span>) : null), sort: (r: Row) => (r.kind === 'item' ? (r.audio ? 1 : 0) : null) },
} as Record<string, EngineCol<Row>>)
const GROUP_PAGES: EnginePage[] = [
  { title: 'The tasks and rules', line: 'The whole task or rule is on the left. Tap a task or rule for its page: edit, record, why, training, quiz.', keys: ['when', 'sub', 'type', 'who'], how: [how('When', 'The days and time it applies.'), how('Topic', 'The topic the task or rule belongs to.'), how('Type', 'Task (done on a schedule), Rule (always applies), App (the app checks it), Fix task, Target (a weekly number).'), how('Who', 'All staff, the managers, or one person.')] },
  { title: 'How is each channel doing?', line: 'The last 30 days. Under a task or rule: how often it was done or missed.', keys: ['tiles', 'done', 'missed', 'lastDone', 'lastBy', 'lawsN', 'pts'], how: [how('Tasks', 'Daily and weekly tasks set for the channel. Red 0 means nothing is set.'), how('Done, Not done', 'Times in the last 30 days.'), how('Last done, By', 'The latest task of the channel and who did it.'), how('Tasks and rules', 'Live tasks and rules of the channel.'), how('Pts', 'Penalty points if a task or rule is broken.')] },
  { title: 'How it went', line: 'Violations, fix tasks and training.', keys: ['viol', 'open', 'trained'], how: [how('Open', 'Rows this fix task lists right now.'), how('Viol.', 'Violations recorded in 30 days.'), how('Trained', 'Staff trained on this task or rule.')] },
  { title: 'Do', line: 'What to do.', keys: ['dos'], how: [] },
  { title: "Don't", line: 'What not to do.', keys: ['donts'], how: [] },
]
const COVER_PAGE: EnginePage = { title: 'Items: what is missing?', line: 'Items with an audio advert and items with a photo.', keys: ['have', 'total', 'missing', 'photo', 'audio'], how: [how('Have, Of', 'Items that have it, out of those that should.'), how('Missing', 'Share without it. Red over half.')] }
const BASE_PAGES: EnginePage[] = [
  { title: 'The tasks and rules', line: 'The whole task or rule is on the left. Tap it to read it, record a violation or edit it.', keys: ['type', 'who', 'pts'], how: [how('Type', 'Task (done on a schedule), Rule (always applies), App (the app checks it), Fix task, Target (a weekly number).'), how('Who', 'All staff, the managers, or one person.'), how('Pts', 'Penalty points if it is broken.')] },
  { title: 'How it went', line: 'The last 30 days.', keys: ['done', 'missed', 'viol', 'open', 'trained'], how: [how('Open', 'Rows this fix task lists right now. Tap the number to open them.'), how('Done', 'Times it was done.'), how('Not done', 'Times it was missed.'), how('Viol.', 'Violations recorded.'), how('Trained', 'Staff trained on this task or rule: a recorded training, or a quiz passed.')] },
  { title: 'If it is broken', line: 'What breaks each task or rule, the points, and who records it.', keys: ['broken'], how: [] },
  { title: 'The record', line: 'Every done, not done and violation of each task or rule in the last 30 days.', keys: ['records'], how: [] },
  { title: 'Why it exists', line: 'Why the task or rule exists, what it solves, and what happens if it is not done.', keys: ['why'], how: [] },
  { title: 'Training', line: 'Who is trained on each task or rule. Tap a task or rule to record a training.', keys: ['trainedWho'], how: [] },
  { title: 'Latest record', line: 'The latest record of each task or rule.', keys: ['last'], how: [] },
  { title: 'When, and the topic', line: 'The days and time it applies.', keys: ['when', 'sub'], how: [how('When', 'The days and time it applies.')] },
  { title: 'Do', line: 'What to do.', keys: ['dos'], how: [] },
  { title: "Don't", line: 'What not to do.', keys: ['donts'], how: [] },
]
const pagesFor = (multi: boolean): EnginePage[] => (multi ? BASE_PAGES.map((pg, i) => (i === 0 ? { ...pg, keys: ['topic', ...pg.keys] } : pg)) : BASE_PAGES)
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const CHIPS: EngineChip<Row>[] = [
  { key: 'draft', kind: 'flag', label: 'Drafts', test: r => r.draft, fix: fix('Draft tasks and rules: not in force yet', 'Read each, edit if needed, then approve.', ['type', 'who', 'pts']) },
  { key: 'done', kind: 'info', label: 'Done', test: r => r.done > 0, sort: { key: 'done', dir: -1 }, fix: fix('Tasks and rules done', 'Most done first.', ['done', 'missed', 'viol']) },
  { key: 'missed', kind: 'flag', label: 'Not done', test: r => r.missed > 0, sort: { key: 'missed', dir: -1 }, fix: fix('Tasks and rules not done', 'Most missed first.', ['missed', 'done', 'pts']) },
  { key: 'viol', kind: 'flag', label: 'Violations', test: r => r.viol > 0, sort: { key: 'viol', dir: -1 }, fix: fix('Tasks and rules with violations', 'Most first.', ['viol', 'pts', 'who']) },
  { key: 'recurring', kind: 'info', label: 'Tasks', test: r => r.type === 'recurring', fix: fix('Recurring tasks', 'Done on a schedule.', ['when', 'who', 'done', 'missed']) },
  { key: 'standing', kind: 'info', label: 'Rules', test: r => r.type === 'standing', fix: fix('Standing rules', 'Always apply.', ['who', 'pts', 'viol']) },
  { key: 'app', kind: 'info', label: 'App', test: r => r.type === 'app' || r.type === 'flag', fix: fix('Checked by the app', 'The app raises a fix task.', ['type', 'pts', 'viol']) },
  { key: 'target', kind: 'info', label: 'Weekly', test: r => r.type === 'target', fix: fix('Weekly targets', 'A number each week.', ['who', 'pts', 'viol']) },
]

export default function HubLawsList({ area, title, onBack, sheetFor, onSheetClose, group, onOpenChannel }: { area: string; title?: string; onBack?: () => void; sheetFor?: number | null; onSheetClose?: () => void; group?: 'adverts' | 'shop'; onOpenChannel?: (key: string) => void }) {
  const { data: session } = useSession()
  const mgr = isOwnerLevel(session?.user as never)
  const areaKeys = area.split(',').filter(Boolean)
  const areas = areaKeys.map(k => LAW_AREAS.find(x => x.key === k)).filter((x): x is NonNullable<typeof x> => !!x)
  const multi = areas.length > 1
  const a = areas[0]
  const cats = Array.from(new Set(areas.flatMap(x => x.match.map(m => m.cat))))
  const { data: laws, loading, reload } = useJson<Law[]>(`/api/page-laws?cats=${encodeURIComponent(cats.join('|'))}`, [])
  const [recTick, setRecTick] = useState(0)
  const [rec, setRec] = useState<Rec>({ done: [], missed: [], points: [] })
  useEffect(() => {
    let live = true
    void Promise.all(areaKeys.map(k => fetch(`/api/area-record?area=${encodeURIComponent(k)}&days=30`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null))).then(all => {
      if (!live) return
      const m: Rec = { done: [], missed: [], points: [] }
      for (const d of all) if (d) { m.done.push(...(d.done ?? [])); m.missed.push(...(d.missed ?? [])); m.points.push(...(d.points ?? [])) }
      setRec(m)
    })
    return () => { live = false }
  }, [area, recTick]) // eslint-disable-line react-hooks/exhaustive-deps
  const { data: sig } = useJson<{ signer?: boolean }>('/api/law-signatures', {})
  const { data: lnkRaw } = useJson<{ links?: Record<string, number>; seen?: number[]; data?: { links?: Record<string, number>; seen?: number[] } }>('/api/flag-law-links', {})
  const linkedIds = useMemo(() => { const d = lnkRaw?.links ? lnkRaw : lnkRaw?.data; return new Set<number>([...Object.values(d?.links ?? {}), ...(d?.seen ?? [])]) }, [lnkRaw])
  const { data: tg } = useJson<{ targets?: string[] }>('/api/penalties/log-targets', {})
  const { data: tr } = useJson<{ counts?: Record<string, number>; who?: Record<string, string[]>; total?: number }>('/api/trainings?bylaw=1', {})
  const staffN = tr?.total ?? 0
  const { data: fcRaw } = useJson<Record<string, unknown>>('/api/flag-counts', {})
  const flagCounts = ((fcRaw as { data?: Record<string, number> })?.data ?? fcRaw) as Record<string, number>
  // Adverts / Shop checks: the page is this list. A row per channel (check) with its task figures, its laws unfold under it, and the items behind the coverage rows.
  type Chan = { key: string; label: string; icon: string; kind: 'channel' | 'coverage'; laws: number; tiles: number; done: number; notDone: number; lastDone: string | null; lastBy: string | null; have: number | null; total: number | null }
  const [gd, setGd] = useState<{ rows: Chan[]; files: { id: number; name: string; photo: boolean; audio: boolean; url: string | null }[] }>({ rows: [], files: [] })
  useEffect(() => {
    if (!group) return
    let live = true
    void fetch(`/api/adverts-list?group=${group}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(d => { if (live && d) setGd({ rows: d.rows ?? [], files: d.files ?? [] }) }).catch(() => {})
    return () => { live = false }
  }, [group, recTick])
  const [trainFor, setTrainFor] = useState<{ id: number; title: string } | null>(null)
  // The move check: the owner ticks each task and rule once it has been checked on its new page (a shop setting).
  const { data: vRaw, reload: reloadV } = useJson<{ verified?: number[]; data?: { verified?: number[] } }>('/api/transfer-check', {})
  const verified = new Set<number>((vRaw?.verified ?? vRaw?.data?.verified) ?? [])
  const [checkOpen, setCheckOpen] = useState(false)
  const [onlyUnchecked, setOnlyUnchecked] = useState(true)
  const tick = async (lawId: number, ok: boolean) => { await fetch('/api/transfer-check', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lawId, ok }) }); dropJson('/api/transfer-check'); reloadV() }
  const [recSheet, setRecSheet] = useState(false)
  const recRows = (lawId: number | null) => [
    ...rec.done.filter(x => lawId == null ? lawOfRec(x) == null : lawOfRec(x) === lawId).map(x => ({ day: x.day, t: `✅ ${fmtDay(x.day)} · ${cap(x.recorded_by)}${lawId == null && x.title ? ` · ${x.title}` : ''}` })),
    ...rec.missed.filter(x => lawId == null ? lawOfRec(x) == null : lawOfRec(x) === lawId).map(x => ({ day: x.day, t: `⚠ ${fmtDay(x.day)} · ${cap(x.owner ?? 'nobody')} · ${x.reason ?? 'not done'}${lawId == null && x.title ? ` · ${x.title}` : ''}` })),
    ...rec.points.filter(x => lawId == null ? lawOfRec(x) == null : lawOfRec(x) === lawId).map(x => ({ day: x.day, t: `⚖ ${fmtDay(x.day)} · ${cap(x.staff)} · ${x.points} pt · ${shortReason(x.reason)}` })),
  ].sort((a, b) => b.day.localeCompare(a.day))
  const recList = (rows: { day: string; t: string }[]) => {
    const months = Array.from(new Set(rows.map(r => r.day.slice(0, 7))))
    return <div className="space-y-1.5 pt-1.5 text-[12px] leading-snug text-gray-800">{months.map(m => (<div key={m}>{months.length > 1 && <p className="text-[11px] font-extrabold uppercase text-gray-500">{new Date(`${m}-01T12:00:00`).toLocaleString('en-GB', { month: 'long', year: 'numeric' })}</p>}<ul className="space-y-0.5">{rows.filter(r => r.day.startsWith(m)).map((r, k) => <li key={k}>{r.t}</li>)}</ul></div>))}</div>
  }
  const sheetSeen = useRef(false)
  const [sel, setSel] = useState<Row | null>(null)
  const [draft, setDraft] = useState<ReturnType<typeof import('../../laws/LawsClient').lawToDraft> | null>(null)
  const [logFor, setLogFor] = useState<{ law: Law; vi: number } | null>(null)
  const [quizFor, setQuizFor] = useState<Law | null>(null)
  const [video, setVideo] = useState(false)
  const [msg, setMsg] = useState('')
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3500) }
  const [lawsMod, setLawsMod] = useState<typeof import('../../laws/LawsClient') | null>(null)
  useEffect(() => { if ((mgr || draft) && !lawsMod) void import('../../laws/LawsClient').then(setLawsMod) }, [mgr, draft, lawsMod])
  const mediaAreas = areas.filter(x => x.guide || (x.training && hasTraining(x.training)))
  const media = mediaAreas.length > 0
  const [videoKey, setVideoKey] = useState('')
  // A record belongs to its law by the law's id, or, when it carries only a title, by the law's text.
  const lawOfRec = (x: { law_id?: number | null; title?: string }): number | null => {
    if (x.law_id) return x.law_id
    const t = (x.title ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
    if (!t) return null
    const hit = (Array.isArray(laws) ? laws : []).find(l => { const lt = l.text.toLowerCase().replace(/\s+/g, ' ').trim(), ti = (l.title ?? '').toLowerCase().trim(); return lt.startsWith(t.slice(0, 40)) || t.startsWith(lt.slice(0, 40)) || (ti.length > 8 && t.includes(ti)) })
    return hit?.id ?? null
  }
  const brokenOf = (l: Law) => {
    const vs = parseViolations(l.violations)
    const lines = vs.map(v => `• ${v.text} — ${v.dismissal ? 'Dismissal' : v.points === 0 ? 'no penalty' : `${v.points} pt${v.points === 1 ? '' : 's'}`} · ${v.by === 'app' ? 'the app records it' : 'a manager records it'}${v.record ? ` · ${v.record}` : ''}`)
    if (l.not_violation) lines.push(`Not a violation: ${l.not_violation}`)
    return lines.join('\n')
  }
  const whyOf = (l: Law) => { const w = whyFor(l.category ?? null, l.subcategory ?? null); return w ? `Why it exists: ${w.exists}\nWhat it solves: ${w.solves}\nHow it helps: ${w.helps}\nIf it is not done: ${w.loss}` : '' }
  const latestOf = (lawId: number) => recRows(lawId)[0]?.t ?? ''
  const rows: Row[] = useMemo(() => (Array.isArray(laws) ? laws : []).filter(l => areas.some(x => lawInArea(x, l)) && l.status !== 'retired' && (l.status !== 'draft' || mgr)).map(l => {
    const cnt = (xs: { law_id?: number | null; title?: string }[] | undefined) => (xs ?? []).filter(x => lawOfRec(x) === l.id).length
    const when = [l.days ? l.days.split(',').map(d => d.trim().slice(0, 3)).join(' ') : '', l.law_time ?? '', l.frequency && l.frequency !== 'daily' ? l.frequency : ''].filter(Boolean).join(' · ')
    return { id: l.id, title: l.title || firstSentence(l.text), text: l.text, type: l.law_type, typeLabel: typeLabel(l.law_type), when, who: whoOf(l.assignment), pts: Number(l.points ?? 0), done: cnt(rec?.done), missed: cnt(rec?.missed), viol: (rec?.points ?? []).filter(x => x.law_id === l.id).length, dos: l.dos ?? '', donts: l.donts ?? '', sub: l.subcategory ?? '', draft: l.status === 'draft', last: latestOf(l.id), broken: brokenOf(l), why: whyOf(l), records: recRows(l.id).map(x => x.t).join('\n'), trainedWho: (tr?.who?.[String(l.id)] ?? []).map(cap).join(', '), open: l.law_type === 'flag' && l.flag_key ? (flagCounts[l.flag_key] ?? null) : null, flagKey: l.flag_key ?? '', flagLinked: linkedIds.has(l.id), topic: areas.find(x => lawInArea(x, l))?.label ?? '', trained: mgr && staffN > 0 && l.status !== 'draft' ? (tr?.counts?.[String(l.id)] ?? 0) : null, staffN, law: l }
  }), [laws, rec, area, mgr, tr, linkedIds]) // eslint-disable-line react-hooks/exhaustive-deps
  const otherRecs = recRows(null)
  const blankRow = (o: Partial<Row>): Row => ({ id: 0, title: '', text: '', type: '', typeLabel: '', when: '', who: '', pts: 0, done: 0, missed: 0, viol: 0, dos: '', donts: '', sub: '', draft: false, last: '', broken: '', why: '', records: '', trainedWho: '', open: null, flagKey: '', topic: '', trained: null, staffN: 0, law: {} as Law, ...o })
  // The group's rows: each channel with its laws under it, the coverage rows with their items, and any law that fits no channel under "Other laws".
  const groupTree = useMemo(() => {
    if (!group) return null
    const claimed = new Set<number>(), kids = new Map<string, Row[]>(), tops: Row[] = []
    for (const c of gd.rows) {
      const cfg = AREA_CONFIG[c.key]
      const mine = c.kind === 'channel' && cfg ? rows.filter(r => r.law.category != null && cfg.categories.includes(r.law.category) && r.law.subcategory != null && cfg.subs.includes(r.law.subcategory) && !claimed.has(r.id)) : []
      mine.forEach(r => claimed.add(r.id))
      kids.set('c:' + c.key, mine.map(r => ({ ...r, rid: 'l:' + r.id })))
      if (c.key === 'item_photos') kids.set('c:' + c.key, gd.files.filter(f => f.photo).map(f => blankRow({ id: -f.id, rid: 'ph:' + f.id, kind: 'item', text: f.name, fileUrl: f.url, photo: true, audio: f.audio })))
      if (c.key === 'audio_status') kids.set('c:' + c.key, gd.files.filter(f => !f.audio).slice(0, 80).map(f => blankRow({ id: -f.id, rid: 'au:' + f.id, kind: 'item', text: f.name, fileUrl: f.url, photo: f.photo, audio: false })))
      tops.push(blankRow({ id: 0, rid: 'c:' + c.key, kind: c.kind, ckey: c.key, icon: c.icon, text: c.label, title: c.label, tiles: c.tiles, done: c.done, missed: c.notDone, lastDone: c.lastDone, lastBy: c.lastBy, lawsN: mine.length, have: c.have, total: c.total }))
    }
    const rest = rows.filter(r => !claimed.has(r.id))
    if (rest.length) { kids.set('c:other', rest.map(r => ({ ...r, rid: 'l:' + r.id }))); tops.push(blankRow({ id: 0, rid: 'c:other', kind: 'channel', ckey: 'other', icon: '📂', text: 'Other tasks and rules', title: 'Other tasks and rules', lawsN: rest.length })) }
    return { tops, kids }
  }, [group, gd, rows]) // eslint-disable-line react-hooks/exhaustive-deps
  const shownRows0: Row[] = otherRecs.length ? [...rows, { id: -1, title: `Other records (${otherRecs.length}): not tied to a task or rule`, text: `Other records (${otherRecs.length}): not tied to a task or rule`, type: '', typeLabel: '', when: '', who: '', pts: 0, done: 0, missed: 0, viol: 0, dos: '', donts: '', sub: '', draft: false, last: otherRecs[0].t, broken: '', why: '', records: otherRecs.map(x => x.t).join('\n'), trainedWho: '', open: null, flagKey: '', other: true, topic: '', trained: null, staffN: 0, law: {} as Law }] : rows
  const shownRows: Row[] = groupTree ? [...groupTree.tops, ...(otherRecs.length ? [shownRows0[shownRows0.length - 1]] : [])] : shownRows0
  const trainChips: EngineChip<Row>[] = mgr && staffN > 0 ? [
    { key: 'untrained', kind: 'flag', label: 'Not trained', test: r => r.trained === 0, fix: fix('Tasks and rules nobody is trained on', 'Train staff on these first.', ['trained', 'who', 'pts']) },
    { key: 'parttrained', kind: 'flag', label: 'Partly trained', test: r => r.trained != null && r.trained > 0 && r.trained < r.staffN, sort: { key: 'trained', dir: 1 }, fix: fix('Tasks and rules some staff lack training on', 'Fewest trained first.', ['trained', 'who', 'pts']) },
  ] : []
  const areaChips: EngineChip<Row>[] = multi ? areas.map(x => ({ key: 'a:' + x.key, kind: 'info' as const, label: x.label.split(/[ &/,]/)[0], test: (r: Row) => r.topic === x.label, fix: fix(x.label, 'The tasks and rules of this topic.', ['who', 'pts', 'done', 'missed']) })) : []
  const groupChips: EngineChip<Row>[] = group ? [
    { key: 'idle', kind: 'flag', label: 'Nothing done', test: r => r.kind === 'channel' && (r.tiles ?? 0) > 0 && r.done === 0, fix: fix('Nothing done in 30 days', 'These have tasks but none was done.', ['tiles', 'done', 'lastDone']) },
    { key: 'nolaw', kind: 'flag', label: 'No tasks and rules', test: r => r.kind === 'channel' && r.ckey !== 'other' && !r.lawsN, fix: fix('With no task or rule', 'Add a task or rule (＋ Task or rule) so it has a rule.', ['lawsN', 'tiles']) },
    ...(group === 'adverts' ? [{ key: 'missing', kind: 'flag' as const, label: 'Missing', test: (r: Row) => r.kind === 'coverage' && pctMiss(r) > 0, sort: { key: 'missing', dir: -1 as const }, fix: fix('Items still without', 'Most missing first.', ['have', 'total', 'missing']) }] : []),
  ] : []
  const linkChips: EngineChip<Row>[] = mgr ? [
    { key: 'unlinked', kind: 'flag', label: 'Fix task not linked', test: r => r.type === 'flag' && !r.flagLinked, fix: fix('Fix tasks not shown on their page yet', 'A linked fix task is explained from the To do list of its page (the ⚖ beside it). These are not shown there yet.', ['type', 'who', 'pts']) },
    { key: 'linked', kind: 'info', label: 'Fix task linked', test: r => r.type === 'flag' && !!r.flagLinked, fix: fix('Fix tasks shown on their page', 'Explained from the To do list of its page.', ['type', 'who', 'pts']) },
  ] : []
  const chips = group ? [...groupChips, ...CHIPS, ...linkChips, ...trainChips] : [...CHIPS, ...linkChips, ...trainChips, ...areaChips]
  // Opened from a link to one law: show that law's sheet.
  useEffect(() => {
    const pl = peekPendingLaw(); if (!pl?.lawId || rows.length === 0) return
    const r = rows.find(x => x.id === pl.lawId)
    if (r) { setSel(r); clearPendingLaw() } else if (!loading) clearPendingLaw()
  }, [rows, loading]) // eslint-disable-line react-hooks/exhaustive-deps
  // Sheet-only mode: a page that lists the laws itself (Adverts, Shop checks) opens a law's full sheet here, inside the page.
  useEffect(() => { if (sheetFor != null) { const r = rows.find(x => x.id === sheetFor); if (r) setSel(r) } }, [sheetFor, rows]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (sheetFor != null && !sel && !draft && !logFor && !quizFor && rows.some(x => x.id === sheetFor) && sheetSeen.current) onSheetClose?.() ; if (sel) sheetSeen.current = true }, [sel, draft, logFor, quizFor]) // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => { reload(); setRecTick(t => t + 1) }
  const engineCols = COLS
  const enginePages = group ? [...GROUP_PAGES.slice(0, 2), ...(group === 'adverts' ? [COVER_PAGE] : []), ...GROUP_PAGES.slice(2)] : pagesFor(multi)
  const json = { 'Content-Type': 'application/json' }
  const remove = async (l: Law) => {
    if (!confirm('Delete this task or rule? It disappears from Tasks and rules and the page it was written on.')) return
    const r = await fetch(`/api/page-laws/${l.id}`, { method: 'DELETE' }); setSel(null); if (r.ok) { flash('Task or rule deleted'); refresh() } else flash('Could not delete')
  }
  const approve = async (body: { id?: number; category?: string }) => {
    const r = await fetch('/api/page-laws/approve', { method: 'POST', headers: json, body: JSON.stringify(body) }); const d = await r.json().catch(() => ({}))
    if (r.ok) { flash(d.approved ? `Approved ${d.approved}. Tasks now appear on the Me page of the people they are given to.` : 'Approved'); setSel(null); refresh() } else flash(d.error ?? 'Could not approve')
  }
  const drafts = rows.filter(r => r.draft)
  const openFlag = (key: string) => { setSel(null); window.postMessage({ type: 'open-flag', key }, window.location.origin) }
  const sheet = sel && (() => {
    const l = sel.law, vs = parseViolations(l.violations)
    return (
      <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={() => setSel(null)}>
        <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
          <div className="mb-2 flex items-start justify-between gap-2"><p className="text-[15px] font-bold text-gray-900">{l.code && <span className="mr-1 rounded bg-[#14213D] px-1 text-[11px] font-extrabold text-white">{l.code}</span>}{sel.title}</p><button type="button" onClick={() => setSel(null)} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button></div>
          {sel.draft && <p className="mb-1 rounded-lg bg-amber-50 p-2 text-[12px] font-bold text-amber-800">Draft: not in force yet. Read it, edit if needed, then approve.</p>}
          {mgr && <div className="mb-2 flex flex-wrap gap-1.5">
            {sel.draft && <button type="button" onClick={() => void approve({ id: l.id })} className="rounded-lg bg-green-600 px-3 py-1.5 text-[13px] font-bold text-white">✓ Approve</button>}
            <button type="button" onClick={() => { if (lawsMod) { setDraft(lawsMod.lawToDraft(l)); setSel(null) } }} className="rounded-lg bg-blue-50 px-3 py-1.5 text-[13px] font-bold text-blue-700">✎ Edit</button>
            <button type="button" onClick={() => void remove(l)} className="rounded-lg bg-red-50 px-3 py-1.5 text-[13px] font-bold text-red-700">🗑 Delete</button>
          </div>}
          <p className="text-[12px] font-bold uppercase text-gray-500">{sel.typeLabel}{sel.sub ? ` · ${sel.sub}` : ''}{sel.when ? ` · ${sel.when}` : ''}</p>
          <p className="mt-1 whitespace-pre-line text-[13px] text-gray-800">{sel.text}</p>
          {l.law_type === 'recurring' && <p className="mt-1 text-[12px] text-gray-700">🗓 {scheduleText(l as never) || 'Schedule not set yet'} · {l.assignment && l.assignment !== 'all' ? `Done by ${l.assignment}.` : 'Anyone on shift.'}{l.tile_id && l.kept ? ` ${l.kept.of > 0 ? `Kept ${l.kept.done} of the last ${l.kept.of} working days${l.kept.missed_last ? ' (missed yesterday)' : ''}.` : l.kept.last ? `Last done on ${l.kept.last}.` : 'Not done in the last two weeks.'}` : ''}</p>}
          {l.law_type === 'app' && <p className="mt-1 text-[12px] text-gray-700">⚙ The app enforces it itself.</p>}
          {l.law_type === 'standing' && <p className="mt-1 text-[12px] text-gray-700">{l.reminder === 'login' ? 'Always. Staff are reminded after login (Got it).' : l.reminder === 'first_sale' ? 'Always. Staff are reminded after the first sale (and from 13:30).' : 'Always. A standing task or rule; no task or tile.'}</p>}
          {sel.dos && <><p className="mt-2 text-[11px] font-bold uppercase text-green-700">Do</p><p className="whitespace-pre-line text-[13px] text-gray-800">{sel.dos}</p></>}
          {sel.donts && <><p className="mt-2 text-[11px] font-bold uppercase text-red-700">Do not</p><p className="whitespace-pre-line text-[13px] text-gray-800">{sel.donts}</p></>}
          <p className="mt-2 text-[11px] font-bold uppercase text-red-700">If it is broken</p>
          {vs.length === 0 ? <p className="rounded-lg bg-amber-50 p-2 text-[12px] font-semibold text-amber-800">No violation lines yet.{mgr ? ' Edit the task or rule and add what exactly breaks it.' : ''}</p> : (
            <div className="divide-y divide-gray-100 rounded-xl border border-red-100 bg-red-50/40">{vs.map((v, i) => (
              <div key={i} className="flex items-start gap-2 px-2.5 py-1.5">
                <div className="min-w-0 flex-1"><p className="text-[13px] text-gray-900">{v.text}</p><p className="text-[11px] font-semibold text-red-700">{v.dismissal ? 'Dismissal' : v.points === 0 ? 'No penalty' : `⚖ ${v.points} point${v.points === 1 ? '' : 's'}`} · {v.by === 'app' ? 'the app records it' : 'a manager records it'}{v.record ? ` · ${v.record}` : ''}</p>{v.how && <p className="text-[11px] text-gray-600">{v.how}</p>}</div>
                {mgr && v.by !== 'app' && <button type="button" onClick={() => { setLogFor({ law: l, vi: i }); setSel(null) }} className="shrink-0 rounded-lg bg-red-600 px-2.5 py-1 text-[12px] font-bold text-white">Log</button>}
              </div>))}</div>)}
          <p className="mt-1 text-[11px] text-gray-500">{tiersText()}</p>
          {(() => {
            const rr = recRows(l.id), lastDone = rec.done.filter(x => lawOfRec(x) === l.id)[0]
            return (<>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[12px]">
                {lastDone && <span className="rounded-full bg-green-50 px-2 py-0.5 font-semibold text-green-800">✅ Last done {lastDone.day} · {cap(lastDone.recorded_by)}</span>}
                {sel.missed > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-700">⚠ Not done {sel.missed}×</span>}
                {sel.viol > 0 && <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-800">⚖ {sel.viol} violation{sel.viol === 1 ? '' : 's'} recorded</span>}
                {!lastDone && sel.missed === 0 && sel.viol === 0 && <span className="rounded-full bg-gray-100 px-2 py-0.5 font-semibold text-gray-500">{l.law_type === 'recurring' ? 'Nothing recorded in 30 days' : 'No penalties recorded in 30 days'}</span>}
                {l.law_type === 'flag' && l.flag_key && <span className={`rounded-full px-2 py-0.5 font-semibold ${(flagCounts[l.flag_key] ?? 0) > 0 ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>{flagCounts[l.flag_key] ?? '…'} open</span>}
              </div>
              {rr.length > 0 && <details className="mt-2 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1"><summary className="cursor-pointer text-[13px] font-bold text-gray-800">Record ({rr.length}) <span className="font-normal text-gray-500">· last 30 days</span></summary>{recList(rr)}</details>}
            </>)
          })()}
          {l.law_type === 'target' && l.target_measure === 'counts' && <button type="button" onClick={() => { setSel(null); window.postMessage({ type: 'open-counts' }, window.location.origin) }} className="mt-2 w-full rounded-xl bg-blue-600 py-2.5 text-[14px] font-bold text-white">Items to count now →</button>}
          {l.law_type === 'flag' && l.flag_key && (flagCounts[l.flag_key] ?? 0) > 0 && <button type="button" onClick={() => openFlag(l.flag_key!)} className="mt-2 w-full rounded-xl bg-blue-600 py-2.5 text-[14px] font-bold text-white">Open the {flagCounts[l.flag_key]} flagged items →</button>}
          <details open className="mt-2 border-t border-gray-100 pt-1">
            <summary className="cursor-pointer text-[12px] font-semibold text-blue-700">Details: steps, penalty, why</summary>
            <div className="space-y-1.5 pt-1.5 text-[12px] leading-snug text-gray-800">
              {l.not_violation && <p className="text-green-800"><b>Not a violation:</b> {l.not_violation}</p>}
              {vs.some(v => v.how) && <div><b>How to do it:</b>{vs.filter(v => v.how).map((v, k) => <p key={k} className="whitespace-pre-line text-gray-700">{v.how}</p>)}</div>}
              <LawWhy category={l.category} subcategory={l.subcategory} />
              {a?.flags && /^(Fix flags|Every working day the manager fixes at least 5 flags|Fix at least 5 flags)/i.test(l.text) && <LawFlagGuide />}
            </div>
          </details>
          {mgr && l.law_type === 'recurring' && <LawGroupSelect lawId={l.id} />}
          {media && vs.some(v => v.chapter) && <button type="button" onClick={() => { setSel(null); setVideoKey(mediaAreas[0].key); setVideo(true) }} className="mt-2 w-full rounded-xl bg-indigo-50 py-2 text-[13px] font-bold text-indigo-800">🎬 Watch this in the video</button>}
          {l.status !== 'draft' && (l.quiz_n ?? 0) > 0 && (sig?.signer ? <button type="button" onClick={() => { setQuizFor(l); setSel(null) }} className="mt-2 w-full rounded-xl bg-indigo-600 py-2.5 text-[14px] font-bold text-white">📝 Practice quiz (optional)</button> : <p className="mt-2 text-[12px] text-gray-500">{l.quiz_n} practice quiz question{l.quiz_n === 1 ? '' : 's'}.</p>)}
          {mgr && <LawTraining lawId={l.id} title={sel.title} />}
        </div>
      </div>)
  })()
  return (
    <>
      {msg && <p className="fixed inset-x-3 bottom-24 z-[95] rounded-xl bg-gray-900 px-3 py-2 text-center text-[13px] font-semibold text-white shadow-lg">{msg}</p>}
      {sheetFor == null && <ListEngine<Row> onFrozenSwipe={d => { if (d < 0) onBack?.() }} persistKey={group ? `grp-${group}` : `laws-${area}`} rows={shownRows} rowHeight={(r, k, w) => (isLaw(r) ? lawRowH(r, k, w) : r.kind === 'item' ? 26 : 28)} rowKey={r => r.rid ?? String(r.id)} childrenOf={group ? (r => groupTree?.kids.get(r.rid ?? '') ?? []) : undefined} openAlways={group ? (r => r.kind === 'channel') : undefined} leftHeader={group ? (group === 'shop' ? 'Check / task or rule' : 'Channel / task or rule') : 'Task or rule'} leftWidth={LEFT_W} chipsOneLine searchText={r => `${r.title} ${r.text} ${r.sub} ${r.law.code ?? ''}`}
        leftCell={(r, _i, c) => r.kind === 'channel' || r.kind === 'coverage' ? <span className="flex min-w-0 items-center pl-1 pr-1 font-semibold text-blue-700">{r.kind === 'coverage' && c.hasChildren ? <button type="button" aria-label={c.expanded ? 'Fold' : 'Unfold'} onClick={e => { e.stopPropagation(); c.toggle() }} className="mr-0.5 w-5 shrink-0 text-gray-500">{c.expanded ? '▾' : '▸'}</button> : <span className="w-1 shrink-0" />}<span aria-hidden="true" className="mr-1">{r.icon}</span><span className="truncate">{r.text}</span></span> : r.kind === 'item' ? <span className="min-w-0 truncate pl-6 pr-1 text-[11px] text-gray-800">{r.fileUrl && <img src={r.fileUrl} alt="" className="mr-1 inline h-4 w-4 rounded object-cover align-middle" />}{r.text}</span> : <span className={`min-w-0 whitespace-normal break-words ${group ? 'pl-6' : 'pl-2'} pr-1 text-[11px] font-semibold leading-[13px] ${r.other ? 'italic text-gray-600' : r.draft ? 'text-amber-700' : 'text-gray-900'}`}>{r.law.code ? <span className="mr-1 text-[10px] font-extrabold text-[#14213D]">{r.law.code}</span> : null}{r.text}</span>} cols={engineCols} pages={enginePages} chips={chips} onRowClick={r => (r.other ? setRecSheet(true) : r.kind === 'channel' ? (r.ckey && r.ckey !== 'other' ? onOpenChannel?.(r.ckey) : undefined) : r.kind && r.kind !== 'law' ? undefined : setSel(r))}
        edgeClass={r => (r.draft ? 'border-l-amber-400' : r.viol > 0 ? 'border-l-red-400' : r.missed > 0 ? 'border-l-orange-400' : 'border-l-transparent')}
        titleExtra={<span className="flex shrink-0 items-center gap-1">
          {group && mgr && <button type="button" onClick={() => setCheckOpen(true)} className="chip-sm shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#14213D]">✔ Check {rows.filter(r => verified.has(r.id)).length}/{rows.length}</button>}
          {media && <button type="button" onClick={() => { setVideoKey(mediaAreas[0].key); setVideo(true) }} className="chip-sm shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#14213D]">🎬 Video</button>}
          {mgr && drafts.length > 0 && <button type="button" onClick={() => { if (confirm(`Approve all ${drafts.length} draft tasks and rules here?`)) void approve({ category: drafts[0].law.category ?? undefined }) }} className="chip-sm shrink-0 rounded-full bg-amber-300 px-2.5 py-0.5 text-[11px] font-bold text-amber-950">✓ Approve {drafts.length}</button>}
          {mgr && <button type="button" onClick={() => { if (lawsMod && a) setDraft({ ...lawsMod.lawBlank(a.match[0]?.cat ?? ''), subcategory: a.addSub ?? a.match[0]?.subs?.[0] ?? '' }) }} className="chip-sm shrink-0 rounded-full bg-green-500 px-2.5 py-0.5 text-[11px] font-bold text-white">＋ Add</button>}
        </span>}
        emptyText={loading ? 'Loading…' : 'No tasks and rules for this page yet.'} />}
      {checkOpen && groupTree && (
        <div className="fixed inset-0 z-[88] flex flex-col bg-white">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2"><p className="text-[15px] font-bold text-[#14213D]">✔ Check the move: {rows.filter(r => verified.has(r.id)).length} of {rows.length}</p><button type="button" onClick={() => setCheckOpen(false)} className="rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-bold text-gray-700">Close</button></div>
          <div className="flex shrink-0 gap-1.5 px-3 py-2"><button type="button" aria-pressed={onlyUnchecked} onClick={() => setOnlyUnchecked(true)} className={`rounded-full px-3 py-1 text-[12px] font-bold ${onlyUnchecked ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>Not checked yet</button><button type="button" aria-pressed={!onlyUnchecked} onClick={() => setOnlyUnchecked(false)} className={`rounded-full px-3 py-1 text-[12px] font-bold ${!onlyUnchecked ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>All</button></div>
          <p className="px-3 pb-1 text-[11px] text-gray-500">Open each one (ⓘ) and look at its text, do and don&apos;t, what breaks it, why, the record, training and quiz. Tick it when it is all there.</p>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-8">
            {groupTree.tops.filter(t => t.kind === 'channel').map(t => { const kids = (groupTree.kids.get(t.rid ?? '') ?? []).filter(k => !onlyUnchecked || !verified.has(k.id)); if (!kids.length) return null
              return <div key={t.rid} className="mb-3"><p className="sticky top-0 bg-white py-1 text-[12px] font-extrabold uppercase text-gray-600">{t.icon} {t.text} <span className="font-semibold text-gray-400">· {kids.length}</span></p>
                {kids.map(k => <div key={k.rid} className="flex items-start gap-2 border-b border-gray-100 py-1.5"><input type="checkbox" aria-label="Checked" checked={verified.has(k.id)} onChange={e => void tick(k.id, e.target.checked)} className="mt-1 h-5 w-5 shrink-0" /><button type="button" onClick={() => setSel(k)} className="min-w-0 flex-1 text-left"><span className="line-clamp-3 text-[13px] text-gray-900">{k.law.code && <b className="mr-1 text-[11px] text-[#14213D]">{k.law.code}</b>}{k.text}</span><span className="block text-[11px] font-semibold text-gray-500">{short(k.type)} · {k.who}{k.pts ? ` · ${k.pts} pt` : ''}</span></button></div>)}
              </div> })}
          </div>
        </div>
      )}
      {sel && !sel.other && <TaskRuleCard law={sel.law} onClose={() => setSel(null)} onChanged={refresh} />}
      {trainFor && <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={() => setTrainFor(null)}><div className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}><div className="mb-2 flex items-start justify-between gap-2"><p className="text-[15px] font-bold text-gray-900">🎓 Training: {trainFor.title}</p><button type="button" onClick={() => setTrainFor(null)} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button></div><LawTraining lawId={trainFor.id} title={trainFor.title} /></div></div>}
      {recSheet && (
        <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={() => setRecSheet(false)}>
          <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="mb-1 flex items-start justify-between gap-2"><p className="text-[15px] font-bold text-gray-900">🗒 Other records · last 30 days</p><button type="button" onClick={() => setRecSheet(false)} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button></div>
            <p className="text-[12px] text-gray-500">✅ done · ⚠ not done · ⚖ violation, recorded for this page but not tied to one of its tasks and rules. Each task or rule's own records are on the task or rule.</p>
            {recRows(null).length === 0 ? <p className="py-6 text-center text-[13px] text-gray-400">Nothing recorded in 30 days.</p> : recList(recRows(null))}
          </div>
        </div>
      )}
      {draft && <LawEditor d={draft} tasks={(laws ?? []).filter(l => l.law_type === 'recurring' && l.status !== 'draft').map(l => ({ id: l.id, text: l.text }))} subs={Array.from(new Set((laws ?? []).map(l => l.subcategory).filter(Boolean) as string[]))} onClose={() => setDraft(null)} onSaved={m => { flash(m); setDraft(null); refresh() }} />}
      {logFor && <LawLogViolation target={logFor} targets={tg?.targets ?? []} onClose={() => setLogFor(null)} onDone={m => { flash(m); setLogFor(null); refresh() }} />}
      {quizFor && <LawQuizSheet law={quizFor} onClose={() => setQuizFor(null)} onDone={() => setQuizFor(null)} />}
      {video && (
        <div className="fixed inset-0 z-[90] flex flex-col bg-white">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2"><p className="text-[15px] font-bold text-[#14213D]">🎬 {title ?? a?.label}</p><button type="button" onClick={() => setVideo(false)} className="rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-bold text-gray-700">Close</button></div>
          <div className="min-h-0 flex-1 overflow-y-auto">{mediaAreas.length > 1 && <div className="flex flex-wrap gap-1 px-2 pt-2">{mediaAreas.map(x => <button key={x.key} type="button" onClick={() => setVideoKey(x.key)} className={`rounded-full px-3 py-1 text-[12px] font-bold ${videoKey === x.key ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{x.icon} {x.label}</button>)}</div>}<AreaMedia key={videoKey || mediaAreas[0]?.key} areaKey={videoKey || mediaAreas[0]?.key || area} /></div>
        </div>
      )}
    </>
  )
}
