'use client'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { useSession } from 'next-auth/react'
import { isOwnerLevel } from '@/lib/roles'
import { parseViolations } from '@/lib/lawViolations'
import { whyFor } from '@/lib/lawWhy'
import { tiersText } from '@/lib/penaltyRules'
import { scheduleText } from '@/lib/lawCategories'
import { LAW_AREAS, lawInArea } from '@/lib/lawAreas'
import { hasTraining } from '../../laws/CategoryTraining'
import type { FullLaw } from '../../laws/LawsClient'
import { LawTraining } from './TrainingRecords'
import { dropJson, useJson } from './HubListKit'
const LawEditor = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.LawEditor })), { ssr: false, loading: () => null })
const LawLogViolation = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.LawLogViolation })), { ssr: false, loading: () => null })
const LawQuizSheet = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.LawQuizSheet })), { ssr: false, loading: () => null })
const AreaMedia = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.AreaMedia })), { ssr: false, loading: () => <p className="p-6 text-center text-sm text-gray-400">Loading…</p> })

// THE ONE CARD for a task or a rule, opened by the ⓘ on its line anywhere in the app: the full text, who and when, what breaks it and the points, why it exists, the record of the last 30 days, training and the quiz,
// the video, and (for the owner) edit, delete, approve a draft and record a violation. The details that used to be spread over columns of the old laws page are all here.
type Rec = { done: { law_id?: number | null; day: string; recorded_by: string; title?: string }[]; missed: { law_id?: number | null; day: string; owner: string | null; reason: string | null; title?: string }[]; points: { law_id: number | null; day: string; staff: string; points: number; reason: string }[] }
const cap = (t: string | null | undefined) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '')
const TYPE: Record<string, string> = { recurring: 'Task', standing: 'Rule', app: 'Rule checked by the app', flag: 'Fix task', target: 'Weekly task' }
const sec = 'rounded-xl border border-gray-200 bg-gray-50 px-2 py-1'
const QUICK = new Set(['flag', 'target', 'standing', 'app'])
export type FixEdit = { textKey: string; howText?: string; fallback: string; isCheck: boolean; showCheck: boolean; managersOnly?: boolean; onSaved: () => void }
export default function TaskRuleCard({ law: l0, onClose, onChanged, extra, fix }: { law: FullLaw; onClose: () => void; onChanged?: () => void; extra?: ReactNode; fix?: FixEdit }) {   // extra: controls that belong to where the card was opened from (a fix task's position, share and history)
  const { data: session } = useSession()
  const mgr = isOwnerLevel(session?.user as never)
  const [l, setL] = useState<FullLaw>(l0)
  const area = useMemo(() => LAW_AREAS.find(a => lawInArea(a, l)), [l])
  const vs = parseViolations(l.violations)
  const why = whyFor(l.category ?? null, l.subcategory ?? null)
  const [rec, setRec] = useState<Rec | null>(null)
  useEffect(() => {
    if (!area) { setRec({ done: [], missed: [], points: [] }); return }
    let live = true
    void fetch(`/api/area-record?area=${encodeURIComponent(area.key)}&days=30`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null).then(d => { if (live) setRec({ done: d?.done ?? [], missed: d?.missed ?? [], points: d?.points ?? [] }) })
    return () => { live = false }
  }, [area])
  const mine = useMemo(() => {
    const t = (l.title ?? '').toLowerCase().trim(), x = l.text.toLowerCase().replace(/\s+/g, ' ').trim()
    const is = (r: { law_id?: number | null; title?: string }) => r.law_id === l.id || (!r.law_id && !!r.title && (x.startsWith(r.title.toLowerCase().slice(0, 40)) || (t.length > 8 && r.title.toLowerCase().includes(t))))
    const rows = [
      ...(rec?.done ?? []).filter(is).map(r => ({ day: r.day, t: `✅ ${r.day} · ${cap(r.recorded_by)}` })),
      ...(rec?.missed ?? []).filter(is).map(r => ({ day: r.day, t: `⚠ ${r.day} · ${cap(r.owner) || 'nobody'} · ${r.reason ?? 'not done'}` })),
      ...(rec?.points ?? []).filter(r => r.law_id === l.id).map(r => ({ day: r.day, t: `⚖ ${r.day} · ${cap(r.staff)} · ${r.points} pt` })),
    ]
    return rows.sort((a, b) => b.day.localeCompare(a.day))
  }, [rec, l])
  const { data: sig } = useJson<{ signer?: boolean }>('/api/law-signatures', {})
  const { data: tg } = useJson<{ targets?: string[] }>('/api/penalties/log-targets', {})
  const { data: cuRaw, reload: reloadCu } = useJson<{ laws?: number[]; data?: { laws?: number[] } }>(mgr ? '/api/catchup?all=1' : '/api/catchup?none=1', {})
  const catchupOn = ((cuRaw?.laws ?? cuRaw?.data?.laws) ?? []).includes(l.id)
  const [draft, setDraft] = useState<ReturnType<typeof import('../../laws/LawsClient').lawToDraft> | null>(null)
  const [logFor, setLogFor] = useState<{ law: FullLaw; vi: number } | null>(null)
  const [quiz, setQuiz] = useState(false)
  const [quick, setQuick] = useState(false)   // the short in-card editor (fix tasks, weekly targets and rules); scheduled tasks keep the full form
  const [video, setVideo] = useState(false)
  const [msg, setMsg] = useState('')
  const media = !!area && !!(area.guide || (area.training && hasTraining(area.training))) && vs.some(v => v.chapter)
  const refresh = async () => { onChanged?.(); try { const r = await fetch(`/api/page-laws?id=${l.id}`, { cache: 'no-store' }); const d = await r.json(); const row = (Array.isArray(d) ? d : d?.data ?? [])[0]; if (row) setL(row as FullLaw) } catch { /* keep what we have */ } }
  const del = async () => { if (!confirm(`Delete this ${l.law_type === 'standing' || l.law_type === 'app' ? 'rule' : 'task'}?`)) return; const r = await fetch(`/api/page-laws/${l.id}`, { method: 'DELETE' }); if (r.ok) { onChanged?.(); onClose() } else setMsg('Could not delete.') }
  const approve = async () => { const r = await fetch('/api/page-laws/approve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: l.id }) }); if (r.ok) { setMsg('Approved.'); void refresh() } else setMsg('Could not approve.') }
  const toggleCatchup = async (on: boolean) => { await fetch('/api/catchup', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lawId: l.id, on }) }); dropJson('/api/catchup?all=1'); reloadCu() }
  const btn = 'rounded-lg px-3 py-1.5 text-[13px] font-bold'
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div className="max-h-[88vh] w-full space-y-2 overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2"><p className="text-[15px] font-bold text-gray-900">{l.code && <span className="mr-1 rounded bg-[#14213D] px-1 text-[11px] font-extrabold text-white">{l.code}</span>}{l.title || l.text.slice(0, 80)}</p><button type="button" onClick={onClose} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button></div>
        {msg && <p className="rounded-lg bg-gray-900 px-2 py-1 text-[12px] font-semibold text-white">{msg}</p>}
        {extra}
        {l.status === 'draft' && <p className="rounded-lg bg-amber-50 p-2 text-[12px] font-bold text-amber-800">Draft: not in force yet.{mgr ? ' Read it, edit if needed, then approve.' : ''}</p>}
        {mgr && <div className="flex flex-wrap items-center gap-1.5"><span className="text-[12px]" title="Managers and owners only: staff do not see these buttons">🔒</span>
          {l.status === 'draft' && <button type="button" onClick={() => void approve()} className={`${btn} bg-green-600 text-white`}>✓ Approve</button>}
          <button type="button" onClick={() => { if (QUICK.has(l.law_type)) setQuick(q => !q); else void import('../../laws/LawsClient').then(m => setDraft(m.lawToDraft(l))) }} className={`${btn} ${quick ? 'bg-blue-600 text-white' : 'bg-blue-50 text-blue-700'}`}>✎ Edit</button>
          <button type="button" onClick={() => void del()} className={`${btn} bg-red-50 text-red-700`}>🗑 Delete</button>
        </div>}
        {mgr && quick && QUICK.has(l.law_type) && <QuickEdit onFull={() => void import('../../laws/LawsClient').then(m => setDraft(m.lawToDraft(l)))} l={l} fix={fix} onSaved={m => { setMsg(m); setQuick(false); void refresh(); fix?.onSaved() }} />}
        <p className="text-[12px] font-bold uppercase text-gray-500">{TYPE[l.law_type] ?? l.law_type}{l.subcategory ? ` · ${l.subcategory}` : ''}{Number(l.points) ? ` · ${l.points} pt` : ''}</p>
        <p className="whitespace-pre-line text-[13px] text-gray-900">{l.text}</p>
        {(l.law_type === 'recurring' || l.law_type === 'target') && <p className="text-[12px] text-gray-700">🗓 {scheduleText(l as never) || (l.law_type === 'target' ? 'Every week (Monday to Sunday)' : 'Schedule not set yet')} · {l.assignment && l.assignment !== 'all' ? `For: ${l.assignment}.` : 'Anyone on shift.'}{l.kept ? ` ${l.kept.of > 0 ? `Kept ${l.kept.done} of the last ${l.kept.of} working days${l.kept.missed_last ? ' (missed yesterday)' : ''}.` : l.kept.last ? `Last done on ${l.kept.last}.` : 'Not done in the last two weeks.'}` : ''}</p>}
        {l.law_type === 'standing' && <p className="text-[12px] text-gray-700">Always applies. It is kept or broken; it is never "done".</p>}
        {l.law_type === 'app' && <p className="text-[12px] text-gray-700">⚙ The app checks it itself.</p>}
        {l.dos && <><p className="text-[11px] font-bold uppercase text-green-700">Do</p><p className="whitespace-pre-line text-[13px] text-gray-800">{l.dos}</p></>}
        {l.donts && <><p className="text-[11px] font-bold uppercase text-red-700">Do not</p><p className="whitespace-pre-line text-[13px] text-gray-800">{l.donts}</p></>}
        <p className="text-[11px] font-bold uppercase text-red-700">If it is broken</p>
        {vs.length === 0 ? <p className="rounded-lg bg-amber-50 p-2 text-[12px] font-semibold text-amber-800">No violation lines yet.{mgr ? ' Edit it and add what exactly breaks it.' : ''}</p> : (
          <div className="divide-y divide-gray-100 rounded-xl border border-red-100 bg-red-50/40">{vs.map((v, i) => (
            <div key={i} className="flex items-start gap-2 px-2.5 py-1.5">
              <div className="min-w-0 flex-1"><p className="text-[13px] text-gray-900">{v.text}</p><p className="text-[11px] font-semibold text-red-700">{v.dismissal ? 'Instant dismissal' : v.points === 0 ? 'No penalty' : `⚖ ${v.points} point${v.points === 1 ? '' : 's'}`} · {v.by === 'app' ? 'the app records it' : 'a manager records it'}{v.record ? ` · ${v.record}` : ''}</p>{v.how && <p className="text-[11px] text-gray-600">{v.how}</p>}</div>
              {mgr && v.by !== 'app' && <button type="button" onClick={() => setLogFor({ law: l, vi: i })} className="shrink-0 rounded-lg bg-red-600 px-2.5 py-1 text-[12px] font-bold text-white">Log</button>}
            </div>))}</div>)}
        <p className="text-[11px] text-gray-500">{tiersText()}</p>
        {mgr && l.law_type === 'target' && <label className="flex items-start gap-3 rounded-xl bg-red-50 p-3 text-[13px] font-semibold text-gray-800"><input type="checkbox" checked={catchupOn} onChange={e => void toggleCatchup(e.target.checked)} className="mt-0.5 h-5 w-5" /><span>Finish it before using the app<span className="block text-[12px] font-normal text-gray-600">A staff member who misses it cannot clock in on Monday until they have caught up. Managers are not affected.</span></span></label>}
        {why && <details open className={sec}><summary className="cursor-pointer text-[13px] font-bold text-gray-800">Why it exists</summary><div className="space-y-1 pb-1 text-[12px] leading-snug text-gray-800"><p><b>Why:</b> {why.exists}</p><p><b>What it solves:</b> {why.solves}</p><p><b>How it helps:</b> {why.helps}</p><p><b>If it is not done:</b> {why.loss}</p></div></details>}
        <details className={sec}><summary className="cursor-pointer text-[13px] font-bold text-gray-800">Record, last 30 days {rec ? `(${mine.length})` : ''}</summary>{rec === null ? <p className="py-1 text-[12px] text-gray-400">Loading…</p> : mine.length === 0 ? <p className="py-1 text-[12px] text-gray-500">Nothing recorded.</p> : <ul className="space-y-0.5 py-1 text-[12px] text-gray-800">{mine.map((r, i) => <li key={i}>{r.t}</li>)}</ul>}</details>
        {mgr && l.status !== 'draft' && <details className={sec}><summary className="cursor-pointer text-[13px] font-bold text-gray-800">🔒 Training</summary><div className="pb-1"><LawTraining lawId={l.id} title={l.title || l.text.slice(0, 60)} /></div></details>}
        <div className="flex flex-wrap gap-1.5">
          {l.status !== 'draft' && (l.quiz_n ?? 0) > 0 && (sig?.signer ? <button type="button" onClick={() => setQuiz(true)} className={`${btn} bg-indigo-600 text-white`}>📝 Practice quiz</button> : <span className="self-center text-[12px] text-gray-500">{l.quiz_n} practice quiz question{l.quiz_n === 1 ? '' : 's'}.</span>)}
          {media && <button type="button" onClick={() => setVideo(true)} className={`${btn} bg-indigo-50 text-indigo-800`}>🎬 Watch the video</button>}
        </div>
      </div>
      {draft && <LawEditor d={draft} tasks={[]} subs={[]} onClose={() => setDraft(null)} onSaved={m => { setMsg(m); setDraft(null); void refresh() }} />}
      {logFor && <LawLogViolation target={logFor} targets={tg?.targets ?? []} onClose={() => setLogFor(null)} onDone={m => { setMsg(m); setLogFor(null); void refresh() }} />}
      {quiz && <LawQuizSheet law={l} onClose={() => setQuiz(false)} onDone={() => setQuiz(false)} />}
      {video && area && <div className="fixed inset-0 z-[95] flex flex-col bg-white" onClick={e => e.stopPropagation()}><div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2"><p className="text-[15px] font-bold text-[#14213D]">🎬 {area.label}</p><button type="button" onClick={() => setVideo(false)} className="rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-bold text-gray-700">Close</button></div><div className="min-h-0 flex-1 overflow-y-auto"><AreaMedia areaKey={area.key} /></div></div>}
    </div>
  )
}

