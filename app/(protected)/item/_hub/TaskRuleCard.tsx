'use client'
import { COLUMN_OF_LAW, COLUMN_FIXES } from '@/lib/columnFixes'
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
export type FixEdit = { link?: { listKey: string; chipKey: string }; textKey: string; howText?: string; fallback: string; isCheck: boolean; showCheck: boolean; managersOnly?: boolean; showNames?: boolean; exclude?: { value: import('@/lib/fixExclusions').FixExclusion; options: import('./ListEngine').ExcludeOptions }; cols?: { key: string; label: string; on: boolean }[]; onSaved: () => void }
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
  const [video, setVideo] = useState(false)
  useEffect(() => { if (mgr) void import('../../laws/LawsClient').then(m => setDraft(m.lawToDraft(l0))) }, [mgr, l0.id])   // the settings page: the same form as New task, filled in with this task
  const [msg, setMsg] = useState('')
  const media = !!area && !!(area.guide || (area.training && hasTraining(area.training))) && vs.some(v => v.chapter)
  const refresh = async () => { onChanged?.(); try { const r = await fetch(`/api/page-laws?id=${l.id}`, { cache: 'no-store' }); const d = await r.json(); const row = (Array.isArray(d) ? d : d?.data ?? [])[0]; if (row) setL(row as FullLaw) } catch { /* keep what we have */ } }
  const del = async () => { if (!confirm(`Delete this ${l.law_type === 'standing' || l.law_type === 'app' ? 'rule' : 'task'}?`)) return; const r = await fetch(`/api/page-laws/${l.id}`, { method: 'DELETE' }); if (r.ok) { onChanged?.(); onClose() } else setMsg('Could not delete.') }
  const approve = async () => { const r = await fetch('/api/page-laws/approve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: l.id }) }); if (r.ok) { setMsg('Approved.'); void refresh() } else setMsg('Could not approve.') }
  const toggleCatchup = async (on: boolean) => { await fetch('/api/catchup', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lawId: l.id, on }) }); dropJson('/api/catchup?all=1'); reloadCu() }
  const colKey = (l as { flag_key?: string | null }).flag_key ? COLUMN_OF_LAW[(l as { flag_key?: string | null }).flag_key as string] : (l as { target_measure?: string | null }).target_measure === 'counts' ? 'eint' : undefined
  const locked = mgr && !fix && !!colKey   // a column's task is edited only from the column's settings (hold its header on Live), so opened from anywhere else the editor is off
  const btn = 'rounded-lg px-3 py-1.5 text-[13px] font-bold'
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div className="max-h-[88vh] w-full space-y-2 overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2"><p className="text-[15px] font-bold text-gray-900">{l.code && <span className="mr-1 rounded bg-[#14213D] px-1 text-[11px] font-extrabold text-white">{l.code}</span>}{l.title || l.text.slice(0, 80)}</p><button type="button" onClick={onClose} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button></div>
        {msg && <p className="rounded-lg bg-gray-900 px-2 py-1 text-[12px] font-semibold text-white">{msg}</p>}
        {!mgr && extra}
        {mgr && fix && extra}   {/* opened from a column: its tasks and settings come first, the editor below */}
        {l.status === 'draft' && <p className="rounded-lg bg-amber-50 p-2 text-[12px] font-bold text-amber-800">Draft: not in force yet.{mgr ? ' Read it, edit if needed, then approve.' : ''}</p>}
        {mgr && <div className="flex flex-wrap items-center gap-1.5"><span className="text-[12px]" title="Managers and owners only: staff do not see these buttons">🔒</span>
          {l.status === 'draft' && <button type="button" onClick={() => void approve()} className={`${btn} bg-green-600 text-white`}>✓ Approve</button>}
          {!locked && <button type="button" onClick={() => void del()} className={`${btn} bg-red-50 text-red-700`}>🗑 Delete</button>}
        </div>}
        {!mgr && <>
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
        </>}
        {locked && <p className="rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-[13px] font-bold text-slate-800">⚙ Every setting of this task is in the {colKey === 'eint' ? 'Count every' : COLUMN_FIXES[colKey!]?.label ?? 'column'} column on Live: hold its header (the gear) to change it. It is kept in one place.</p>}
        {mgr && draft && !locked && <LawEditor key={l.id} inline d={draft} fix={fix} kind={l.law_type === 'standing' || l.law_type === 'app' ? 'rule' : l.law_type === 'recurring' ? undefined : 'task'} lockType={l.law_type === 'flag' || l.law_type === 'target'} tasks={[]} subs={[]} onClose={onClose} onSaved={m => { setMsg(m); void refresh() }} />}
        {mgr && !fix && extra}
        {mgr && vs.some(v => v.by !== 'app') && <div className="space-y-1"><p className="text-[11px] font-bold uppercase text-red-700">Log a violation</p>{vs.map((v, i) => v.by !== 'app' ? <div key={i} className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50/40 px-2.5 py-1.5"><p className="min-w-0 flex-1 text-[13px] text-gray-900">{v.text}</p><button type="button" onClick={() => setLogFor({ law: l, vi: i })} className="shrink-0 rounded-lg bg-red-600 px-2.5 py-1 text-[12px] font-bold text-white">Log</button></div> : null)}</div>}
        {mgr && l.law_type === 'target' && <label className="flex items-start gap-3 rounded-xl bg-red-50 p-3 text-[13px] font-semibold text-gray-800"><input type="checkbox" checked={catchupOn} onChange={e => void toggleCatchup(e.target.checked)} className="mt-0.5 h-5 w-5" /><span>Finish it before using the app<span className="block text-[12px] font-normal text-gray-600">A staff member who misses it cannot clock in on Monday until they have caught up. Managers are not affected.</span></span></label>}
        {why && <details open className={sec}><summary className="cursor-pointer text-[13px] font-bold text-gray-800">Why it exists</summary><div className="space-y-1 pb-1 text-[12px] leading-snug text-gray-800"><p><b>Why:</b> {why.exists}</p><p><b>What it solves:</b> {why.solves}</p><p><b>How it helps:</b> {why.helps}</p><p><b>If it is not done:</b> {why.loss}</p></div></details>}
        <details className={sec}><summary className="cursor-pointer text-[13px] font-bold text-gray-800">Record, last 30 days {rec ? `(${mine.length})` : ''}</summary>{rec === null ? <p className="py-1 text-[12px] text-gray-400">Loading…</p> : mine.length === 0 ? <p className="py-1 text-[12px] text-gray-500">Nothing recorded.</p> : <ul className="space-y-0.5 py-1 text-[12px] text-gray-800">{mine.map((r, i) => <li key={i}>{r.t}</li>)}</ul>}</details>
        {mgr && l.status !== 'draft' && <details className={sec}><summary className="cursor-pointer text-[13px] font-bold text-gray-800">🔒 Training</summary><div className="pb-1"><LawTraining lawId={l.id} title={l.title || l.text.slice(0, 60)} /></div></details>}
        <div className="flex flex-wrap gap-1.5">
          {l.status !== 'draft' && (l.quiz_n ?? 0) > 0 && (sig?.signer ? <button type="button" onClick={() => setQuiz(true)} className={`${btn} bg-indigo-600 text-white`}>📝 Practice quiz</button> : <span className="self-center text-[12px] text-gray-500">{l.quiz_n} practice quiz question{l.quiz_n === 1 ? '' : 's'}.</span>)}
          {media && <button type="button" onClick={() => setVideo(true)} className={`${btn} bg-indigo-50 text-indigo-800`}>🎬 Watch the video</button>}
        </div>
      </div>
      {logFor && <LawLogViolation target={logFor} targets={tg?.targets ?? []} onClose={() => setLogFor(null)} onDone={m => { setMsg(m); setLogFor(null); void refresh() }} />}
      {quiz && <LawQuizSheet law={l} onClose={() => setQuiz(false)} onDone={() => setQuiz(false)} />}
      {video && area && <div className="fixed inset-0 z-[95] flex flex-col bg-white" onClick={e => e.stopPropagation()}><div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2"><p className="text-[15px] font-bold text-[#14213D]">🎬 {area.label}</p><button type="button" onClick={() => setVideo(false)} className="rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-bold text-gray-700">Close</button></div><div className="min-h-0 flex-1 overflow-y-auto"><AreaMedia areaKey={area.key} /></div></div>}
    </div>
  )
}

