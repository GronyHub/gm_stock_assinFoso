'use client'
import { matchDest, type Dest } from '@/lib/voiceCommands'
import { lawWord, lawWordCap } from '@/lib/lawWord'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CATEGORY_KEYWORDS, DAY_CODES, DAY_NAMES, LAW_CATEGORIES, LAW_FREQUENCIES, LAW_TYPES, PROOFS, UNCATEGORISED, scheduleText } from '@/lib/lawCategories'
import CustomerServiceCode from '../item/_components/CustomerServiceCode'
import { dropJson } from '../item/_hub/HubListKit'
import { STOCK_OPS, type FixExclusion } from '@/lib/fixExclusions'
import CategoryTraining, { hasTraining, useQuizMine } from './CategoryTraining'
import GuideVideo from '@/components/GuideVideo'
import { ASSIGNMENTS, assignmentLabel, assignmentList } from '@/lib/assignment'
import { TARGET_MEASURES } from '@/lib/targetMeasures'
import { FLAGS, FLAG_PAGES } from '@/lib/flagRegistry'
import { LAW_AREAS, lawInArea, areaForCategory, type LawArea } from '@/lib/lawAreas'
import { whyFor, whyForArea, type Why } from '@/lib/lawWhy'
import { AREA_VIDEO, fmtTime, lawTime, findChapter } from '@/lib/lawVideo'
import { LIVE_SALE_FLAGS } from '@/lib/flagGuide'
import { parseViolations, type Violation } from '@/lib/lawViolations'
import { tiersText, WARN_AT, FADE_POINTS, MISSED_DAILY_CAP } from '@/lib/penaltyRules'
import { isManagerName } from '@/lib/signers'
import { TOPICS } from '../item/_components/trainingTopics'

type Law = {
  id: number; text: string; scope_key: string; category: string | null; subcategory: string | null; law_type: string
  days: string | null; law_time: string | null; frequency: string | null; minutes: number | null; dos: string | null; donts: string | null
  status?: string; kept?: { done: number; of: number; last: string | null; missed_last: boolean }; tile_id?: number | null; proof?: string; assignment?: string; month_day?: number | null; points?: number; code?: string | null; title?: string | null; audience?: string; reminder?: string; needs_confirm?: boolean; flag_key?: string | null; flag_per_day?: number | string | null; target_measure?: string | null; target_n?: number | string | null; target_scale?: boolean; target_from?: string | null; target_items?: string | null; target_ref?: number | null; quiz_n?: number; violations?: string | null; not_violation?: string | null
}
type Draft = { id?: number; text: string; category: string; subcategory: string; law_type: string; days: string[]; law_time: string; frequency: string; minutes: string; dos: string; donts: string; proof: string; assignment: string; month_day: string; points: string; violations: { text: string; points: string; by: string; how?: string; chapter?: string; record?: string; dismissal?: boolean }[]; not_violation: string; title: string; audience: string; reminder: string; needs_confirm: boolean; flag_key: string; flag_per_day: string; target_measure: string; target_n: string; target_scale: boolean; target_from: string; target_items: string; target_ref: string }
const json = { 'Content-Type': 'application/json' }
// Flags first, recurring tasks, weekly targets, app-enforced rules, then standing rules.
const typeRank = (t: string) => ['flag', 'recurring', 'target', 'app', 'standing'].indexOf(t) + 1 || 9
const typeLabel = (k: string) => LAW_TYPES.find(t => t.key === k)?.label ?? k
const typeCls: Record<string, string> = { recurring: 'bg-indigo-100 text-indigo-800', standing: 'bg-gray-100 text-gray-700', app: 'bg-sky-100 text-sky-800' }
const inp = 'w-full rounded-xl border border-gray-300 p-2.5 text-sm'
const lab = 'mb-0.5 block text-[12px] font-bold uppercase text-gray-500'
// Five columns: the law, when it applies, what to do, what happens if it is broken (points and who records it), the quiz, then the signatures. Nothing is shown twice: the law's title is not repeated as its
// 'violation', the same recording sentence is not printed on every row, and the Why is shown once per subcategory above its table.
// The laws are statutory: nobody signs them, so there are no signature columns.
const SIGNING = false
const fmtDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
// Inside an area page on a phone: the five columns stack, every one kept, each with its heading.
const STACK = 'max-sm:grid-cols-1 max-sm:[&>*]:[grid-area:auto]! max-sm:[&>*]:border-0! max-sm:[&>*]:border-t! max-sm:[&>*]:p-2! max-sm:[&>*]:before:mb-0.5 max-sm:[&>*]:before:block max-sm:[&>*]:before:text-[11px] max-sm:[&>*]:before:font-extrabold max-sm:[&>*]:before:uppercase max-sm:[&>*]:before:text-gray-500 max-sm:[&>*]:before:content-[attr(data-lbl)]'
const COLS = 'grid-cols-[0.95fr_1.25fr_1.5fr_1.3fr_0.55fr]'
const HEAD = ['Task', 'When', 'What to do', 'If it is broken', 'Practice quiz (optional)']
const FILLER = /^a staff member does not follow this law/i   // the auto-written violation that only repeats the law's own title
const typeName = (t: string) => t === 'recurring' ? 'Recurring task' : t === 'app' ? 'App-enforced' : 'Standing order'
const recordText = (l: { law_type: string }, v: Violation) => v.record ?? (l.law_type === 'recurring' ? 'App: task left undone at day end' : l.law_type === 'app' || v.by === 'app' ? 'App checks it' : 'A manager or superior logs it: seen in the shop or on the CCTV')
const SIGN_NAMES: Record<string, string> = { grony: 'Gro', bino: 'Bin', joe: 'Joe', james: 'Jam' }
const firstSentence = (t: string) => { const one = t.replace(/\s+/g, ' ').trim(); const m = one.match(/^(.{15,90}?)[.:!?](\s|$)/); return m ? m[1] : one.slice(0, 80) }
const lines = (s: string | null) => (s ?? '').split('\n').map(x => x.trim()).filter(Boolean)
const toDraft = (l: Law): Draft => ({ id: l.id, text: l.text, category: l.category ?? '', subcategory: l.subcategory ?? '', law_type: l.law_type, days: l.days ? l.days.split(',') : [], law_time: l.law_time ?? '', frequency: l.frequency ?? '', minutes: l.minutes ? String(l.minutes) : '', dos: l.dos ?? '', donts: l.donts ?? '', proof: l.proof ?? 'tick', assignment: !l.assignment || l.assignment === 'all' ? 'managers' : l.assignment, month_day: l.month_day ? String(l.month_day) : '', needs_confirm: !!l.needs_confirm, flag_key: l.flag_key ?? 'no_sp', flag_per_day: l.flag_per_day != null ? String(Number(l.flag_per_day)) : '', target_measure: l.target_measure ?? 'counts', target_n: l.target_n != null ? String(Number(l.target_n)) : '', target_scale: l.target_scale !== false, target_from: l.target_from ?? '', target_items: l.target_items ?? '', target_ref: l.target_ref ? String(l.target_ref) : '', points: String(l.points ?? 1), violations: parseViolations(l.violations).map(v => ({ text: v.text, points: String(v.points), by: v.by, how: v.how, chapter: v.chapter, record: v.record, dismissal: v.dismissal })), not_violation: l.not_violation ?? '', title: l.title ?? '', audience: l.audience ?? 'staff', reminder: l.reminder ?? 'none' })
const blank = (category: string): Draft => ({ text: '', category, subcategory: '', law_type: 'standing', days: [], law_time: '', frequency: '', minutes: '', dos: '', donts: '', proof: 'tick', assignment: 'managers', month_day: '', needs_confirm: false, flag_key: 'no_sp', flag_per_day: '', target_measure: 'counts', target_n: '', target_scale: true, target_from: '', target_items: '', target_ref: '', points: '1', violations: [{ text: '', points: '1', by: 'manager' }], not_violation: '', title: '', audience: 'staff', reminder: 'none' })