// The short editor of a fix task, weekly target or rule, inside its card: only what is edited in practice, and one Save button.
function QuickEdit({ l, fix, onSaved, onFull }: { l: FullLaw; fix?: FixEdit; onSaved: (m: string) => void; onFull: () => void }) {
  type V = { text: string; points: string; by: string; how?: string; chapter?: string; record?: string; dismissal?: boolean }
  const [text, setText] = useState(l.text)
  const [short, setShort] = useState(l.title ?? '')
  const [steps, setSteps] = useState(l.dos ?? '')
  const [donts, setDonts] = useState(l.donts ?? '')
  const [vs, setVs] = useState<V[]>(() => parseViolations(l.violations).map(v => ({ text: v.text, points: String(v.points), by: v.by, how: v.how, chapter: v.chapter, record: v.record, dismissal: v.dismissal })))
  const [reminder, setReminder] = useState(l.reminder ?? 'none')
  const [audience, setAudience] = useState(l.audience ?? 'staff')
  const [appChecks, setAppChecks] = useState(l.law_type === 'app')
  const [notV, setNotV] = useState(l.not_violation ?? '')
  const [howText, setHowText] = useState(fix?.howText ?? '')
  const [isCheck, setIsCheck] = useState(!!fix?.isCheck)
  const [mgrOnly, setMgrOnly] = useState(!!fix?.managersOnly)
  const [tn, setTn] = useState(l.target_n != null ? String(Number(l.target_n)) : '')
  const [tfrom, setTfrom] = useState(l.target_from ?? '')
  const [tscale, setTscale] = useState(l.target_scale !== false)
  const [perDay, setPerDay] = useState(l.flag_per_day != null ? String(Number(l.flag_per_day)) : '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const rule = l.law_type === 'standing' || l.law_type === 'app'
  const lab = 'mb-0.5 block text-[11px] font-bold uppercase text-gray-500', inp = 'w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-[13px]'
  const setV = (i: number, patch: Partial<V>) => setVs(a => a.map((v, k) => (k === i ? { ...v, ...patch } : v)))
  const save = async () => {
    if (!text.trim()) { setErr('The wording cannot be empty.'); return }
    if (!vs.some(v => v.text.trim())) { setErr('Say what exactly breaks it: at least one line under "If it is not done".'); return }
    setBusy(true); setErr('')
    try {
      const m = await import('../../laws/LawsClient')
      const base = m.lawToDraft(l)
      const body = { ...base, law_type: rule ? (appChecks ? 'app' : 'standing') : base.law_type, audience: rule ? audience : base.audience, not_violation: rule ? notV : base.not_violation, text: text.trim(), dos: steps, donts, reminder, assignment: l.assignment ?? base.assignment, title: short.trim(), target_n: tn, target_from: tfrom, target_scale: tscale, flag_per_day: perDay,
        minutes: Number(base.minutes) || null,
        violations: vs.filter(v => v.text.trim()).map(v => ({ text: v.text, points: v.points === '0' ? 0 : Number(v.points) || 1, by: v.by, how: v.how, chapter: v.chapter, record: v.record, dismissal: v.dismissal })) }
      const r = await fetch(`/api/page-laws/${l.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (!r.ok) { const d = await r.json().catch(() => ({})); setErr((d as { error?: string }).error ?? 'Could not save.'); setBusy(false); return }
      if (fix) {
        if (howText.trim() !== (fix.howText ?? '').trim()) await fetch('/api/fix-howto', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: fix.textKey, text: howText }) })
        if (mgrOnly !== !!fix.managersOnly) await fetch('/api/fix-howto', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: fix.textKey, managersOnly: mgrOnly }) })
        if (isCheck !== fix.isCheck) await fetch('/api/fix-howto', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: fix.textKey, check: isCheck }) })
        dropJson('/api/fix-howto')
      }
      dropJson('/api/page-laws')
      onSaved('Saved.')
    } catch { setErr('Could not save.') }
    setBusy(false)
  }
  return (
    <div className="space-y-2 rounded-xl border border-blue-200 bg-blue-50/40 p-2.5">
      {fix && <div><label className={lab}>How to fix it (shows under the task in the To do list)</label><textarea value={howText} onChange={e => setHowText(e.target.value)} rows={3} placeholder={fix.fallback || 'Say, in a few short steps, how this is done.'} className={inp} /></div>}
      <div><label className={lab}>{rule ? 'The rule' : 'The task'} (shown everywhere)</label><textarea value={text} onChange={e => setText(e.target.value)} rows={4} className={inp} /></div>
      <div><label className={lab}>Short name (shown in the lists; optional)</label><input value={short} onChange={e => setShort(e.target.value.slice(0, 80))} placeholder="For example: Count 30 items a week" className={inp} /></div>
      <div><label className={lab}>{rule ? 'Do (one per line)' : 'Steps (one per line)'}</label><textarea value={steps} onChange={e => setSteps(e.target.value)} rows={3} className={inp} /></div>
      {rule && <div><label className={lab}>Do not (one per line)</label><textarea value={donts} onChange={e => setDonts(e.target.value)} rows={2} className={inp} /></div>}
      <div>
        <p className={lab}>If it is {rule ? 'broken' : 'not done'}: what happens</p>
        {vs.map((v, i) => (
          <div key={i} className="mb-1.5 space-y-1 rounded-lg border border-red-100 bg-white p-2">
            <textarea value={v.text} onChange={e => setV(i, { text: e.target.value })} rows={2} placeholder="What exactly breaks it" className={inp} />
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 text-[12px] font-semibold text-gray-700">Points <input type="number" min={0} max={20} value={v.points} onChange={e => setV(i, { points: e.target.value })} className="w-14 rounded border border-gray-300 px-1 py-1 text-[13px]" /></label>
              <select value={v.by} onChange={e => setV(i, { by: e.target.value })} className="rounded border border-gray-300 px-1 py-1 text-[12px]"><option value="manager">A manager records it</option><option value="app">The app records it</option></select>
              <label className="flex items-center gap-1 text-[12px] font-bold text-red-700"><input type="checkbox" checked={!!v.dismissal} onChange={e => setV(i, { dismissal: e.target.checked })} />Instant dismissal</label>
              {vs.length > 1 && <button type="button" onClick={() => setVs(a => a.filter((_, k) => k !== i))} className="ml-auto text-[12px] font-semibold text-red-600">Remove</button>}
            </div>
          </div>))}
        <button type="button" onClick={() => setVs(a => [...a, { text: '', points: '1', by: 'manager' }])} className="rounded-full bg-white px-3 py-1 text-[12px] font-bold text-blue-700 ring-1 ring-blue-200">＋ Add a line</button>
      </div>
      {rule && <div><label className={lab}>Who must keep it?</label><select value={audience} onChange={e => setAudience(e.target.value)} className={inp}><option value="staff">All staff</option><option value="managers">Managers and owners only</option></select></div>}
      {rule && <label className="flex items-start gap-2 text-[13px] text-gray-800"><input type="checkbox" checked={appChecks} onChange={e => setAppChecks(e.target.checked)} className="mt-0.5 h-4 w-4" /><span><b>The app checks this itself</b> and shows what is wrong.</span></label>}
      {rule && <div><label className={lab}>Not a breach (optional)</label><input value={notV} onChange={e => setNotV(e.target.value)} className={inp} /></div>}
      {l.law_type === 'target' && <div className="grid grid-cols-2 gap-2">
        <div><label className={lab}>The number each week</label><input type="number" min={1} value={tn} onChange={e => setTn(e.target.value)} className={inp} /></div>
        <div><label className={lab}>First week (a Monday)</label><input type="date" value={tfrom} onChange={e => setTfrom(e.target.value)} className={inp} /></div>
        <label className="col-span-2 flex items-start gap-2 text-[12px] text-gray-800"><input type="checkbox" checked={tscale} onChange={e => setTscale(e.target.checked)} className="mt-0.5" />A week with fewer than 5 working days scales the number to the days worked.</label>
      </div>}
      {l.law_type === 'flag' && <div><label className={lab}>Fix at least this many each working day (empty = no daily number)</label><input type="number" min={1} value={perDay} onChange={e => setPerDay(e.target.value)} className={inp} /></div>}
      <div>
        <label className={lab}>Remind staff of what happens if it is {rule ? 'broken' : 'not done'}</label>
        <select value={reminder} onChange={e => setReminder(e.target.value)} className={inp}><option value="none">No reminder</option><option value="login">After login, before work starts</option><option value="first_sale">After the first sale of the day, and again at mid-day</option></select>
      </div>
      {fix && <label className="flex items-start gap-2 text-[13px] text-gray-800"><input type="checkbox" checked={mgrOnly} onChange={e => setMgrOnly(e.target.checked)} className="mt-0.5 h-4 w-4" /><span><b>🔒 Only managers and owners see this task.</b> Staff do not see it in the To do list.</span></label>}
      <button type="button" onClick={onFull} className="w-full rounded-lg bg-gray-100 py-2 text-[12px] font-bold text-gray-700">More settings: open the full form</button>
      {fix?.showCheck && <label className="flex items-start gap-2 text-[13px] text-gray-800"><input type="checkbox" checked={isCheck} onChange={e => setIsCheck(e.target.checked)} className="mt-0.5 h-4 w-4" /><span><b>This is a check, not a fault.</b> The Manager looks, then confirms &quot;fine&quot;. It sits in the Checks group.</span></label>}
      <div className="sticky bottom-0 -mx-2.5 -mb-2.5 border-t border-blue-200 bg-white px-2.5 py-2">
        {err && <p className="pb-1.5 text-[12px] font-semibold text-red-600">{err}</p>}
        <button type="button" disabled={busy} onClick={() => void save()} className="w-full rounded-xl bg-blue-600 py-2.5 text-[14px] font-bold text-white disabled:opacity-50">{busy ? 'Saving…' : 'Save changes'}</button>
      </div>
    </div>
  )
}