// Company Laws: category tiles, then each category's subcategories with the law, its dos and don'ts and its schedule.
// initial: an embedded link (topic or law) is read on the server, so the topic is already set on the first paint -- the general list never flashes.
export type LawsInitial = { embedded: boolean; tile: string | null; subs: string[]; assign: string; nolaw: boolean; inline?: boolean }   // inline: drawn inside a hub page (not its own URL), so the address bar is not read
export default function LawsClient({ canManage, initial }: { canManage: boolean; initial?: LawsInitial }) {
  const [laws, setLaws] = useState<Law[] | null>(null)
  // Question groups (owner and manager): a recurring law can be put into one from its own card.
  const [groups, setGroups] = useState<{ id: number; name: string; items: { law_id: number | null }[] }[]>([])
  const loadGroups = useCallback(() => { if (canManage) fetch('/api/question-groups?brief=1', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => { if (d?.groups) setGroups(d.groups) }).catch(() => {}) }, [canManage])
  useEffect(() => { loadGroups() }, [loadGroups])
  async function setGroupOf(lawId: number, groupId: number | null) {
    const r = await fetch('/api/question-groups/law', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ law_id: lawId, group_id: groupId }) })
    const d = await r.json().catch(() => ({}))
    if (!r.ok) { flash(d.error ?? 'Could not change the group'); return }
    flash(groupId ? 'Added to the group. Its own tile is replaced by the question.' : 'Taken out of the group. Its own tile is back.'); loadGroups(); void load()
  }
  const [error, setError] = useState('')
  const [cat, setCat] = useState<string | null>(initial?.embedded && initial.tile ? initial.tile : null)
  // ?embed=1&subs=A|B: the page shown inside an area page (Manage) -- just that area's laws, without the tabs, search, heading and videos.
  const [embed, setEmbed] = useState<{ area: string; subs: string[]; assign: string } | null>(initial?.embedded ? { area: initial.tile ?? '', subs: initial.subs, assign: initial.assign } : null)
  // ?nolaw=1 (embed only): the task that opened this page has no law yet, so say so and point to + Add law.
  const [noLaw, setNoLaw] = useState(initial?.nolaw ?? false)
  const [q, setQ] = useState('')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [msg, setMsg] = useState('')
  const { mine: quizMine, reload: reloadQuiz } = useQuizMine()

  const load = useCallback(async () => {
    try {
      // A topic page (embedded from a tile) asks only for its own categories; a law link or the full list asks for all.
      const areaCats = initial?.embedded && initial.tile ? Array.from(new Set(LAW_AREAS.find(a => a.key === initial.tile)?.match.map(m => m.cat) ?? [])) : []
      const r = await fetch(`/api/page-laws${areaCats.length ? `?cats=${encodeURIComponent(areaCats.join('|'))}` : ''}`, { cache: 'no-store' }); const d = await r.json()
      if (!r.ok || !Array.isArray(d)) throw new Error(d.error ?? 'Could not load')
      setLaws(d); setError('')
    } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => { void load() }, [load])
  const [sig, setSig] = useState<{ signed: Record<number, string>; unsigned: number; me?: string; signer?: boolean; manager?: boolean; staff?: string[]; by?: Record<string, number[]>; marks?: Record<string, Record<number, string>> } | null>(null)
  const [signOnly, setSignOnly] = useState(false)
  // Two lenses on the same laws: by topic, and by type and when. (Today, the laws due today, is the Shop's To do tab.)
  const [view, setView] = useState<'topic' | 'type' | 'role'>(initial?.embedded ? 'type' : 'topic')
  const vref = useRef<HTMLVideoElement | null>(null)
  // The video lives on its own tab, so the laws open fast and the page is not slowed down by it.
  const [mediaTab, setMediaTab] = useState<'laws' | 'video'>('laws')
  const [targets, setTargets] = useState<string[]>([])
  const [logFor, setLogFor] = useState<{ law: Law; vi: number } | null>(null)
  useEffect(() => { fetch('/api/penalties/log-targets').then(r => r.ok ? r.json() : null).then(d => d?.targets && setTargets(d.targets)).catch(() => {}) }, [])
  const [openCh, setOpenCh] = useState<number | null>(null)
  // The record of the area's laws over the last 30 days (done, not done, violations), shown on each law and summed at the top (embedded topic pages only).
  type Rec = { done: { law_id: number | null; title: string; day: string; recorded_by: string }[]; missed: { law_id?: number | null; day: string; title: string; owner: string | null; reason: string | null }[]; points: { law_id: number | null; day: string; staff: string; points: number; reason: string }[] }
  const [rec, setRec] = useState<Rec | null>(null)
  const [recTick, setRecTick] = useState(0)
  const [flagCounts, setFlagCounts] = useState<Record<string, number>>({})
  useEffect(() => { if (!embed) return; fetch('/api/flag-counts', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(d => { const x = d?.data ?? d; if (x && typeof x === 'object') setFlagCounts(x as Record<string, number>) }).catch(() => {}) }, [embed?.area])
  const [sf, setSf] = useState<'all' | 'done' | 'missed' | 'viol'>('all')
  const subsKey = embed?.subs.join('|') ?? ''
  useEffect(() => {
    if (!embed?.area || embed.area === UNCATEGORISED) return
    fetch(`/api/area-record?area=${encodeURIComponent(embed.area)}&days=30${subsKey ? `&subs=${encodeURIComponent(subsKey)}` : ''}`, { cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null)).then(d => { if (d) setRec({ done: d.done ?? [], missed: d.missed ?? [], points: d.points ?? [] }) }).catch(() => {})
  }, [embed?.area, subsKey, recTick])
  const stat = (id: number) => ({ d: rec?.done.filter(x => x.law_id === id) ?? [], m: rec?.missed.filter(x => x.law_id === id) ?? [], p: rec?.points.filter(x => x.law_id === id) ?? [] })
  const sfMatch = (l: Law) => { if (sf === 'all' || !rec) return true; const s = stat(l.id); return sf === 'done' ? s.d.length > 0 : sf === 'missed' ? s.m.length > 0 : s.p.length > 0 }
  const [whyOpen, setWhyOpen] = useState<Set<number>>(new Set())
  const [quizFor, setQuizFor] = useState<Law | null>(null)
  const TimeChip = ({ t, label }: { t: number | null; label?: string }) => t === null ? <span className="ml-2 rounded-full bg-gray-100 px-2 py-0.5 text-[12px] font-bold text-gray-500">not in the video yet</span> : <button type="button" onClick={e => { e.preventDefault(); e.stopPropagation(); seek(t) }} className="ml-2 rounded-full bg-indigo-600 px-2 py-0.5 text-[12px] font-bold text-white">▶ {fmtTime(t)}{label ? ` ${label}` : ''}</button>
  function seek(t: number) {
    const go = () => { const v = vref.current; if (!v) return; v.scrollIntoView({ behavior: 'smooth', block: 'center' }); v.currentTime = t; void v.play().catch(() => {}) }
    if (vref.current) { go(); return }
    setMediaTab('video'); setTimeout(go, 600)
  }
  const loadSig = useCallback(() => fetch('/api/law-signatures', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => d && setSig(d)).catch(() => {}), [])
  // Signing is switched off (SIGNING), so the signatures are not fetched.
  useEffect(() => { if (SIGNING) void loadSig() }, [loadSig])
  useEffect(() => {
    if (initial?.inline) return
    const q = new URLSearchParams(window.location.search)
    const t = q.get('tile'), c = q.get('cat')
    if (q.get('view') === 'today') { const r = new URLSearchParams(q); r.delete('view'); window.location.replace('/todo' + (r.toString() ? '?' + r.toString() : '')); return }
    if (q.get('view') === 'type') setView('type'); else if (q.get('view') === 'role') setView('role')
    if (q.get('embed') && Number(q.get('focus'))) setFocusLaw(Number(q.get('focus')))
    if (q.get('embed')) { setEmbed({ area: t ?? '', subs: (q.get('subs') ?? '').split('|').filter(Boolean), assign: q.get('assign') ?? '' }); setView('type'); setNoLaw(q.get('nolaw') === '1') }
    if (t) setCat(t); else if (c) { const a = areaForCategory(c); setCat(a ? a.key : c) }
    if (q.get('sign')) setSignOnly(true)
  }, [])

  // Waiting for me opens the exact law: /laws?law=ID (&quiz=1 opens its quiz straight away)
  const deepLaw = useRef(false)
  const [focusLaw, setFocusLaw] = useState<number | null>(null)
  // Once the category is showing, scroll to that exact law (opening any collapsed group around it) and ring it for a few seconds.
  useEffect(() => {
    if (!focusLaw) return
    let tries = 0
    const t = setInterval(() => {
      const el = document.getElementById(`law-${focusLaw}`)
      if (el) {
        clearInterval(t)
        for (let p = el.parentElement; p; p = p.parentElement) if (p instanceof HTMLDetailsElement) p.open = true
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.classList.add('ring-4', 'ring-blue-500')
        setTimeout(() => el.classList.remove('ring-4', 'ring-blue-500'), 5000)
        setFocusLaw(null)
      } else if (++tries > 30) { clearInterval(t); setFocusLaw(null) }
    }, 150)
    return () => clearInterval(t)
  }, [focusLaw])
  useEffect(() => {
    if (initial?.inline || deepLaw.current || !laws) return
    const q = new URLSearchParams(window.location.search); const id = Number(q.get('law'))
    deepLaw.current = true
    if (!id) return
    const l = laws.find(x => x.id === id); if (!l) return
    const a = l.category ? areaForCategory(l.category) : null
    // Embedded from a task's Law chip (/laws?law=ID&embed=1): stay on the topic's rules table (view 'type') and show its law, not the full cards.
    const embedded = !!q.get('embed')
    if (!embedded) setView('topic')
    setCat(a ? a.key : (l.category || UNCATEGORISED))
    if (embedded && a) setEmbed(e => e && !e.area ? { ...e, area: a.key } : e)
    setFocusLaw(id)
    if (q.get('quiz') && (l.quiz_n ?? 0) > 0) setQuizFor(l)
  }, [laws])
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3000) }
  const areas: LawArea[] = useMemo(() => {
    const list = LAW_AREAS.filter(a => canManage || !a.ownerOnly)
    const unc = (laws ?? []).some(l => !l.category)
    return canManage && unc ? [...list, { key: UNCATEGORISED, group: 'Grony Manage' as const, label: UNCATEGORISED, icon: '❓', blurb: 'Tasks and rules added the old way. Give each a category.', match: [] }] : list
  }, [canManage, laws])
  // Voice (the microphone in the hub): a spoken sentence is matched to a tile name first, then to a law's name or code, which opens the search for it.
  useEffect(() => {
    const h = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'page-voice') return
      const text = String(e.data.text ?? '')
      const dests: Dest[] = areas.map(a => ({ label: a.label, names: [a.label, ...a.label.split('/').map(x => x.trim())], run: () => setCat(a.key) }))
      const tile = matchDest(text, dests)
      if (tile) { tile.run(); window.parent.postMessage({ type: 'page-voice-result', handled: true, message: `Opened ${tile.label}` }, window.location.origin); return }
      const said = text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(w => w.length > 2)
      const hit = said.length ? (laws ?? []).some(l => said.every(w => `${l.code ?? ''} ${l.title ?? ''} ${l.text}`.toLowerCase().includes(w))) : false
      if (hit) { setCat(null); setQ(text); window.parent.postMessage({ type: 'page-voice-result', handled: true, message: `Searching tasks and rules for "${text}"` }, window.location.origin); return }
      window.parent.postMessage({ type: 'page-voice-result', handled: false }, window.location.origin)
    }
    window.addEventListener('message', h)
    return () => window.removeEventListener('message', h)
  }, [areas, laws])
  const inEmbed = (l: Law) => { if (!embed) return true; const a = LAW_AREAS.find(x => x.key === embed.area); return !!a && lawInArea(a, l) && (!embed.subs.length || embed.subs.includes(l.subcategory ?? '')) && (!embed.assign || (l.assignment ?? 'all') === embed.assign) }
  const areaLaws = (a: LawArea) => (laws ?? []).filter(l => a.key === UNCATEGORISED ? !l.category : lawInArea(a, l) && (!embed?.subs.length || embed.subs.includes(l.subcategory ?? '')) && (!embed?.assign || (l.assignment ?? 'all') === embed.assign))
  const unsignedIn = (a: LawArea) => !SIGNING ? [] : areaLaws(a).filter(l => l.status !== 'draft' && !(sig?.signed ?? {})[l.id])
  useEffect(() => {
    if (!signOnly || !sig || !laws || cat) return
    const first = areas.find(a => unsignedIn(a).length > 0)
    if (first) setCat(first.key)
    setSignOnly(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signOnly, sig, laws])
  const tiles = areas
  const searching = q.trim().length > 1
  const hits = searching ? (laws ?? []).filter(l => (l.text + ' ' + (l.subcategory ?? '') + ' ' + (l.dos ?? '') + ' ' + (l.donts ?? '')).toLowerCase().includes(q.trim().toLowerCase())) : []

  async function remove(l: Law) {
    if (!confirm(`Delete this ${lawWord(l.law_type)}? It disappears from Tasks and rules and the page it was written on.`)) return
    const r = await fetch(`/api/page-laws/${l.id}`, { method: 'DELETE' })
    if (r.ok) { flash(`${lawWordCap(l.law_type)} deleted`); void load() } else flash('Could not delete')
  }

  async function approve(body: { id?: number; category?: string }) {
    const r = await fetch('/api/page-laws/approve', { method: 'POST', headers: json, body: JSON.stringify(body) }); const d = await r.json().catch(() => ({}))
    if (r.ok) { flash(d.approved ? `Approved ${d.approved}. Tasks now appear on the Me page of the people they are given to.` : 'Tiles created'); void load() } else flash(d.error ?? 'Could not approve')
  }

  async function signLaws(ids: number[]) {
    const r = await fetch('/api/law-signatures', { method: 'POST', headers: json, body: JSON.stringify({ ids }) })
    if (r.ok) { flash(ids.length > 1 ? 'Signed. Thank you.' : 'Signed'); void loadSig() } else flash('Could not sign')
  }
  const WhyBox = ({ w }: { w: Why }) => (
    <div className="mt-2 space-y-1 rounded-lg bg-blue-50 p-2 text-[12px] text-gray-800">
      <p><b>Why it exists:</b> {w.exists}</p><p><b>What it solves:</b> {w.solves}</p><p><b>How it helps the business:</b> {w.helps}</p><p className="text-red-800"><b>If it is not done:</b> {w.loss}</p>
    </div>
  )
  const FlagList = ({ av }: { av?: (typeof AREA_VIDEO)[string] }) => (
    <div className="mt-2 space-y-1 rounded-xl border border-red-200 bg-red-50 p-2">
      <p className="px-1 text-xs font-extrabold uppercase tracking-wide text-red-800">🚩 Every flag and how to fix it{av && <TimeChip t={findChapter(av, 'Now, fix tasks')?.t ?? null} />}</p>
      {LIVE_SALE_FLAGS.map(f => (
        <details key={f.key} className="rounded-lg bg-white">
          <summary className="cursor-pointer px-2 py-1.5 text-sm font-semibold text-gray-900">🚩 {f.label}{av && <TimeChip t={(findChapter(av, '^Flag: ' + f.label) ?? findChapter(av, 'Now, fix tasks'))?.t ?? null} />}</summary>
          <div className="space-y-1 p-2 text-[13px] text-gray-800">
            <p><b>What it means:</b> {f.means}</p><p><b>Why it matters:</b> {f.why}</p>
            <p><b>How to fix it:</b></p><ol className="list-decimal pl-5">{f.fix.map((x, i) => <li key={i}>{x}</li>)}</ol>
          </div>
        </details>
      ))}
    </div>
  )

  const LawCard = ({ l }: { l: Law }) => {
    const sched = scheduleText(l)
    const signedAt = (sig?.signed ?? {})[l.id]
    const av = area ? AREA_VIDEO[area.key] : undefined
    const vlines: Violation[] = parseViolations(l.violations)
    return (
      <div id={`law-${l.id}`} className={`${embed ? 'sm:min-w-[820px]' : 'min-w-[820px]'} overflow-hidden rounded-xl border ${l.status === 'draft' ? 'border-amber-300 bg-amber-50' : 'border-gray-300 bg-white'}`}>
        {l.status === 'draft' && <p className="px-2 pt-1.5 text-[12px] font-extrabold uppercase text-amber-700">Draft: not in force yet. Read it, edit if needed, then approve.</p>}
        <div className={`grid ${COLS} ${embed ? STACK : ''}`}>
          <div className="border-r border-gray-200 p-1.5" style={{ gridRow: `span ${Math.max(1, vlines.length)}` }}>
            {l.code && <span className="mb-0.5 inline-block rounded bg-[#14213D] px-1 py-px text-[12px] font-extrabold text-white">{l.code}</span>}
            <p className="text-[12px] font-extrabold leading-snug text-[#14213D]">{l.title || firstSentence(l.text)}</p>
            {embed && l.text && l.text !== (l.title || firstSentence(l.text)) && <p className="mt-0.5 text-[12px] leading-snug text-gray-800">{l.text}</p>}
            {canManage && <div className="mt-1 flex gap-1">
              {l.status === 'draft' && <button type="button" onClick={() => void approve({ id: l.id })} title="Approve" className="rounded bg-green-600 px-1.5 py-0.5 text-[12px] font-bold text-white">✓</button>}
              <button type="button" onClick={() => setDraft(toDraft(l))} title="Edit" className="rounded bg-blue-50 px-1.5 py-0.5 text-[12px] font-bold text-blue-700">✎</button>
              <button type="button" onClick={() => void remove(l)} title="Delete" className="rounded bg-red-50 px-1.5 py-0.5 text-[12px] font-bold text-red-700">🗑</button>
            </div>}
          </div>
          <div data-lbl="When" className="space-y-1 border-r border-gray-200 p-1.5" style={{ gridRow: `span ${Math.max(1, vlines.length)}` }}>
            <span className={`inline-block rounded-full px-1.5 py-0.5 text-[12px] font-bold ${typeCls[l.law_type] ?? typeCls.standing}`}>{typeName(l.law_type)}</span>
            {canManage && l.law_type === 'recurring' && groups.length > 0 && (() => {
              const inG = groups.find(g => g.items.some(i => i.law_id === l.id))
              return (<select value={inG?.id ?? ''} onChange={e => void setGroupOf(l.id, e.target.value ? Number(e.target.value) : null)} title={`Ask this ${lawWord(l.law_type)} as a question inside a group tile`}
                className={`block w-full rounded border px-1 py-0.5 text-[12px] font-semibold ${inG ? 'border-blue-400 bg-blue-50 text-blue-800' : 'border-gray-300 bg-white text-gray-600'}`}>
                {!inG && <option value="">Add to a group…</option>}
                {groups.map(g => <option key={g.id} value={g.id}>{inG?.id === g.id ? 'In: ' : ''}{g.name}</option>)}
                {inG && <option value="">Take out of the group</option>}
              </select>)
            })()}
            {l.law_type === 'recurring' ? (<>
              <p className={`text-[12px] font-semibold leading-snug ${sched.startsWith('No schedule') ? 'text-amber-800' : 'text-indigo-800'}`}>🗓 {sched || 'Schedule not set yet'}</p>
              <p className="text-[12px] leading-snug text-gray-800">{l.assignment && l.assignment !== 'all' ? `Done by ${assignmentLabel(l.assignment).toLowerCase()}.` : l.audience === 'managers' ? 'A manager does it.' : 'Anyone on shift.'} {({ tick: 'Taps to confirm it is done.', photo: 'Takes a photo and writes a note.', question: 'Answers All good, or Report a problem.', persons: 'Ticks each person at work.' } as Record<string, string>)[l.proof ?? 'tick'] ?? 'Taps to confirm it is done.'} {l.tile_id ? <a href="/standards" className="font-bold text-green-800 underline">Open tile</a> : <span className="text-gray-500">(Tile appears once approved.)</span>}</p>
              {l.tile_id && l.kept && <p className="text-[12px] font-semibold leading-snug text-gray-800">{l.kept.of > 0 ? `Kept ${l.kept.done} of the last ${l.kept.of} working days${l.kept.missed_last ? ' (missed yesterday)' : ''}.` : l.kept.last ? `Last done on ${l.kept.last}.` : 'Not done in the last two weeks.'}</p>}
            </>) : l.law_type === 'app' ? (
              <p className="text-[12px] leading-snug text-gray-800">⚙ The app enforces it itself.</p>
            ) : (
              <p className="text-[12px] leading-snug text-gray-800">{l.reminder === 'login' ? 'Always. Staff are reminded after login (Got it).' : l.reminder === 'first_sale' ? 'Always. Staff are reminded after the first sale (and from 13:30) (Got it).' : 'Always. A standing task; no task or tile.'}</p>
            )}
          </div>
          <div data-lbl="Practice quiz (optional)" className="flex items-center justify-center border-l border-gray-200 p-1 max-sm:order-last max-sm:justify-start max-sm:p-1.5" style={{ gridColumn: 5, gridRow: `1 / span ${Math.max(1, vlines.length)}` }}>
            {l.status !== 'draft' && (l.quiz_n ?? 0) > 0 && sig?.signer ? <button type="button" onClick={() => setQuizFor(l)} className="rounded-md bg-indigo-600 px-1.5 py-1 text-[12px] font-bold text-white">📝 Practice quiz (optional)</button> : (l.quiz_n ?? 0) > 0 ? <span className="text-[12px] text-gray-500">{l.quiz_n} Qs</span> : <span className="text-[12px] text-gray-300">-</span>}
          </div>
          {(SIGNING ? (sig?.staff ?? []) : []).map(n => {
            const done = (sig?.by?.[n] ?? []).includes(l.id)
            const mark = sig?.marks?.[n]?.[l.id]
            return (
              <div key={n} className="flex flex-col items-center justify-center gap-0.5 border-l border-gray-200" style={{ gridColumn: 6 + (SIGNING ? (sig?.staff ?? []) : []).indexOf(n), gridRow: `1 / span ${Math.max(1, vlines.length)}` }}>
                {l.status === 'draft' || (l.audience === 'managers' && !isManagerName(n)) ? <span className="text-[12px] text-gray-300">{l.audience === 'managers' && l.status !== 'draft' ? 'n/a' : '-'}</span>
                  : <>
                    {mark && <span title={`${n}: quiz mark`} className="text-[12px] font-extrabold text-indigo-700">{mark}</span>}
                    {done ? <span title={`${n} signed`} className="text-sm font-extrabold text-green-600">✓</span>
                      : <span className="text-[12px] text-gray-300">·</span>}
                  </>}
              </div>
            )
          })}
          {vlines.length === 0 && <p className="col-span-2 m-1.5 rounded-lg bg-amber-50 p-2 text-[12px] font-semibold text-amber-800">No violation lines yet.{canManage ? ' Edit the task and add what exactly breaks it.' : ''}</p>}
          {vlines.map((v, i) => {
            const how = v.how ? v.how.split('\n').map(x => x.trim()).filter(Boolean) : (i === 0 ? lines(l.dos) : [])
            const ch = av && v.chapter ? findChapter(av, v.chapter) : null
            const last = i === vlines.length - 1
            const shared = l.law_type === 'recurring'
            return (
              <Fragment key={i}>
                <div data-lbl="What to do" className="border-t border-gray-200 p-1.5">
                  {how.length > 0 ? <ol className="list-decimal space-y-0.5 pl-3 text-[12px] leading-snug text-gray-900">{how.map((x, k) => <li key={k}>{x}</li>)}</ol> : <span className="text-[12px] text-gray-300">-</span>}
                  {ch && <button type="button" onClick={() => seek(ch.t)} className="mt-1 rounded-full bg-indigo-600 px-1.5 py-0.5 text-[12px] font-bold text-white">▶ {fmtTime(ch.t)}</button>}
                </div>
                <div data-lbl="If it is broken" className="space-y-1 border-t border-gray-200 p-1.5">
                  <span className="inline-block rounded-full bg-red-600 px-1.5 py-0.5 text-[12px] font-extrabold text-white">{v.dismissal ? 'INSTANT DISMISSAL' : shared ? '⚖ 1' : v.points === 0 ? 'no penalty' : `⚖ ${v.points}`}</span>
                  {shared && <span className="ml-1 text-[12px] leading-tight text-gray-500">to whoever it falls on, if left undone at day end (at most 3 a day)</span>}
                  {!FILLER.test(v.text) && <p className="text-[12px] leading-snug text-gray-900">{v.text}</p>}
                  <p className="text-[12px] leading-snug text-gray-600">{v.record ?? (shared ? 'Added by the app if left undone at day end.' : v.by === 'app' || l.law_type === 'app' ? 'Checked by the app.' : 'A manager logs it.')}</p>
                  {targets.length > 0 && l.status !== 'draft' && !shared && v.by === 'manager' && <button type="button" onClick={() => setLogFor({ law: l, vi: i })} className="rounded-md bg-gray-800 px-1.5 py-0.5 text-[12px] font-bold text-white">Log</button>}
                  {l.not_violation && last && <p className="text-[12px] leading-snug text-green-800"><b>Not a violation:</b> {l.not_violation}</p>}
                </div>
              </Fragment>
            )
          })}
        </div>
        {area?.flags && /^(Fix flags|Every working day the manager fixes at least 5 flags)/i.test(l.text) && <div className="px-2 pb-2"><FlagList av={av} /></div>}
      </div>
    )
  }

  const [oldTiles, setOldTiles] = useState<{ id: number; title: string; section: string; law_id: number | null; created_by: string | null; active: boolean }[]>([])
  const [pick, setPick] = useState<Set<number>>(new Set())
  useEffect(() => {
    setPick(new Set())
    if (!canManage || !cat) { setOldTiles([]); return }
    fetch('/api/daily-checks/tiles').then(r => r.ok ? r.json() : null).then(d => d?.tiles && setOldTiles(d.tiles)).catch(() => {})
  }, [cat, canManage, laws])
  const area = tiles.find(c => c.key === cat) ?? null
  const kwCat = area?.match[0]?.cat
  const kw = kwCat && CATEGORY_KEYWORDS[kwCat] ? new RegExp(CATEGORY_KEYWORDS[kwCat], 'i') : null
  const candidates = kw ? oldTiles.filter(t => t.active && !t.law_id && t.created_by === 'template' && kw.test(t.title)) : []
  async function stopPicked() {
    if (!pick.size || !confirm(`Stop ${pick.size} old tile${pick.size === 1 ? '' : 's'}? Their past records are kept and you can restore them in the Tile Manager.`)) return
    for (const id of pick) await fetch(`/api/daily-checks/${id}`, { method: 'PATCH', headers: json, body: JSON.stringify({ active: false }) })
    flash('Old tiles stopped'); setPick(new Set()); setOldTiles(o => o.map(t => pick.has(t.id) ? { ...t, active: false } : t))
  }
  const catInfo = area
  const catLaws = area ? areaLaws(area) : []
  const blankFor = (a: LawArea): Draft => ({ ...blank(a.match[0]?.cat ?? ''), subcategory: embed?.subs[0] ?? a.addSub ?? a.match[0]?.subs?.[0] ?? '' })
  const subs = Array.from(new Set(catLaws.map(l => l.subcategory ?? 'General')))

  const howtoRows = (a: LawArea, covered: (id: string) => boolean) =>
    (a.howto ?? []).map(id => TOPICS.find(t => t.id === id)).filter((t): t is (typeof TOPICS)[number] => !!t && !covered(t.id))
      .map(t => <details key={t.id} className="rounded-xl border border-gray-200 bg-white"><summary className="flex cursor-pointer items-center gap-2 p-2 text-sm font-semibold text-gray-900"><span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-[12px] font-bold text-gray-500">no video</span><span><span className="mr-1 text-[12px] font-extrabold uppercase text-gray-400">How to</span>{t.title}</span></summary><div className="border-t border-gray-100 p-2">{t.body}</div></details>)

  const areaMedia = area ? (<>
          {AREA_VIDEO[area.key] && area.guide ? (
            <div className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50 p-2">
              <p className="px-1 text-xs font-extrabold uppercase tracking-wide text-indigo-900">🎬 {area.label}: watch, and tap any line below to jump to it</p>
              <GuideVideo page={area.guide} videoRef={vref} onEnded={() => void fetch('/api/law-video', { method: 'POST', headers: json, body: JSON.stringify({ area: area.key, label: area.label + ' video' }) }).catch(() => {})} />
              {area.training && hasTraining(area.training) && <CategoryTraining cat={area.training} result={quizMine[area.training]} onDone={() => void reloadQuiz()} hideVideo />}
            </div>
          ) : area.training && hasTraining(area.training)
            ? <CategoryTraining cat={area.training} result={quizMine[area.training]} onDone={() => void reloadQuiz()} onWatched={() => void fetch('/api/law-video', { method: 'POST', headers: json, body: JSON.stringify({ area: area.key, label: area.label + ' video' }) }).catch(() => {})} />
            : area.guide ? <div className="space-y-1 rounded-2xl border border-indigo-200 bg-indigo-50 p-2"><p className="px-1 text-xs font-extrabold uppercase tracking-wide text-indigo-900">🎬 Watch and learn: {area.label}</p><GuideVideo page={area.guide} /></div> : null}
          {!AREA_VIDEO[area.key] && area.training && hasTraining(area.training) && area.guide && (
            <details className="rounded-xl border border-indigo-200 bg-indigo-50 p-2"><summary className="cursor-pointer text-sm font-bold text-gray-900">▶ How to use this page (video)</summary><div className="mt-2"><GuideVideo page={area.guide} /></div></details>
          )}
  </>) : null

  const hasMedia = !!area && !!(area.guide || (area.training && hasTraining(area.training)))
  // On the phone the laws open in a sheet over the page, so say which page's laws these are.
  const embedTitle = embed && area ? (
    <div className="mb-2 flex items-center gap-2 rounded-xl bg-[#14213D] px-3 py-2 text-white">
      <span className="text-2xl">{area.icon}</span>
      <div className="min-w-0"><p className="truncate text-[17px] font-extrabold leading-tight">{area.label}</p><p className="truncate text-[12px] font-semibold text-white/70">Laws for this page{embed.subs.length ? ` · ${embed.subs.join(', ')}` : ''}</p></div>
    </div>) : null
  const mediaBar = hasMedia ? (
    <div className="mb-2 grid grid-cols-2 gap-1">
      {([['laws', '⚖ Tasks and rules'], ['video', '🎬 Video']] as const).map(([k, label]) => (
        <button key={k} type="button" onClick={() => setMediaTab(k)} className={`rounded-xl px-2 py-2 text-sm font-bold ${mediaTab === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{label}</button>
      ))}
    </div>) : null
  if (hasMedia && mediaTab === 'video') return <div className={`mx-auto px-3 pb-24 pt-3 ${embed ? 'max-w-none' : 'max-w-3xl'}`}>{embedTitle}{mediaBar}<div className="max-w-2xl sm:[&_video]:max-h-[300px] sm:[&_video]:w-auto sm:[&_video]:mx-auto">{areaMedia}</div></div>

  return (
    <div className={`mx-auto px-3 pb-24 pt-3 ${embed ? 'max-w-none' : 'max-w-3xl'}`}>
      {!embed && canManage && <a href="/laws/groups" className="mb-2 block rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-bold text-blue-800">Question groups: build opening, closing and other question sets from the tasks and rules →</a>}
      {!embed && <div className="mb-2 grid grid-cols-3 gap-1">
        {([['topic', '📚 By topic'], ['type', '🕐 By type and when'], ['role', '👤 By role']] as const).map(([k, label]) => (
          <button key={k} type="button" onClick={() => { setView(k); setQ(''); if (k !== 'topic' && !embed) setCat(null) }} className={`rounded-xl px-1 py-2 text-xs font-bold ${view === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{label}</button>
        ))}
      </div>}
      {view === 'role' && laws && (() => {
        const all = laws.filter(l => (l.status !== 'draft' || canManage) && inEmbed(l))
        const groups = ASSIGNMENTS.filter(a => a.key !== 'all').map(a => [a.label, all.filter(l => assignmentList(l.assignment ?? 'all')[0] === a.key).sort((x, y) => (x.law_time ?? '99').localeCompare(y.law_time ?? '99') || x.id - y.id), true] as [string, Law[], boolean])
          .concat([['Everyone clocked in', all.filter(l => (l.assignment ?? 'all') === 'all'), false]])
        const table = (list: Law[]) => (
          <div className="space-y-2 overflow-x-auto">
            <div className={`grid min-w-[820px] ${embed ? 'max-sm:hidden' : ''} rounded-lg bg-[#14213D] px-1.5 py-1.5 text-[12px] font-extrabold uppercase text-white ${COLS}`}>{HEAD.map(h => <span key={h}>{h}</span>)}{(SIGNING ? (sig?.staff ?? ['grony', 'bino', 'joe', 'james']) : []).map(n => <span key={n}>{n.slice(0, 3)}</span>)}</div>
            {list.map(l => <LawCard key={l.id} l={l} />)}
          </div>)
        return (
          <div className="space-y-4">
            <p className="text-[12px] text-gray-500">The laws by who does them: the Opener (first to clock in), the Closer (last to clock out), the manager (Joe), and everyone. Change who does a law in its editor.</p>
            {groups.map(([title, list, open]) => open ? (
              <div key={title}>
                <p className="mb-1 text-xs font-extrabold uppercase tracking-wide text-[#14213D]">{title} ({list.length})</p>
                {list.length ? table(list) : <p className="rounded-lg bg-gray-50 p-2 text-xs text-gray-500">No tasks and rules are assigned to this role.</p>}
              </div>
            ) : (
              <details key={title} className="rounded-xl border border-gray-200 bg-white p-2">
                <summary className="cursor-pointer text-sm font-bold text-gray-900">{title} ({list.length})</summary>
                <div className="mt-2">{table(list)}</div>
              </details>
            ))}
          </div>)
      })()}
      {view === 'type' && laws && (() => {
        const all = laws.filter(l => (l.status !== 'draft' || canManage) && inEmbed(l) && sfMatch(l))
        const dayKey = (l: Law) => (l.days ? l.days.split(',')[0] : '')
        // In an area page each weekday is its own heading ("Every Wednesday"), not just "Weekly".
        const byTime = (x: Law, y: Law) => (x.law_time ?? '99').localeCompare(y.law_time ?? '99') || x.id - y.id
        const weeklyGroups = (list: Law[]): [string, Law[]][] => [
          ...DAY_CODES.filter(d => list.some(l => dayKey(l) === d)).map(d => [`Every ${DAY_NAMES[d]}, by time`, list.filter(l => dayKey(l) === d).sort(byTime)] as [string, Law[]]),
          ...(list.some(l => !DAY_CODES.includes(dayKey(l) as never)) ? [['Weekly: day not set yet', list.filter(l => !DAY_CODES.includes(dayKey(l) as never)).sort(byTime)] as [string, Law[]]] : []),
        ]
        const ofType = (t: string) => all.filter(l => l.law_type === t)
        const recLaws = all.filter(l => l.law_type === 'recurring')
        // Order: flags, recurring tasks, weekly targets, app rules, standing rules. A big heading starts each type (the third item).
        const groups: [string, Law[], string?][] = [
          ['', ofType('flag').sort((a, b) => (a.subcategory ?? '').localeCompare(b.subcategory ?? '') || a.id - b.id), `Fix tasks (${ofType('flag').length}): the app watches each one. The manager fixes what it fix tasks.`],
          [embed ? 'Every day, by time' : 'Daily: every day, by time', all.filter(l => l.law_type === 'recurring' && l.frequency === 'daily').sort((a, b) => (a.law_time ?? '99').localeCompare(b.law_time ?? '99') || a.id - b.id), `Recurring tasks (${recLaws.length}): done on a schedule. Each becomes a task on Today.`],
          ...(embed ? weeklyGroups(all.filter(l => l.law_type === 'recurring' && l.frequency === 'weekly')) : [['Weekly: by day, then time', all.filter(l => l.law_type === 'recurring' && l.frequency === 'weekly').sort((a, b) => DAY_CODES.indexOf(dayKey(a) as never) - DAY_CODES.indexOf(dayKey(b) as never) || (a.law_time ?? '99').localeCompare(b.law_time ?? '99'))] as [string, Law[]]]),
          [embed ? 'Every month or year, by time' : 'Monthly and yearly', all.filter(l => l.law_type === 'recurring' && l.frequency !== 'daily' && l.frequency !== 'weekly').sort((a, b) => (a.law_time ?? '99').localeCompare(b.law_time ?? '99') || a.id - b.id)],
          ['', ofType('target'), `Weekly targets (${ofType('target').length}): a number each person reaches every week, Monday to Sunday.`],
          ['', ofType('app'), `App-enforced rules (${ofType('app').length}): the app checks these itself.`],
          ['', ofType('standing'), `Standing rules (${ofType('standing').length}): always apply. No task, no tile.`],
        ]
        return (
          <div className="space-y-4">
            {embed && embedTitle}
            {embed && mediaBar}
            {embed && canManage && area && <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setDraft(blankFor(area))} className="rounded-lg bg-green-600 px-3 py-1.5 text-sm font-bold text-white">+ Add task</button>
              {all.some(l => l.status === 'draft') && <button type="button" onClick={() => { const ds = all.filter(l => l.status === 'draft'); if (confirm(`Approve all ${ds.length} draft tasks and rules here? Their tasks go into the checklist.`)) void (async () => { for (const l of ds) await approve({ id: l.id }) })() }} className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-bold text-white">Approve all drafts ({all.filter(l => l.status === 'draft').length})</button>}
            </div>}
            {embed && noLaw && <p className="rounded-lg bg-amber-50 px-2 py-1.5 text-[13px] leading-snug text-amber-900"><b>This fix task has no task yet.</b> Use + Add task below to write the task behind it. It then shows here and on its task in Me.</p>}
            {embed && area && area.key !== UNCATEGORISED && (
              <div className="flex flex-wrap items-center gap-1.5 text-[12px] font-bold">
                {([['all', 'All tasks and rules'], ['done', `✅ Done ${rec?.done.length ?? '…'}`], ['missed', `⚠ Not done ${rec?.missed.length ?? '…'}`], ['viol', `⚖ Violations ${rec?.points.length ?? '…'}`]] as const).map(([k, t]) => (
                  <button key={k} type="button" onClick={() => setSf(k)} className={`rounded-full px-3 py-1.5 ${sf === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{t}</button>
                ))}
                <span className="text-[11px] font-semibold text-gray-500">last 30 days{rec ? '' : ' · loading'}</span>
              </div>
            )}
            {embed && <p className="rounded-lg bg-red-50 px-2 py-1.5 text-[12px] leading-snug text-red-900"><b>Penalty points add up.</b> Warnings at {WARN_AT.join(' and ')} points; {tiersText()}. A clean week removes {FADE_POINTS} points.</p>}
            {embed ? null : <p className="text-[12px] text-gray-500">The same tasks and rules, arranged by type and by when they are done. Change a task here and it changes everywhere, including its task in Me.</p>}
            {embed && all.length === 0 && <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-500">No laws here yet.{canManage ? ' Use + Add task to write the first one.' : ''}</p>}
            {groups.filter(([, list]) => list.length).map(([title, list, banner]) => (
              <div key={title || banner}>
                {banner && <h3 className="mb-1.5 mt-1 rounded-lg bg-[#14213D] px-3 py-2 text-[13px] font-extrabold leading-snug text-white">{banner}</h3>}
                {title && <p className="mb-1 text-xs font-extrabold uppercase tracking-wide text-[#14213D]">{title} ({list.length})</p>}
                <div className="space-y-2 overflow-x-auto">
                  <div className={`grid min-w-[820px] ${embed ? 'hidden' : ''} rounded-lg bg-[#14213D] px-1.5 py-1.5 text-[12px] font-extrabold uppercase text-white ${COLS}`}>{HEAD.map(h => <span key={h}>{h}</span>)}{(SIGNING ? (sig?.staff ?? ['grony', 'bino', 'joe', 'james']) : []).map(n => <span key={n}>{n.slice(0, 3)}</span>)}</div>
                  {embed && <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,0.95fr)] sm:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1.8fr)] gap-2 px-2 text-[11px] font-extrabold uppercase text-gray-500"><span>Task</span><span>Days and time</span><span>Who and more</span><span>Staff taps</span><span className="hidden sm:block">If broken</span></div>}
                  {embed ? list.map(l => {
                    const ds = (l.days ?? '').split(',').map(x => x.trim()).filter(Boolean)
                    const days = l.law_type === 'standing' ? 'Always' : l.law_type === 'app' ? 'Always' : l.law_type === 'flag' ? 'Every working day' : l.law_type === 'target' ? 'Every week (Mon to Sun)' : l.frequency === 'weekly' ? `Every ${ds.map(d => DAY_NAMES[d]).join(' and ') || 'week'}` : l.frequency === 'monthly' || l.frequency === 'yearly' ? (l.month_day ? `Day ${l.month_day} of the ${l.frequency === 'yearly' ? 'year' : 'month'}` : l.frequency === 'yearly' ? 'Every year' : 'Every month') : ds.length === 0 || ds.length >= 7 ? 'Every day' : ds.map(d => DAY_NAMES[d].slice(0, 3)).join(', ')
                    const who = l.assignment && l.assignment !== 'all' ? assignmentLabel(l.assignment) : l.audience === 'managers' ? 'A manager' : 'Anyone on shift'
                    return (
                    <div key={l.id} id={`law-${l.id}`} className={`grid grid-cols-[minmax(0,1.3fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,0.95fr)] sm:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1.8fr)] gap-2 rounded-lg border p-2 ${l.status === 'draft' ? 'border-amber-300 bg-amber-50' : 'border-gray-200 bg-white'}`}>
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold leading-snug text-gray-900">{l.text || l.title}</p>
                        {l.status === 'draft' && <p className="text-[11px] font-extrabold uppercase text-amber-700">Draft: not in force yet</p>}
                      </div>
                      <div className="min-w-0 text-[12px] leading-snug">
                        <p className="text-[14px] font-bold tabular-nums text-indigo-800">{l.law_time ?? '-'}</p>
                        <p className="text-gray-700">{days}</p>
                        {l.minutes ? <p className="text-gray-500">{l.minutes} min</p> : null}
                      </div>
                      <div className="min-w-0 text-[12px] leading-snug text-gray-700">
                        <p className="font-semibold text-gray-900">{who}</p>
                        <p>{l.law_type === 'recurring' ? 'Recurring task' : l.law_type === 'standing' ? 'Standing rule' : l.law_type === 'target' ? 'Weekly target' : l.law_type === 'flag' ? 'Fix task' : 'App rule'}</p>
                      </div>
                      <div className="min-w-0 text-[12px] leading-snug text-gray-700">
                        <p className="font-semibold text-gray-900">{l.law_type === 'flag' ? (l.flag_per_day ? `Fix ${Number(l.flag_per_day)} a day` : 'Fix them as they appear') : l.law_type === 'target' ? `${Number(l.target_n)} ${(TARGET_MEASURES.find(m => m.key === l.target_measure)?.unit ?? '')} a week` : l.law_type !== 'recurring' ? 'No task' : l.proof === 'photo' ? 'Photo and note' : l.proof === 'question' ? 'All good / Report a problem' : l.proof === 'persons' ? 'Tick each person' : 'Done'}</p>
                        {l.law_type === 'recurring' && l.proof !== 'question' && <p className="text-gray-500">or Not done, with a reason</p>}
                        {canManage && <div className="mt-1 flex gap-1">
                          {l.status === 'draft' && <button type="button" onClick={() => void approve({ id: l.id })} title="Approve" className="rounded bg-green-600 px-2 py-1 text-[12px] font-bold text-white">✓</button>}
                          <button type="button" onClick={() => setDraft(toDraft(l))} title="Edit days, time and who" className="rounded bg-blue-50 px-2 py-1 text-[12px] font-bold text-blue-700">✎</button>
                          <button type="button" onClick={() => void remove(l)} title={`Delete this ${lawWord(l.law_type)}`} aria-label={`Delete this ${lawWord(l.law_type)}`} className="rounded bg-red-50 px-2 py-1 text-[12px] font-bold text-red-700">🗑</button>
                        </div>}
                      </div>
                      {l.law_type !== 'app' && <div className="col-span-4 rounded-md bg-red-50 px-2 py-1 sm:col-span-1 text-[12px] leading-snug text-red-900">
                        <b className="sm:hidden">If broken:</b>{' '}
                        {l.law_type === 'recurring'
                          ? (() => { const w = parseViolations(l.violations)[0]?.points ?? l.points ?? 1; return w === 0 ? <b>No penalty.</b> : <>⚖ <b>{w} point{w === 1 ? '' : 's'}</b> to whoever it falls on, if it is left undone at day end (at most {MISSED_DAILY_CAP} points a day). The checklist records it automatically.</> })()
                          : (() => { const vs = parseViolations(l.violations); return vs.length ? vs.map((v, k) => <span key={k}>{k > 0 ? ' ' : ''}{v.dismissal ? <b>Dismissal.</b> : v.points === 0 ? <b>No penalty.</b> : <>⚖ <b>{v.points} point{v.points === 1 ? '' : 's'}</b>.</>} {v.by === 'app' ? 'The app checks it.' : 'A manager sees it in the shop or on CCTV and logs it with a note.'}</span>) : <>⚖ <b>{l.points ?? 1} point{(l.points ?? 1) === 1 ? '' : 's'}</b>. A manager sees it in the shop or on CCTV and logs it with a note.</> })()}
                      </div>}
                      {rec && (() => {
                        const s = stat(l.id), last = s.d[0], vs = parseViolations(l.violations)
                        const canLog = targets.length > 0 && l.status !== 'draft' && l.law_type !== 'recurring'
                        return (
                          <div className="col-span-4 flex flex-wrap items-center gap-1.5 text-[12px] sm:col-span-5">
                            {last && <span className="rounded-full bg-green-50 px-2 py-0.5 font-semibold text-green-800">✅ Last done {last.day} · <span className="capitalize">{last.recorded_by}</span></span>}
                            {s.m.length > 0 && <span className="rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-700">⚠ Not done {s.m.length}×</span>}
                            {s.p.length > 0 && <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-800">⚖ {s.p.length} violation{s.p.length === 1 ? '' : 's'} recorded</span>}
                            {!last && s.m.length === 0 && s.p.length === 0 && <span className="rounded-full bg-gray-100 px-2 py-0.5 font-semibold text-gray-500">{l.law_type === 'recurring' ? 'Nothing recorded in 30 days' : 'No penalties recorded in 30 days'}</span>}
                            {l.law_type === 'target' && l.target_measure === 'counts' && (
                              <button type="button" onClick={() => window.parent.postMessage({ type: 'open-counts' }, window.location.origin)} className="rounded-md bg-blue-600 px-2 py-1 text-[12px] font-bold text-white">Items to count now →</button>
                            )}
                            {l.law_type === 'flag' && l.flag_key && (<>
                              <span className={`rounded-full px-2 py-0.5 font-semibold ${(flagCounts[l.flag_key] ?? 0) > 0 ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>{flagCounts[l.flag_key] ?? '…'} open</span>
                              {(flagCounts[l.flag_key] ?? 0) > 0 && <button type="button" onClick={() => window.parent.postMessage({ type: 'open-flag', key: l.flag_key }, window.location.origin)} className="rounded-md bg-blue-600 px-2 py-1 text-[12px] font-bold text-white">Open the {flagCounts[l.flag_key]} flagged items →</button>}
                            </>)}
                            {canLog && vs.map((v, i) => v.by === 'manager' && v.points > 0 ? (
                              <button key={i} type="button" onClick={() => setLogFor({ law: l, vi: i })} className="rounded-md bg-gray-800 px-2 py-1 text-[12px] font-bold text-white">⚖ Record violation{vs.filter(x => x.by === 'manager' && x.points > 0).length > 1 ? `: ${v.text.slice(0, 28)}` : ''}</button>
                            ) : null)}
                          </div>
                        )
                      })()}
                      {rec && (() => {
                        const st = stat(l.id)
                        const short = (t: string) => t.replace(/\s*\(the law:[^)]*\)/i, '').replace(/ on \d{4}-\d{2}-\d{2}/, '').trim()
                        const rows = [...st.d.map(x => ({ day: x.day, t: `✅ ${fmtDay(x.day)} · ${cap(x.recorded_by)}` })), ...st.m.map(x => ({ day: x.day, t: `⚠ ${fmtDay(x.day)} · ${cap(x.owner ?? 'nobody')} · ${x.reason ?? 'not done'}` })), ...st.p.map(x => ({ day: x.day, t: `⚖ ${fmtDay(x.day)} · ${cap(x.staff)} · ${x.points} pt · ${short(x.reason)}` }))].sort((x, y) => y.day.localeCompare(x.day))
                        if (!rows.length) return null
                        const months = Array.from(new Set(rows.map(r => r.day.slice(0, 7))))
                        return (
                          <details className="col-span-4 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1 sm:col-span-5">
                            <summary className="cursor-pointer text-[13px] font-bold text-gray-800">Record ({rows.length}) <span className="font-normal text-gray-500">· last 30 days</span></summary>
                            <div className="space-y-1.5 pt-1.5 text-[12px] leading-snug text-gray-800">
                              {months.map(m => (
                                <div key={m}>
                                  {months.length > 1 && <p className="text-[11px] font-extrabold uppercase text-gray-500">{new Date(`${m}-01T12:00:00`).toLocaleString('en-GB', { month: 'long', year: 'numeric' })}</p>}
                                  <ul className="space-y-0.5">{rows.filter(r => r.day.startsWith(m)).slice(0, 40).map((r, k) => <li key={k}>{r.t}</li>)}</ul>
                                </div>
                              ))}
                            </div>
                          </details>
                        )
                      })()}
                      <details className="col-span-4 border-t border-gray-100 pt-1 sm:col-span-5">
                        <summary className="cursor-pointer text-[12px] font-semibold text-blue-700">Details: steps, penalty, why</summary>
                        <div className="space-y-1.5 pt-1.5 text-[12px] leading-snug text-gray-800">
                          {lines(l.dos).length > 0 && <div><b>Do:</b><ol className="list-decimal pl-4">{lines(l.dos).map((x, k) => <li key={k}>{x}</li>)}</ol></div>}
                          {lines(l.donts).length > 0 && <div><b className="text-red-800">Do not:</b><ul className="list-disc pl-4">{lines(l.donts).map((x, k) => <li key={k}>{x}</li>)}</ul></div>}
                          {l.not_violation && <p className="text-green-800"><b>Not a violation:</b> {l.not_violation}</p>}
                          {l.tile_id && l.kept && <p className="font-semibold">{l.kept.of > 0 ? `Kept ${l.kept.done} of the last ${l.kept.of} working days${l.kept.missed_last ? ' (missed yesterday)' : ''}.` : l.kept.last ? `Last done on ${l.kept.last}.` : 'Not done in the last two weeks.'}</p>}
                          {(() => { const wy = whyFor(l.category ?? null, l.subcategory ?? null); return wy ? <WhyBox w={wy} /> : null })()}
                          {l.status !== 'draft' && (l.quiz_n ?? 0) > 0 && (sig?.signer ? <button type="button" onClick={() => setQuizFor(l)} className="rounded-md bg-indigo-600 px-2 py-1 text-[12px] font-bold text-white">📝 Practice quiz (optional)</button> : <p className="text-gray-500">{l.quiz_n} practice questions</p>)}
                        </div>
                      </details>
                    </div>) }) : list.map(l => <LawCard key={l.id} l={l} />)}
                </div>
              </div>))}
          </div>)
      })()}
      {view === 'type' && embed && rec && (() => {
        const o = [...rec.done.filter(x => !x.law_id).map(x => ({ day: x.day, t: `✅ ${x.day} · ${x.recorded_by} · ${x.title}` })), ...rec.missed.filter(x => !x.law_id).map(x => ({ day: x.day, t: `⚠ ${x.day} · ${x.owner ?? 'nobody'} · ${x.title}${x.reason ? ` · ${x.reason}` : ''}` })), ...rec.points.filter(x => !x.law_id).map(x => ({ day: x.day, t: `⚖ ${x.day} · ${x.staff} · ${x.points} pt · ${x.reason}` }))].sort((a, b) => b.day.localeCompare(a.day))
        return o.length && sf === 'all' ? (
          <details className="mt-3 rounded-xl border border-gray-200 bg-white p-2">
            <summary className="cursor-pointer text-[13px] font-bold text-gray-700">Other records, not tied to one law ({o.length})</summary>
            <ul className="space-y-1 pt-2 text-[12px] text-gray-800">{o.slice(0, 60).map((r, k) => <li key={k}>{r.t}</li>)}</ul>
          </details>
        ) : null
      })()}
      {view === 'topic' && !embed && <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search all tasks and rules, for example personal number" className="mb-3 w-full rounded-xl border border-gray-300 p-2.5 text-sm" />}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!laws && !error && <p className="text-sm text-gray-400">Loading…</p>}

      {laws && view === 'topic' && searching && (
        <div className="space-y-2">
          <p className="text-[12px] text-gray-500">{hits.length} law{hits.length === 1 ? '' : 's'} found</p>
          {hits.map(l => (<div key={l.id}><button type="button" onClick={() => { setQ(''); setCat((tiles.find(a => lawInArea(a, l)) ?? { key: UNCATEGORISED }).key) }} className="mb-0.5 text-[12px] font-bold text-blue-700 underline">{l.category ?? UNCATEGORISED}{l.subcategory ? ` › ${l.subcategory}` : ''}</button><LawCard l={l} /></div>))}
        </div>
      )}

      {laws && view === 'topic' && !searching && !cat && (
        <div className="space-y-4">
          {SIGNING && sig?.signer && (sig?.unsigned ?? 0) > 0 && <div className="rounded-xl border border-amber-300 bg-amber-50 p-2 text-sm font-semibold text-amber-900">✍ You have {sig?.unsigned} law{sig?.unsigned === 1 ? '' : 's'} to sign. Open a tile marked to sign and sign each law.</div>}
          {(['Grony Cash', 'Grony Manage'] as const).map(group => (
            <div key={group}>
              <p className="mb-1 text-xs font-extrabold uppercase tracking-wide text-[#14213D]">{group}{group === 'Grony Cash' ? ' (the sidebar pages)' : ' (running the shop)'}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {tiles.filter(a => a.group === group).map(c => {
                  const list = areaLaws(c)
                  const sched = list.filter(l => l.law_type === 'recurring').length
                  const live = list.filter(l => l.status !== 'draft')
                  const todo = unsignedIn(c).length
                  const t = c.training && hasTraining(c.training) ? c.training : null
                  return (
                    <button key={c.key} type="button" onClick={() => setCat(c.key)} className="flex min-h-[130px] flex-col items-center rounded-2xl border-2 border-gray-200 bg-white p-3 text-center active:opacity-70">
                      <span className="text-4xl leading-none">{c.icon}</span>
                      <span className="mt-2 text-sm font-bold leading-tight text-gray-900">{c.label}</span>
                      <span className="mt-1 text-[12px] leading-tight text-gray-500">{c.blurb}</span>
                      {(t || c.video) && <span className={`mt-1 rounded-full px-2 py-0.5 text-[12px] font-bold bg-indigo-100 text-indigo-800`}>🎬 Video</span>}
                      <span className="mt-auto pt-2 text-[12px] font-bold text-[#14213D]">{live.length} law{live.length === 1 ? '' : 's'}{sched ? ` · ${sched} scheduled` : ''}</span>
                      {sig?.signer && todo > 0 && <span className="text-[12px] font-extrabold text-amber-700">✍ {todo} to sign</span>}
                      {list.some(l => l.status === 'draft') && canManage && <span className="text-[12px] font-extrabold text-amber-700">{list.filter(l => l.status === 'draft').length} draft{list.filter(l => l.status === 'draft').length === 1 ? '' : 's'} to approve</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {laws && view === 'topic' && !searching && cat && area && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            {!embed && <button type="button" onClick={() => setCat(null)} className="text-sm font-semibold text-blue-700">&larr; All laws</button>}
            {canManage && catLaws.some(l => l.status === 'draft') && <button type="button" onClick={() => { const ds = catLaws.filter(l => l.status === 'draft'); if (confirm(`Approve all ${ds.length} draft tasks and rules in ${area.label}? They then appear on the Me page of the people they are given to, and the old tiles they replace are stopped.`)) void (async () => { for (const l of ds) await approve({ id: l.id }) })() }} className="ml-auto rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-bold text-white">Approve all drafts ({catLaws.filter(l => l.status === 'draft').length})</button>}
            {canManage && area.key !== UNCATEGORISED && <button type="button" onClick={() => setDraft(blankFor(area))} className="rounded-lg bg-green-600 px-3 py-1.5 text-sm font-bold text-white">+ Add task</button>}
          </div>
          {!embed && <div className="flex items-center gap-2"><span className="text-3xl">{area.icon}</span><div><p className="text-lg font-bold text-[#14213D]">{area.label}</p><p className="text-xs text-gray-500">{area.blurb}</p></div></div>}
          {mediaBar}
          {sig?.signer && (() => { const todo = unsignedIn(area); return todo.length > 0 ? <button type="button" onClick={() => void signLaws(todo.map(l => l.id))} className="w-full rounded-xl bg-green-600 py-2.5 text-sm font-bold text-white">✍ I have read all {todo.length} laws here and will follow them. Sign all</button> : null })()}
          {AREA_VIDEO[area.key] && (() => {
            const av = AREA_VIDEO[area.key]
            const live = catLaws.filter(l => l.status !== 'draft' || canManage)
            const byTime = (list: Law[]) => [...list].sort((a, b) => (lawTime(av, a) ?? 99999) - (lawTime(av, b) ?? 99999) || a.id - b.id)
            const sorted = byTime(live.filter(l => l.audience !== 'managers')), mgrSorted = byTime(live.filter(l => l.audience === 'managers'))
            const extra = howtoRows(area, id => !!area.howtoRe?.[id] && !!findChapter(av, area.howtoRe[id]))
            return (
              <div className="space-y-2">
                <div className="space-y-2 overflow-x-auto">
                  <div className={`grid min-w-[820px] ${embed ? 'max-sm:hidden' : ''} rounded-lg bg-[#14213D] px-1.5 py-1.5 text-[12px] font-extrabold uppercase text-white ${COLS}`}>{HEAD.map(h => <span key={h}>{h}</span>)}{(SIGNING ? (sig?.staff ?? ['grony', 'bino', 'joe', 'james']) : []).map(n => <span key={n} title={n} className="text-center">{SIGN_NAMES[n] ?? n.slice(0, 3)}</span>)}</div>
                  {sorted.map(l => <LawCard key={l.id} l={l} />)}
                </div>
                {mgrSorted.length > 0 && <ManagerSection area={area} laws={mgrSorted} Card={LawCard} />}
                <details className="rounded-xl border border-gray-200 bg-white p-2">
                  <summary className="cursor-pointer text-sm font-bold text-gray-900">Video transcript, with times</summary>
                  <div className="mt-1 space-y-1">{av.chapters.map(c => (
                    <div key={c.t} className="flex items-start gap-2 text-[12px]">
                      <button type="button" onClick={() => seek(c.t)} className="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-[12px] font-bold text-white">▶ {fmtTime(c.t)}</button>
                      <span><b className="text-gray-900">{c.title}.</b> <span className="text-gray-700">{c.text}</span></span>
                    </div>))}</div>
                </details>
                {extra.length > 0 && <details className="rounded-xl border border-gray-200 bg-white p-2"><summary className="cursor-pointer text-sm font-bold text-gray-900">More how to (text only, not in the video)</summary><div className="mt-1 space-y-1">{extra}</div></details>}
              </div>
            )
          })()}
          {!AREA_VIDEO[area.key] && (() => { const rows = howtoRows(area, () => false); return rows.length > 0 ? <div className="space-y-1 rounded-2xl border border-gray-200 bg-white p-2"><p className="px-1 text-xs font-extrabold uppercase tracking-wide text-[#14213D]">How to</p>{rows}</div> : null })()}
          {!AREA_VIDEO[area.key] && Array.from(new Set(catLaws.filter(l => l.audience !== 'managers').map(l => l.subcategory ?? 'General'))).map(sub => (
            <div key={sub} className="overflow-x-auto">
              <p className="mb-1 text-xs font-extrabold uppercase tracking-wide text-[#14213D]">{sub}</p>
              {(() => { const wy = whyFor(catLaws.find(x => (x.subcategory ?? 'General') === sub)?.category ?? null, sub === 'General' ? null : sub); return wy ? <p className="mb-1.5 rounded-lg bg-gray-50 px-2 py-1 text-[12px] leading-snug text-gray-700"><b>Why:</b> {wy.exists} <b className="text-red-800">If not done:</b> <span className="text-red-800">{wy.loss}</span></p> : null })()}
              <div className="space-y-2"><div className={`grid min-w-[820px] ${embed ? 'max-sm:hidden' : ''} rounded-lg bg-[#14213D] px-1.5 py-1.5 text-[12px] font-extrabold uppercase text-white ${COLS}`}>{HEAD.map(h => <span key={h}>{h}</span>)}{(SIGNING ? (sig?.staff ?? ['grony', 'bino', 'joe', 'james']) : []).map(n => <span key={n} title={n} className="text-center">{SIGN_NAMES[n] ?? n.slice(0, 3)}</span>)}</div>{catLaws.filter(l => l.audience !== 'managers' && (l.subcategory ?? 'General') === sub).sort((a, b) => typeRank(a.law_type) - typeRank(b.law_type)).map(l => <LawCard key={l.id} l={l} />)}</div>
            </div>
          ))}
          {!AREA_VIDEO[area.key] && catLaws.some(l => l.audience === 'managers') && <ManagerSection area={area} laws={catLaws.filter(l => l.audience === 'managers')} Card={LawCard} />}
          {canManage && candidates.length > 0 && (
            <details className="rounded-xl border border-gray-300 bg-gray-50">
              <summary className="cursor-pointer px-3 py-2 text-sm font-bold text-gray-900">Old checklist tiles that may be replaced by these laws ({candidates.length})</summary>
              <div className="space-y-1 p-2">
                <p className="text-[12px] text-gray-600">These came from the old Standards list and have no task behind them. Tick the ones the tasks and rules above now cover, then stop them. Nothing is stopped until you confirm.</p>
                <div className="max-h-72 space-y-1 overflow-y-auto">{candidates.map(t => (
                  <label key={t.id} className="flex items-start gap-2 rounded-lg bg-white p-2 text-xs"><input type="checkbox" checked={pick.has(t.id)} onChange={() => setPick(p => { const n = new Set(p); n.has(t.id) ? n.delete(t.id) : n.add(t.id); return n })} className="mt-0.5" /><span><b className="text-gray-500">{t.section}</b> · {t.title}</span></label>
                ))}</div>
                <button type="button" disabled={!pick.size} onClick={() => void stopPicked()} className="w-full rounded-xl bg-red-600 py-2 text-sm font-bold text-white disabled:opacity-40">Stop {pick.size || ''} selected tile{pick.size === 1 ? '' : 's'}</button>
              </div>
            </details>
          )}
          {catLaws.length === 0 && <p className="text-sm text-gray-400">No laws in this category yet.{canManage ? ' Use + Add task.' : ''}</p>}
        </div>
      )}

      {quizFor && <LawQuiz law={quizFor} onClose={() => setQuizFor(null)} onDone={() => { void loadSig() }} />}
      {logFor && <LogViolation target={logFor} targets={targets} onClose={() => setLogFor(null)} onDone={m => { flash(m); setLogFor(null); setRecTick(t => t + 1) }} />}
      {draft && <Editor d={draft} tasks={(laws ?? []).filter(l => l.law_type === 'recurring' && l.status !== 'draft').map(l => ({ id: l.id, text: l.text }))} subs={Array.from(new Set((laws ?? []).map(l => l.subcategory).filter(Boolean) as string[]))} onClose={() => setDraft(null)} onSaved={m => { flash(m); setDraft(null); void load() }} />}
      {msg && <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-gray-900 px-4 py-2 text-sm text-white">{msg}</div>}
    </div>
  )
}

function Editor({ d: start, subs, tasks, onClose, onSaved, inline, lockType, kind, fix }: { fix?: { link?: { listKey: string; chipKey: string }; textKey: string; howText?: string; fallback: string; isCheck: boolean; showCheck: boolean; managersOnly?: boolean; showNames?: boolean; exclude?: { value: FixExclusion; options: { types: string[]; gmc: string[]; groups: string[]; items: { id: number; name: string }[] } }; cols?: { key: string; label: string; on: boolean }[]; onSaved: () => void }; d: Draft; subs: string[]; tasks: { id: number; text: string }[]; onClose: () => void; onSaved: (m: string) => void; inline?: boolean; lockType?: boolean; kind?: 'task' | 'rule' }) {   // kind: opened from the Tasks section or from the Rules list: only that kind is offered
  const [d, setD] = useState<Draft>(start)
  const [act, setAct] = useState<{ key: string; done: string; n: string }>({ key: '', done: 'cleared', n: '5' })   // the rows of a fix task this scheduled task is about (setting task_activity)
  const [penalty, setPenalty] = useState(() => !(start.violations.length > 0 && start.violations.every(v => String(v.points) === '0')))   // does missing it cost points? (a clock-in hold needs none)
  const [people, setPeople] = useState<string[]>([])   // names to choose from for "One named person"
  useEffect(() => { void fetch('/api/flag-owners', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const d0 = j?.owners ? j : j?.data; setPeople(Array.from(new Set([...(d0?.managers ?? []), ...(d0?.staff ?? [])] as string[]))) }).catch(() => {}) }, [])
  const [dl, setDl] = useState<{ date: string; after: string }>({ date: '', after: 'none' })   // the task's deadline (setting task_deadlines, lib/deadlines)
  const [gate, setGate] = useState('none')   // does this scheduled task hold the clock-in back? (setting clock_gate)
  useEffect(() => { if (!start.id) return; void fetch('/api/catchup?all=1', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const g = (j?.gates ?? j?.data?.gates ?? {})[String(start.id)]; if (g) setGate(g); const dl0 = (j?.deadlines ?? j?.data?.deadlines ?? {})[String(start.id)]; if (dl0) setDl({ date: dl0.date ?? '', after: dl0.after ?? 'none' }); const a = (j?.activities ?? j?.data?.activities ?? {})[String(start.id)]; if (a) setAct({ key: a.key, done: a.done, n: String(a.n ?? 5) }) }).catch(() => {}) }, [start.id])
  const [rc, setRc] = useState<Record<string, any>>({})   // this task's reminder options (setting reminder_cfg)
  useEffect(() => { if (!start.id) return; void fetch('/api/law-reminders?cfg=1', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const c = (j?.cfg ?? j?.data?.cfg ?? {})[String(start.id)]; if (c) setRc(c) }).catch(() => {}) }, [start.id])
  const [tpl, setTpl] = useState<Law[]>([])   // New task only: existing tasks to copy the settings from
  useEffect(() => { if (start.id) return; void fetch('/api/page-laws', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const a = Array.isArray(j) ? j : j?.data; if (Array.isArray(a)) setTpl((a as Law[]).filter(x => x.status !== 'retired' && x.status !== 'draft')) }).catch(() => {}) }, [start.id])
  const [howText, setHowText] = useState(fix?.howText ?? '')   // fix tasks only: the 'how to fix it' text, the check switch and the managers-only switch
  const [isCheck, setIsCheck] = useState(!!fix?.isCheck)
  const [mgrOnly, setMgrOnly] = useState(!!fix?.managersOnly)
  const [showNames, setShowNames] = useState(!!fix?.showNames)
  const [ex, setEx] = useState<FixExclusion>(() => fix?.exclude?.value ?? {})   // the rows this fix task leaves out
  const [exQ, setExQ] = useState('')
  const flip = (k: 'types' | 'gmc' | 'groups', v: string) => setEx(e => { const cur = e[k] ?? []; return { ...e, [k]: cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v] } })
  const [colsOn, setColsOn] = useState<string[]>(() => (fix?.cols ?? []).filter(c => c.on).map(c => c.key))   // the columns this fix task's rows show
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD(p => ({ ...p, [k]: v }))
  async function save() {
    // A scheduled task that is simply not done on its day needs no wording from you: the app uses "not done on its day, 1 point, recorded by the app" unless you write your own line.
    const lines = d.violations.filter(v => v.text.trim())
    if (!lines.length && d.law_type === 'recurring') lines.push({ text: 'The task is not done on its day', points: penalty ? '1' : '0', by: 'app' })
    if (!lines.length && d.law_type === 'flag') lines.push({ text: 'Rows are left open on this fix task', points: '1', by: 'app' })
    if (d.law_type === 'recurring' && !penalty) for (const v of lines) v.points = '0'
    if (d.law_type === 'recurring' && (!d.frequency || !d.law_time || !(Number(d.minutes) > 0))) { setErr('A scheduled task needs how often, a time and the minutes it takes. Without them it never reaches the checklist.'); return }
    if (!lines.length) { setErr(`Add at least one line: what exactly breaks this ${noun === 'rule' ? 'rule' : 'task'}.`); return }
    setBusy(true); setErr('')
    const r = await fetch(d.id ? `/api/page-laws/${d.id}` : '/api/page-laws', { method: d.id ? 'PUT' : 'POST', headers: json, body: JSON.stringify({ ...d, title: d.title.trim(), minutes: Number(d.minutes) || null, violations: lines.map(v => ({ text: v.text, points: v.points === '0' ? 0 : Number(v.points) || 1, by: v.by, how: v.how, chapter: v.chapter, record: v.record, dismissal: v.dismissal })) }) })
    const j = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setErr(j.error ?? 'Could not save'); return }
    const lawId = d.id ?? j.id ?? j.data?.id
    // A new task for a fix task that the app does not count under a key of its own (a filter on a list): tie it to that fix task, or it would never be found again and every Save would make another copy.
    if (!d.id && fix?.link && lawId) await fetch('/api/flag-law-links', { method: 'PATCH', headers: json, body: JSON.stringify({ listKey: fix.link.listKey, chipKey: fix.link.chipKey, lawId }) }).catch(() => {})
    if (fix) {
      const patch = (b: object) => fetch('/api/fix-howto', { method: 'PATCH', headers: json, body: JSON.stringify({ key: fix.textKey, ...b }) })
      if (howText.trim() !== (fix.howText ?? '').trim()) await patch({ text: howText })
      if (mgrOnly !== !!fix.managersOnly) await patch({ managersOnly: mgrOnly })
      if (isCheck !== fix.isCheck) await patch({ check: isCheck })
      if (showNames !== !!fix.showNames) await patch({ showNames })
      if (fix.exclude && JSON.stringify(ex) !== JSON.stringify(fix.exclude.value)) await patch({ exclude: ex })
      if (fix.cols && colsOn.join('|') !== fix.cols.filter(c => c.on).map(c => c.key).join('|')) await patch({ cols: colsOn })
      dropJson('/api/fix-howto'); fix.onSaved()
    }
    if (lawId && !['standing', 'app'].includes(d.law_type)) await fetch('/api/catchup', { method: 'PATCH', headers: json, body: JSON.stringify({ deadline: { lawId, date: dl.date, after: dl.after } }) }).catch(() => {})
    if (lawId) await fetch('/api/law-reminders', { method: 'PATCH', headers: json, body: JSON.stringify({ lawId, cfg: d.reminder === 'none' ? {} : rc }) }).catch(() => {})
    if (lawId) await fetch('/api/catchup', { method: 'PATCH', headers: json, body: JSON.stringify({ gate: { lawId, mode: d.law_type === 'recurring' ? gate : 'none' } }) }).catch(() => {})
    if (lawId) await fetch('/api/catchup', { method: 'PATCH', headers: json, body: JSON.stringify({ activity: { lawId, key: d.law_type === 'recurring' ? act.key : '', done: act.done, n: Number(act.n) || 1 } }) }).catch(() => {})
    onSaved(d.id ? 'Task saved' : 'Task added')
  }
  const recurring = d.law_type === 'recurring'
  const setWho = (token: string, on: boolean) => { const cur = assignmentList(d.assignment); const next = on ? Array.from(new Set([...cur, token])) : cur.filter(x => x !== token); set('assignment', next.length ? next.join(',') : 'managers') }
  const noun = kind ?? (['standing', 'app'].includes(d.law_type) ? 'rule' : 'task')   // the word the form uses; before the choice is made it still says both
  const nounPlain = kind ?? (d.id ? noun : 'task')
  const body = (<>
        <p className="text-base font-bold">{d.id ? `Edit ${nounPlain}` : `New ${nounPlain}`}</p>
        {!d.id && tpl.length > 0 && <div><label className={lab}>Start from an existing {nounPlain} (copies its settings; you keep your own wording)</label><select value="" onChange={e => { const t = tpl.find(x => String(x.id) === e.target.value); if (!t) return; const c = toDraft(t); setD(p => ({ ...c, id: undefined, text: p.text, title: p.title, ...(lockType ? { law_type: p.law_type, flag_key: p.flag_key } : {}), category: p.category || c.category })) }} className={inp}><option value="">Choose one to copy…</option>{tpl.filter(x => kind === 'rule' ? ['standing', 'app'].includes(x.law_type) : kind === 'task' ? !['standing', 'app'].includes(x.law_type) : true).map(x => <option key={x.id} value={x.id}>{(x.title || x.text).slice(0, 70)}</option>)}</select></div>}
        <div><label className={lab}>The {nounPlain} (shown everywhere)</label><textarea value={d.text} onChange={e => set('text', e.target.value)} rows={4} className={inp} /></div>
        <div><label className={lab}>Short name (shown in the lists; optional)</label><input value={d.title} onChange={e => set('title', e.target.value.slice(0, 80))} placeholder="For example: Count 30 items a week" className={inp} /></div>
        <div className="rounded-xl bg-gray-50 p-2"><p className="mb-1 text-[12px] font-bold text-gray-600">Category (optional: only groups it on the Laws page)</p><div>
        <div className="grid grid-cols-2 gap-2">
          <div><label className={lab}>Category (optional)</label><select value={d.category} onChange={e => set('category', e.target.value)} className={inp}><option value="" disabled>Choose…</option>{LAW_CATEGORIES.map(c => <option key={c.key}>{c.key}</option>)}</select></div>
          <div><label className={lab}>Subcategory</label><input list="law-subs" value={d.subcategory} onChange={e => set('subcategory', e.target.value)} className={inp} /><datalist id="law-subs">{subs.map(s => <option key={s} value={s} />)}</datalist></div>
        </div></div></div>
        {lockType ? <p className="rounded-xl bg-teal-50 p-2 text-[12px] font-semibold text-teal-900">A fix task: it is made of the rows the app marks to fix. Write what staff must do, the points if it is missed, and what exactly breaks it.</p> : (() => {
          const isTask = ['recurring', 'target', 'flag'].includes(d.law_type)
          const helpOf = (k: string) => LAW_TYPES.find(t => t.key === k)?.help ?? ''
          const big = (on: boolean) => `rounded-xl border p-2 text-left ${on ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`
          return (
            <div className="space-y-2">
              {!kind && <div><label className={lab}>Is it a task or a rule?</label>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" aria-pressed={isTask} onClick={() => { if (!isTask) set('law_type', 'recurring') }} className={big(isTask)}><b className="block text-sm">Task</b><span className="text-[12px] text-gray-600">Something to do. It can be finished.</span></button>
                  <button type="button" aria-pressed={!isTask} onClick={() => { if (isTask) set('law_type', 'standing') }} className={big(!isTask)}><b className="block text-sm">Rule</b><span className="text-[12px] text-gray-600">Always applies. It is kept or broken.</span></button>
                </div></div>}
              {isTask ? (
                <div><label className={lab}>How is it done?</label>
                  <div className="space-y-1">{([['recurring', 'On a schedule', 'Every day, or on the days you choose. It appears on the Me page of whoever it is given to.'], ['target', 'A number each week', 'Each staff member reaches the number, counted by the app.'], ['flag', 'Fix the rows marked to fix', 'Made of the rows the app marks to fix, with a number to fix each day.']] as const).map(([k, title, line]) => (
                    <label key={k} className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2 ${d.law_type === k ? 'border-blue-500 bg-blue-50' : 'border-gray-200'}`}><input type="radio" checked={d.law_type === k} onChange={() => set('law_type', k)} className="mt-1" /><span><b className="text-sm">{title}</b><span className="block text-[12px] text-gray-600">{line}</span></span></label>))}</div></div>
              ) : (
                <label className="flex items-start gap-2 rounded-xl bg-gray-50 p-2 text-sm"><input type="checkbox" checked={d.law_type === 'app'} onChange={e => set('law_type', e.target.checked ? 'app' : 'standing')} className="mt-1 h-4 w-4" /><span><b>The app checks this itself</b><span className="block text-[12px] text-gray-600">{helpOf('app')}</span></span></label>
              )}
            </div>)
        })()}
        {['standing', 'app'].includes(d.law_type) && <div><label className={lab}>Who must keep it?</label><select value={d.audience} onChange={e => set('audience', e.target.value)} className={inp}><option value="staff">All staff</option><option value="managers">Managers and owners only</option></select></div>}
        {recurring && (
          <div className="space-y-2 rounded-xl bg-gray-50 p-3">
            <div><label className={lab}>Days (none ticked = every day)</label>
              <div className="flex flex-wrap gap-1.5">{DAY_CODES.map(w => <button key={w} type="button" onClick={() => set('days', d.days.includes(w) ? d.days.filter(x => x !== w) : [...d.days, w])} className={`rounded-full px-3 py-1.5 text-xs font-bold ${d.days.includes(w) ? 'bg-[#14213D] text-white' : 'bg-white text-gray-700'}`}>{DAY_NAMES[w].slice(0, 3)}</button>)}</div></div>
            <div className="grid grid-cols-3 gap-2">
              <div><label className={lab}>How often</label><select value={d.frequency} onChange={e => set('frequency', e.target.value)} className={inp}><option value="">Choose…</option>{LAW_FREQUENCIES.map(f => <option key={f}>{f}</option>)}</select></div>
              <div><label className={lab}>Time</label><div className="flex gap-1.5"><select value={d.law_time ? d.law_time.slice(0, 2) : ''} onChange={e => set('law_time', e.target.value ? `${e.target.value}:${d.law_time ? d.law_time.slice(3, 5) : '00'}` : '')} className={inp} aria-label="Hour"><option value="">--</option>{Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')).map(h => <option key={h} value={h}>{h}</option>)}</select><select value={d.law_time ? d.law_time.slice(3, 5) : ''} onChange={e => set('law_time', `${d.law_time ? d.law_time.slice(0, 2) : '08'}:${e.target.value}`)} className={inp} aria-label="Minute">{Array.from(new Set([...Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0')), ...(d.law_time ? [d.law_time.slice(3, 5)] : [])])).sort().map(m => <option key={m} value={m}>{m}</option>)}</select></div></div>
              <div><label className={lab}>Minutes</label><input type="number" min={1} max={240} value={d.minutes} onChange={e => set('minutes', e.target.value)} className={inp} /></div>
            </div>
            {d.frequency === 'monthly' && <div><label className={lab}>Day of the month (1 to 31)</label><input type="number" min={1} max={31} value={d.month_day} onChange={e => set('month_day', e.target.value)} placeholder="for example 15" className={inp} /><p className="mt-0.5 text-[12px] text-gray-500">Shown on that date on the Me page. A short month uses its last day. Empty = sometime in the month.</p></div>}
            <div><label className={lab}>Who does it (tick each one that owes it; each gets their own copy)</label>
                <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1">{ASSIGNMENTS.filter(a => a.key !== 'all' && a.key !== 'person').map(a => <label key={a.key} className="flex items-center gap-1.5 text-[12px] text-gray-800"><input type="checkbox" checked={assignmentList(d.assignment).includes(a.key)} onChange={e => setWho(a.key, e.target.checked)} />{a.label}</label>)}</div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">{people.map(n => <label key={n} className="flex items-center gap-1.5 text-[12px] text-gray-800"><input type="checkbox" checked={assignmentList(d.assignment).includes('person:' + n)} onChange={e => setWho('person:' + n, e.target.checked)} />{n.charAt(0).toUpperCase() + n.slice(1)}</label>)}</div>
              <p className="mt-0.5 text-[12px] text-gray-500">If it is left undone at day end, the point goes to these people only.</p></div>
            <div><label className={lab}>How staff prove it</label><select value={d.proof} onChange={e => set('proof', e.target.value)} className={inp}>{PROOFS.map(p => <option key={p.key} value={p.key}>{p.label}</option>)}</select></div>
            {d.proof === 'daily_counts' && <div className="space-y-1 rounded-xl bg-sky-50 p-2 text-[12px] leading-snug text-sky-900">
              <p><b>What staff must do:</b> count every item that is set to be counted every day. Nobody ticks this task: the app marks it done when the last of those items is counted.</p>
              <p><b>Which items:</b> the ones whose <i>Count every</i> is <b>Daily</b>. Set it on Live, the About the item page, Count every column. Leave an item out by giving it another interval or choosing Not counted.</p>
              <p><b>Which days:</b> tick the days above. Leave them empty for every day.</p>
              <p><b>Who:</b> choose &quot;The Opener (first in)&quot; under Who does it: the first person to clock in is held to it. The Manager is never held back.</p>
              <p><b>Hold back the clock-in:</b> choose &quot;Must be done before clocking in&quot; below. Counting does not need a clock-in.</p>
            </div>}
            <div className="space-y-1 rounded-xl border border-teal-200 bg-teal-50 p-2">
              <label className={lab}>What staff work on (optional)</label>
              <select value={act.key} onChange={e => setAct(a => ({ ...a, key: e.target.value }))} className={inp}><option value="">Nothing special: they tick it</option>{FLAGS.map(f => <option key={f.key} value={f.key}>{f.label} ({FLAG_PAGES[f.page] ?? f.page})</option>)}</select>
              {act.key && <>
                <p className="text-[12px] leading-snug text-teal-900">Tapping the task opens that fix task&apos;s rows, with the columns needed to fix them. Nobody ticks it: the app marks it done.</p>
                <label className={lab}>It counts as done when</label>
                <select value={act.done} onChange={e => setAct(a => ({ ...a, done: e.target.value }))} className={inp}><option value="cleared">Every row of it is cleared</option><option value="n">At least this many rows are cleared today</option></select>
                {act.done === 'n' && <input type="number" min={1} max={500} value={act.n} onChange={e => setAct(a => ({ ...a, n: e.target.value }))} className={inp} />}
              </>}
            </div>
            <div><label className={lab}>If it is not done: the clock-in</label><select value={gate} onChange={e => setGate(e.target.value)} className={inp}><option value="none">Nothing happens to the clock-in</option><option value="missed">Missed it: no clock-in until it is done</option><option value="before">Must be done before clocking in</option></select>
              <p className="mt-0.5 text-[12px] text-gray-500">A person held back can do the task without being clocked in, so it can always be cleared. The Manager and the owner are never held back. Works for daily tasks given to the Opener (the first person to clock in).</p></div>
            <label className="flex items-start gap-2 rounded-xl bg-gray-50 p-2 text-[13px] text-gray-800"><input type="checkbox" checked={penalty} onChange={e => setPenalty(e.target.checked)} className="mt-0.5 h-4 w-4" /><span><b>Missing it costs penalty points.</b> Untick it when the clock-in hold is the only consequence: the lines below then carry no points.</span></label>
            <label className="col-span-full flex items-start gap-2 rounded-xl bg-amber-50 p-2 text-sm"><input type="checkbox" checked={d.needs_confirm} onChange={e => set('needs_confirm', e.target.checked)} className="mt-0.5 h-5 w-5" /><span><b>A supervisor must confirm it was done.</b> After the task is ticked, Joe confirms it (you confirm Joe&apos;s). If he says it was not done, it goes back to waiting, with no point.</span></label>
          </div>
        )}
        {d.law_type === 'flag' && (
          <div className="space-y-2 rounded-xl border border-teal-200 bg-teal-50 p-2">
            <p className="text-[12px] font-bold uppercase text-teal-800">Fix task</p>
            {!lockType && <div><label className={lab}>Which fix task this task controls</label><select value={d.flag_key} onChange={e => set('flag_key', e.target.value)} className={inp}>{FLAGS.map(f => <option key={f.key} value={f.key}>{f.label} ({FLAG_PAGES[f.page] ?? f.page})</option>)}</select></div>}
            {!fix?.link && <div><label className={lab}>Fix at least this many each working day (empty = no daily number)</label><input type="number" min="1" step="1" inputMode="numeric" value={d.flag_per_day} onChange={e => set('flag_per_day', e.target.value)} placeholder="For example 5" className={inp} /></div>}
            <p className="text-[12px] leading-snug text-teal-900">While any row is open on this fix task, a tile shows on the manager&apos;s Today with the number open. Tapping it opens the page with the rows to fix. The points are on the first violation line below.</p>
          </div>
        )}
        {d.law_type === 'target' && (
          <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50 p-2">
            <p className="text-[12px] font-bold uppercase text-indigo-800">Weekly target</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="col-span-2"><label className={lab}>What is counted</label><select value={d.target_measure} onChange={e => set('target_measure', e.target.value)} className={inp}>{TARGET_MEASURES.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}</select></div>
              {d.target_measure === 'ticks'
                ? <div className="col-span-2"><label className={lab}>What each person ticks, once a week (one per line, each its own tick)</label><textarea rows={3} value={d.target_items} onChange={e => set('target_items', e.target.value)} placeholder={'Live video on TikTok\nLive video on Facebook'} className={inp} /></div>
                : <div><label className={lab}>{TARGET_MEASURES.find(m => m.key === d.target_measure)?.manager ? 'The manager, every week' : 'Each person, every week'}</label><input type="number" min="1" step="any" inputMode="decimal" value={d.target_n} onChange={e => set('target_n', e.target.value)} placeholder="For example 30" className={inp} /></div>}
              {d.target_measure === 'task_done' && <div className="col-span-2"><label className={lab}>Which recurring task is counted</label><select value={d.target_ref} onChange={e => set('target_ref', e.target.value)} className={inp}><option value="">Choose a task…</option>{tasks.map(t => <option key={t.id} value={t.id}>{t.text.slice(0, 90)}</option>)}</select></div>}
              <div><label className={lab}>First week that counts (Monday)</label><input type="date" value={d.target_from} onChange={e => set('target_from', e.target.value)} className={inp} /></div>
            </div>
            {d.target_measure !== 'ticks' && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={d.target_scale} onChange={e => set('target_scale', e.target.checked)} className="mt-0.5 h-5 w-5" /><span>Scale it to the days worked (5 days or more = the full number, 3 days = 3/5 of it).</span></label>}
            <p className="text-[12px] leading-snug text-indigo-900">Checked by the app on the first working day of the next week. Each person short of it gets the points on the first violation line below. It shows on each person&apos;s Today with their progress. Leave the date empty to start next Monday.{d.target_measure === 'ticks' ? ' Each person ticks every item once, Monday to Sunday; a supervisor confirms each tick. An item not ticked, or sent back, by the end of the week earns the points.' : ''}</p>
          </div>
        )}
        {!['standing', 'app'].includes(d.law_type) && <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/60 p-2.5">
          <p className="text-[12px] font-bold uppercase text-rose-900">Deadline</p>
          <div className="grid grid-cols-2 gap-2">
            <div><label className={lab}>Finish it by (optional)</label><input type="date" value={dl.date} onChange={e => setDl(x => ({ ...x, date: e.target.value }))} className={inp} /></div>
            <div><label className={lab}>After that day, if not done</label><select value={dl.after} onChange={e => setDl(x => ({ ...x, after: e.target.value }))} className={inp}><option value="none">Nothing happens</option><option value="late">Show it as late</option><option value="lock">No clock-in until it is done</option></select></div>
          </div>
          <p className="text-[12px] text-gray-600">{d.law_type === 'target' ? 'Done means each person reached the number for the week of that date.' : d.law_type === 'flag' ? 'Done means no rows are left open (or none of that person\'s share, when the rows are split).' : 'Done means it was ticked on or after the day the deadline was set.'} It shows in red in the To do list and on the Me page of each person it is given to, from 2 days before. The CEO and the Managers are never held back. Leave the date empty for no deadline.</p>
          {dl.date && <button type="button" onClick={() => setDl({ date: '', after: 'none' })} className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-bold text-gray-700 ring-1 ring-gray-300">Remove the deadline</button>}
        </div>}
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-2.5">
          <p className="text-[12px] font-bold uppercase text-amber-900">Reminder</p>
          <div><label className={lab}>When is staff reminded</label><select value={d.reminder} onChange={e => set('reminder', e.target.value)} className={inp}><option value="none">Never (no reminder)</option><option value="login">After login, before work starts</option><option value="first_sale">After the first sale of the day</option><option value="time">At a set time of the day</option></select></div>
          {d.reminder === 'time' && <div><label className={lab}>At what time (shop clock)</label><input type="time" value={rc.at ?? '08:00'} onChange={e => setRc(r => ({ ...r, at: e.target.value }))} className={inp} /></div>}
          {d.reminder !== 'none' && <>
          <div><label className={lab}>Show it again</label><select value={rc.repeat ?? (d.reminder === 'first_sale' ? 'midday' : 'none')} onChange={e => setRc(r => ({ ...r, repeat: e.target.value }))} className={inp}><option value="none">No, once a day</option><option value="midday">Once more at a set time (mid-day)</option><option value="every">Again every few minutes, all day</option></select></div>
          {(rc.repeat ?? (d.reminder === 'first_sale' ? 'midday' : 'none')) === 'midday' && <div><label className={lab}>Mid-day time (shop clock)</label><input type="time" value={rc.repeatAt ?? '13:30'} onChange={e => setRc(r => ({ ...r, repeatAt: e.target.value }))} className={inp} /></div>}
          {rc.repeat === 'every' && <div><label className={lab}>Repeat every</label><select value={String(rc.every ?? 120)} onChange={e => setRc(r => ({ ...r, every: Number(e.target.value) }))} className={inp}>{[15, 30, 45, 60, 90, 120, 180, 240, 360].map(m => <option key={m} value={m}>{m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours`}</option>)}</select></div>}
          <div><label className={lab}>Stop reminding after (optional, shop clock)</label><input type="time" value={rc.until ?? ''} onChange={e => setRc(r => ({ ...r, until: e.target.value }))} className={inp} /></div>
          <div><label className={lab}>On which days (none ticked = every day)</label><div className="flex flex-wrap gap-1.5">{DAY_CODES.map(c => { const on = (rc.days ?? []).includes(c); return <button key={c} type="button" onClick={() => setRc(r => ({ ...r, days: on ? (r.days ?? [] as string[]).filter((x: string) => x !== c) : [...(r.days ?? []), c] }))} className={`rounded-lg px-2.5 py-1.5 text-[12px] font-bold ${on ? 'bg-amber-500 text-white' : 'bg-white text-gray-700 ring-1 ring-gray-300'}`}>{DAY_NAMES[c].slice(0, 3)}</button> })}</div></div>
          <div><label className={lab}>Who is reminded</label><select value={rc.who ?? 'audience'} onChange={e => setRc(r => ({ ...r, who: e.target.value }))} className={inp}><option value="audience">Everyone the task is for (managers included when it is for them)</option><option value="staff">Staff only, never the managers</option></select></div>
          <div><label className={lab}>What staff must do to dismiss it</label><select value={rc.confirm ?? 'tick'} onChange={e => setRc(r => ({ ...r, confirm: e.target.value }))} className={inp}><option value="tick">Tick "I have read these", then Got it</option><option value="ok">Nothing: just tap OK</option><option value="sign">Type their name to confirm</option></select></div>
          <div><label className={lab}>Where it appears</label><select value={rc.place ?? 'popup'} onChange={e => setRc(r => ({ ...r, place: e.target.value }))} className={inp}><option value="popup">A pop-up over the screen</option><option value="banner">A bar at the top of the screen</option></select></div>
          <label className="flex items-start gap-2 text-[13px] text-gray-800"><input type="checkbox" checked={rc.snooze !== false} onChange={e => setRc(r => ({ ...r, snooze: e.target.checked }))} className="mt-0.5 h-4 w-4" /><span><b>Staff may tap "Remind me in…"</b> to put it off for a while. Untick it to make them confirm now.</span></label>
          <label className="flex items-start gap-2 text-[13px] text-gray-800"><input type="checkbox" checked={rc.showPenalty !== false} onChange={e => setRc(r => ({ ...r, showPenalty: e.target.checked }))} className="mt-0.5 h-4 w-4" /><span><b>Show what counts as a breach</b> (the first line under "If it is missed") in the reminder.</span></label>
          <div><label className={lab}>Message shown in the reminder (optional)</label><textarea value={rc.message ?? ''} onChange={e => setRc(r => ({ ...r, message: e.target.value }))} rows={2} placeholder="For example: Count the till before you open." className={inp} /></div>
          </>}
        </div>
        <div className="space-y-1 rounded-xl border border-red-200 bg-red-50 p-2">
          <label className={lab}>{['standing', 'app'].includes(d.law_type) ? 'If it is broken (required): what exactly breaks this rule' : 'If it is missed (required): what counts as not doing it'}</label>
          {/* Each violation is one card, so its fields stay together: what breaks the law, its points and who records it, how it is recorded, how to avoid it. */}
          {d.violations.map((v, i) => {
            const setV = (patch: Record<string, unknown>) => set('violations', d.violations.map((x, j) => j === i ? { ...x, ...patch } : x))
            return (
              <div key={i} className="space-y-1 rounded-lg border border-red-200 bg-white/70 p-1.5">
                <label className={lab}>Line {i + 1}: what counts as {['standing', 'app'].includes(d.law_type) ? 'breaking it' : 'not doing it'}</label>
                <input value={v.text} onChange={e => setV({ text: e.target.value })} placeholder={d.law_type === 'recurring' ? 'For example: the daily counts are not done before work starts (leave empty: not done on its day)' : 'For example: a sale is not recorded the same day'} className={inp} />
                <div className="flex flex-wrap items-end gap-1">
                  <div><label className={lab}>Points</label><input type="number" min={0} max={20} value={v.points} onChange={e => setV({ points: e.target.value })} className={inp + ' w-16'} title="Points" /></div>
                  <div className="min-w-[8rem] flex-1"><label className={lab}>Recorded by</label><select value={v.by} onChange={e => setV({ by: e.target.value })} className={inp}><option value="manager">Manager logs it</option><option value="app">The app checks it</option></select></div>
                  <label className="flex shrink-0 items-center gap-1 pb-2 text-[12px] font-bold text-red-700"><input type="checkbox" checked={!!v.dismissal} onChange={e => setV({ dismissal: e.target.checked })} />Dismissal</label>
                  <button type="button" onClick={() => set('violations', d.violations.filter((_, j) => j !== i))} className="mb-0.5 rounded-lg bg-white px-2 py-2 text-xs font-bold text-red-700" title="Remove this violation">✕</button>
                </div>
                <input value={v.record ?? ''} onChange={e => setV({ record: e.target.value })} placeholder="How it is recorded (optional)" className={inp} />
                <textarea value={v.how ?? ''} onChange={e => setV({ how: e.target.value })} rows={2} placeholder="How to avoid it: one step per line (optional)" className={inp} />
              </div>)
          })}
          <button type="button" onClick={() => set('violations', [...d.violations, { text: '', points: '1', by: 'manager' }])} className="rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-red-700">{['standing', 'app'].includes(d.law_type) ? '+ Add another way it is broken' : '+ Add another line'}</button>
          {['standing', 'app'].includes(d.law_type) && <div><label className={lab}>Not a breach (optional)</label><input value={d.not_violation} onChange={e => set('not_violation', e.target.value)} className={inp} /></div>}
        </div>
        <div><label className={lab}>{['standing', 'app'].includes(d.law_type) ? 'Do (one per line, optional)' : 'Steps to do it (one per line, optional)'}</label><textarea value={d.dos} onChange={e => set('dos', e.target.value)} rows={3} className={inp} /></div>
        {['standing', 'app'].includes(d.law_type) && <div><label className={lab}>Don&apos;t (one per line, optional)</label><textarea value={d.donts} onChange={e => set('donts', e.target.value)} rows={3} className={inp} /></div>}
        {fix && <div><label className={lab}>How to fix it (shows under the task in the To do list)</label><textarea value={howText} onChange={e => setHowText(e.target.value)} rows={3} placeholder={fix.fallback || 'Say, in a few short steps, how this is done.'} className={inp} /></div>}
        {fix?.cols && fix.cols.length > 0 && <div><label className={lab}>Columns shown on this task&apos;s rows</label><div className="grid grid-cols-2 gap-1.5">{fix.cols.map(c => { const on = colsOn.includes(c.key); return <label key={c.key} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[13px] ${on ? 'border-blue-500 bg-blue-50 font-bold text-blue-900' : 'border-gray-200 bg-white text-gray-700'}`}><input type="checkbox" checked={on} onChange={() => setColsOn(a => on ? a.filter(k => k !== c.key) : [...a, c.key])} className="h-4 w-4" />{c.label}</label> })}</div><p className="mt-0.5 text-[12px] text-gray-500">Ticked columns appear, in the order you tick them. Untick all to go back to the standard columns.</p></div>}
        {fix?.exclude && (() => { const o = fix.exclude.options, chip = (on: boolean) => `rounded-lg px-2.5 py-1.5 text-[12px] font-bold ${on ? 'bg-red-600 text-white' : 'bg-white text-gray-700 ring-1 ring-gray-300'}`, picked = new Set(ex.items ?? []), q = exQ.trim().toLowerCase()
          return <div className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-2.5">
            <p className="text-[12px] font-bold uppercase text-gray-700">Exclusions: rows this task leaves out</p>
            <p className="text-[12px] text-gray-500">Tap to leave out. A row that matches any choice below is not part of this task, its count or the staff&apos;s Me pages.</p>
            <div><label className={lab}>Type</label><div className="flex flex-wrap gap-1.5">{o.types.map(t => <button key={t} type="button" onClick={() => flip('types', t)} className={chip(!!ex.types?.includes(t))}>{t}</button>)}</div></div>
            {o.gmc.length > 0 && <div><label className={lab}>Pack kind</label><div className="flex flex-wrap gap-1.5">{o.gmc.map(t => <button key={t} type="button" onClick={() => flip('gmc', t)} className={chip(!!ex.gmc?.includes(t))}>{t}</button>)}</div></div>}
            <div><label className={lab}>Group</label><div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">{o.groups.map(t => <button key={t} type="button" onClick={() => flip('groups', t)} className={chip(!!ex.groups?.includes(t))}>{t}</button>)}</div></div>
            <div><label className={lab}>Stock</label><div className="flex items-center gap-2"><select value={ex.stock ? ex.stock.op : ''} onChange={e => setEx(x => ({ ...x, stock: e.target.value ? { op: e.target.value as 'lt', n: x.stock?.n ?? 0 } : null }))} className={inp}><option value="">No stock rule</option>{STOCK_OPS.map(s0 => <option key={s0.key} value={s0.key}>Leave out stock {s0.label}</option>)}</select>{ex.stock && <input type="number" value={String(ex.stock.n)} onChange={e => setEx(x => ({ ...x, stock: x.stock ? { ...x.stock, n: Number(e.target.value) } : null }))} className={inp + ' w-24'} />}</div></div>
            <div><label className={lab}>Selected items</label>
              {picked.size > 0 && <div className="mb-1.5 flex flex-wrap gap-1.5">{o.items.filter(i => picked.has(i.id)).map(i => <button key={i.id} type="button" onClick={() => setEx(x => ({ ...x, items: (x.items ?? []).filter(y => y !== i.id) }))} className="rounded-lg bg-red-600 px-2 py-1 text-[12px] font-bold text-white">{i.name} ✕</button>)}</div>}
              <input value={exQ} onChange={e => setExQ(e.target.value)} placeholder="Search an item to leave out" className={inp} />
              {q.length >= 2 && <div className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-gray-200 bg-white">{o.items.filter(i => !picked.has(i.id) && i.name.toLowerCase().includes(q)).slice(0, 30).map(i => <button key={i.id} type="button" onClick={() => { setEx(x => ({ ...x, items: [...(x.items ?? []), i.id] })); setExQ('') }} className="block w-full border-b border-gray-100 px-2 py-1.5 text-left text-[13px] text-gray-800">{i.name}</button>)}</div>}
            </div>
          </div> })()}
        {fix && <label className="flex items-start gap-2 rounded-xl bg-gray-50 p-2 text-[13px] text-gray-800"><input type="checkbox" checked={showNames} onChange={e => setShowNames(e.target.checked)} className="mt-0.5 h-4 w-4" /><span><b>Show the individual names on the label.</b> The To do list then names each person responsible (for example &quot;Bino · James&quot;) instead of the position (&quot;All staff&quot;).</span></label>}
        {fix && <label className="flex items-start gap-2 rounded-xl bg-gray-50 p-2 text-[13px] text-gray-800"><input type="checkbox" checked={mgrOnly} onChange={e => setMgrOnly(e.target.checked)} className="mt-0.5 h-4 w-4" /><span><b>🔒 Only managers and owners see this task.</b> Staff do not see it in the To do list.</span></label>}
        {fix?.showCheck && <label className="flex items-start gap-2 rounded-xl bg-gray-50 p-2 text-[13px] text-gray-800"><input type="checkbox" checked={isCheck} onChange={e => setIsCheck(e.target.checked)} className="mt-0.5 h-4 w-4" /><span><b>This is a check, not a fault.</b> The Manager looks, then confirms &quot;fine&quot;. It sits in the Checks group.</span></label>}
        <div className={`sticky bottom-0 z-10 border-t border-gray-200 bg-white pb-3 pt-2 ${inline ? '' : '-mx-4 -mb-8 px-4'}`}>
          {err && <p className="pb-1.5 text-sm font-semibold text-red-600">{err}</p>}
          <button type="button" disabled={busy || !d.text.trim()} onClick={() => void save()} className="w-full rounded-xl bg-green-600 py-3 text-base font-bold text-white disabled:opacity-40">{busy ? 'Saving…' : `Save ${nounPlain}`}</button>
          <button type="button" onClick={onClose} className="w-full py-2 text-sm font-semibold text-gray-500">Cancel</button>
        </div>
  </>)
  return inline ? <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-3">{body}</div> : (
    <div className="fixed inset-0 z-[100] flex items-end bg-black/40" onClick={onClose}>
      <div className="mx-auto max-h-[92vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-t-3xl bg-white p-4 pb-8" onClick={e => e.stopPropagation()}>
        {body}
      </div>
    </div>
  )
}

// The manager logs a violation they saw (in the shop or on the CCTV): who, when, and a note. The law and its violation line set the points.
function LogViolation({ target, targets, onClose, onDone }: { target: { law: Law; vi: number }; targets: string[]; onClose: () => void; onDone: (m: string) => void }) {
  const v = parseViolations(target.law.violations)[target.vi]
  const [who, setWho] = useState<string[]>([])
  const [day, setDay] = useState(new Date().toISOString().slice(0, 10))
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function save() {
    setBusy(true); setErr('')
    const r = await fetch('/api/penalties', { method: 'POST', headers: json, body: JSON.stringify({ staffs: who, law_id: target.law.id, violation_index: target.vi, note, day }) })
    const j = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) setErr(j.error ?? 'Could not log it'); else onDone(`Logged for ${who.length} staff member${who.length === 1 ? '' : 's'}. They have been told.`)
  }
  return (
    <div className="fixed inset-0 z-[100] flex items-end bg-black/40" onClick={onClose}>
      <div className="mx-auto max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-3xl bg-white p-4 pb-8" onClick={e => e.stopPropagation()}>
        <p className="text-base font-bold">Log a violation</p>
        <div className="rounded-xl bg-red-50 p-2 text-sm"><b>{target.law.code ?? 'Task'}</b>: {v?.text}<br /><span className="text-xs font-bold text-red-700">⚖ {v?.points} point{v?.points === 1 ? '' : 's'}</span></div>
        <div><label className={lab}>Who did it</label>
          <div className="flex flex-wrap gap-1.5">{targets.map(t => <button key={t} type="button" onClick={() => setWho(w => w.includes(t) ? w.filter(x => x !== t) : [...w, t])} className={`rounded-full px-3 py-1.5 text-sm font-bold capitalize ${who.includes(t) ? 'bg-red-600 text-white' : 'bg-gray-100 text-gray-700'}`}>{t}</button>)}</div></div>
        <div><label className={lab}>Date it happened</label><input type="date" value={day} onChange={e => setDay(e.target.value)} className={inp} /></div>
        <div><label className={lab}>What you saw (a note, with the CCTV time if you used it)</label><textarea value={note} onChange={e => setNote(e.target.value)} rows={3} className={inp} /></div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <div className="flex gap-2"><button type="button" onClick={onClose} className="flex-1 rounded-xl bg-gray-100 py-2.5 text-sm font-bold text-gray-700">Cancel</button>
          <button type="button" disabled={busy || !who.length || note.trim().length < 4} onClick={() => void save()} className="flex-1 rounded-xl bg-red-600 py-2.5 text-sm font-bold text-white disabled:opacity-40">Log it</button></div>
      </div>
    </div>
  )
}

// A short quiz on one law. The server marks it; the mark appears in the person's signature column.
function LawQuiz({ law, onClose, onDone }: { law: Law; onClose: () => void; onDone: () => void }) {
  const [qs, setQs] = useState<{ q: string; options: string[] }[] | null>(null)
  const [answers, setAnswers] = useState<number[]>([])
  const [res, setRes] = useState<{ score: number; total: number; results: { correct: boolean; answer: number; why: string }[] } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { fetch(`/api/law-quiz/law?id=${law.id}`).then(r => r.ok ? r.json() : null).then(d => d?.questions && setQs(d.questions)).catch(() => {}) }, [law.id])
  async function submit() {
    setBusy(true)
    const r = await fetch('/api/law-quiz/law', { method: 'POST', headers: json, body: JSON.stringify({ law_id: law.id, answers }) })
    const d = await r.json().catch(() => ({})); setBusy(false)
    if (r.ok) { setRes(d); onDone() }
  }
  return (
    <div className="fixed inset-0 z-[100] flex items-end bg-black/40" onClick={onClose}>
      <div className="mx-auto max-h-[92vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-3xl bg-white p-4 pb-8" onClick={e => e.stopPropagation()}>
        <p className="text-base font-bold">Practice quiz (optional): {law.code} {law.title}</p>
        {!qs && <p className="text-sm text-gray-400">Loading…</p>}
        {qs?.map((q, i) => (
          <div key={i}>
            <p className="text-sm font-semibold text-gray-900">{i + 1}. {q.q}</p>
            <div className="mt-1 space-y-1">{q.options.map((o, j) => {
              const r = res?.results[i]
              const cls = r ? (j === r.answer ? 'border-green-500 bg-green-50' : answers[i] === j ? 'border-red-400 bg-red-50' : 'border-gray-200') : answers[i] === j ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200'
              return <button key={j} type="button" disabled={!!res} onClick={() => setAnswers(a => { const n = [...a]; n[i] = j; return n })} className={`block w-full rounded-lg border-2 p-2 text-left text-[13px] text-gray-800 ${cls}`}>{o}</button>
            })}</div>
            {res && <p className="mt-1 text-[12px] text-gray-600">{res.results[i].correct ? '✓ Right. ' : '✗ '}{res.results[i].why}</p>}
          </div>
        ))}
        {res ? <p className={`rounded-xl p-2 text-center text-sm font-bold ${res.score === res.total ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800'}`}>Your mark: {res.score}/{res.total}. This is practice; it is optional.</p>
          : qs && <button type="button" disabled={busy || answers.filter(a => a !== undefined).length < qs.length} onClick={() => void submit()} className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white disabled:opacity-40">Submit my answers</button>}
        <button type="button" onClick={onClose} className="w-full rounded-xl bg-gray-100 py-2 text-sm font-bold text-gray-700">Close</button>
      </div>
    </div>
  )
}

// The managers-only laws of a tile: its own heading, its own video, its own table. Staff never receive these laws at all.
function ManagerSection({ area, laws, Card }: { area: LawArea; laws: Law[]; Card: (p: { l: Law }) => React.JSX.Element }) {
  return (
    <div className="mt-4 space-y-2 rounded-2xl border-2 border-amber-400 bg-amber-50 p-2">
      <p className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold uppercase tracking-wide text-white">👔 Managers and owners only: this section is not shown to staff</p>
      <p className="px-1 text-xs text-gray-700">{area.label}: the laws that only managers keep and enforce. {area.managerVideo ? '' : 'The managers\' video for this section is not recorded yet.'}</p>
      {area.managerVideo && <video onEnded={() => void fetch('/api/law-video', { method: 'POST', headers: json, body: JSON.stringify({ area: area.key + '-managers', label: area.label + ' managers video' }) }).catch(() => {})} src={area.managerVideo} controls playsInline preload="metadata" className="mx-auto max-h-[70vh] w-full max-w-sm rounded-xl bg-black" />}
      <div className="space-y-2 overflow-x-auto">
        <div className={`grid min-w-[820px] rounded-lg bg-[#14213D] px-1.5 py-1.5 text-[12px] font-extrabold uppercase text-white ${COLS}`}>{HEAD.map(h => <span key={h}>{h}</span>)}</div>
        {laws.map(l => <Card key={l.id} l={l} />)}
      </div>
    </div>
  )
}

// Pieces the hub's laws list (HubLawsList) uses so the list can do everything this page does: edit, add, log a violation, practice quiz, and the page's video.
export { Editor as LawEditor, LogViolation as LawLogViolation, LawQuiz as LawQuizSheet, toDraft as lawToDraft, blank as lawBlank }
export type { Law as FullLaw }
export function AreaMedia({ areaKey }: { areaKey: string }) {
  const area = LAW_AREAS.find(a => a.key === areaKey)
  const vref = useRef<HTMLVideoElement | null>(null)
  const { mine: quizMine, reload: reloadQuiz } = useQuizMine()
  if (!area) return null
  const watched = () => void fetch('/api/law-video', { method: 'POST', headers: json, body: JSON.stringify({ area: area.key, label: area.label + ' video' }) }).catch(() => {})
  return (<div className="space-y-2 p-2">
    {AREA_VIDEO[area.key] && area.guide ? (
      <div className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50 p-2">
        <p className="px-1 text-xs font-extrabold uppercase tracking-wide text-indigo-900">🎬 {area.label}: watch, and tap any line to jump to it</p>
        <GuideVideo page={area.guide} videoRef={vref} onEnded={watched} />
        {area.training && hasTraining(area.training) && <CategoryTraining cat={area.training} result={quizMine[area.training]} onDone={() => void reloadQuiz()} hideVideo />}
      </div>
    ) : area.training && hasTraining(area.training)
      ? <CategoryTraining cat={area.training} result={quizMine[area.training]} onDone={() => void reloadQuiz()} onWatched={watched} />
      : area.guide ? <div className="space-y-1 rounded-2xl border border-indigo-200 bg-indigo-50 p-2"><p className="px-1 text-xs font-extrabold uppercase tracking-wide text-indigo-900">🎬 Watch and learn: {area.label}</p><GuideVideo page={area.guide} /></div> : <p className="p-4 text-center text-sm text-gray-400">No video for this page yet.</p>}
  </div>)
}
export const areaHasMedia = (areaKey: string) => { const a = LAW_AREAS.find(x => x.key === areaKey); return !!a && !!(a.guide || (a.training && hasTraining(a.training))) }

// More pieces for the hub's laws list: the Why box, the question-group picker, and the every-flag guide, so the list's law sheet shows everything this page shows.
export function LawWhy({ category, subcategory }: { category: string | null; subcategory: string | null }) {
  const w = whyFor(category, subcategory)
  return w ? (
    <div className="mt-2 space-y-1 rounded-lg bg-blue-50 p-2 text-[12px] text-gray-800">
      <p><b>Why it exists:</b> {w.exists}</p><p><b>What it solves:</b> {w.solves}</p><p><b>How it helps the business:</b> {w.helps}</p><p className="text-red-800"><b>If it is not done:</b> {w.loss}</p>
    </div>
  ) : null
}
export function LawGroupSelect({ lawId }: { lawId: number }) {
  const [groups, setGroups] = useState<{ id: number; name: string; items: { law_id: number | null }[] }[]>([])
  const [msg, setMsg] = useState('')
  const load = useCallback(() => { void fetch('/api/question-groups?brief=1', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(d => { if (d?.groups) setGroups(d.groups) }).catch(() => {}) }, [])
  useEffect(() => { load() }, [load])
  if (groups.length === 0) return null
  const inG = groups.find(g => g.items.some(i => i.law_id === lawId))
  return (
    <div className="mt-2">
      <select value={inG?.id ?? ''} onChange={async e => {
        const gid = e.target.value ? Number(e.target.value) : null
        const r = await fetch('/api/question-groups/law', { method: 'POST', headers: json, body: JSON.stringify({ law_id: lawId, group_id: gid }) }); const d = await r.json().catch(() => ({}))
        setMsg(r.ok ? (gid ? 'Added to the group. Its own tile is replaced by the question.' : 'Taken out of the group. Its own tile is back.') : d.error ?? 'Could not change the group'); load()
      }} title="Ask this task as a question inside a group tile" className={`block w-full rounded border px-1 py-1 text-[12px] font-semibold ${inG ? 'border-blue-400 bg-blue-50 text-blue-800' : 'border-gray-300 bg-white text-gray-600'}`}>
        {!inG && <option value="">Add to a question group…</option>}
        {groups.map(g => <option key={g.id} value={g.id}>{inG?.id === g.id ? 'In: ' : ''}{g.name}</option>)}
        {inG && <option value="">Take out of the group</option>}
      </select>
      {msg && <p className="mt-0.5 text-[11px] text-gray-600">{msg}</p>}
    </div>
  )
}
export function LawFlagGuide() {
  return (
    <div className="mt-2 space-y-1 rounded-xl border border-red-200 bg-red-50 p-2">
      <p className="px-1 text-xs font-extrabold uppercase tracking-wide text-red-800">🚩 Every fix task and how to fix it</p>
      {LIVE_SALE_FLAGS.map(f => (
        <details key={f.key} className="rounded-lg bg-white">
          <summary className="cursor-pointer px-2 py-1.5 text-sm font-semibold text-gray-900">🚩 {f.label}</summary>
          <div className="space-y-1 p-2 text-[13px] text-gray-800">
            <p><b>What it means:</b> {f.means}</p><p><b>Why it matters:</b> {f.why}</p>
            <p><b>How to fix it:</b></p><ol className="list-decimal pl-5">{f.fix.map((x, i) => <li key={i}>{x}</li>)}</ol>
          </div>
        </details>
      ))}
    </div>
  )
}
