'use client'
import { useCallback, useEffect, useState } from 'react'
import PageToDo from '@/components/PageToDo'
import { staffLabel } from '@/lib/staffList'

// Shop checks (15 Dec 2026): "Is the shop in order today?" One line at the top, then each of the six pages as a row (done today or not, who, when, photo), the
// last seven days as a strip, and the recent repair and unfortunate-event reports. The tasks are the ones on Rules and tasks; ticking stays on the Tasks list.
type Task = { id: number; page: string; title: string; time: string; frequency: string; due: boolean; done: boolean; by: string | null; at: string | null; photo: string | null; week: (string | null)[] }
type Rep = { id: number; kind: string; day: string; note: string; photo: string | null; by: string; fixed: { at: string; by: string | null } | null }
type D = { pages: string[]; tasks: Task[]; today: string; days: string[]; reports: Rep[] }
export const SHOP_PAGES = ['Arrangement', 'Cleanliness', 'Customer display', 'Prop. Exp.']
const hm = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); return isNaN(+d) ? '' : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) }
const DOT: Record<string, string> = { y: 'bg-green-500', n: 'bg-red-500', '-': 'bg-gray-200' }

export default function ShopChecksPage() {
  const [d, setD] = useState<D | null>(null), [bad, setBad] = useState(false), [open, setOpen] = useState<string | null>(null)
  const load = useCallback(() => { fetch('/api/shop-checks', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const v = (j?.data ?? j) as D | null; if (v?.tasks) setD(v); else setBad(true) }).catch(() => setBad(true)) }, [])
  useEffect(load, [load])
  if (bad) return <p className="p-4 text-sm text-gray-600">Could not load the Shop checks. Pull down to try again.</p>
  if (!d) return <p className="p-4 text-sm text-gray-500">Loading…</p>
  const due = d.tasks.filter(t => t.due), done = due.filter(t => t.done).length, now = new Date().toTimeString().slice(0, 5)
  const late = due.filter(t => !t.done && t.time && t.time < now).length
  const reps = d.reports.filter(r => !r.fixed), fixedReps = d.reports.filter(r => r.fixed)
  const mark = async (id: number, undo = false) => { const r = await fetch('/api/shop-checks', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, undo }) }).catch(() => null); if (!r || !r.ok) window.alert('Could not save.'); else load() }
  return (
    <div className="pb-28">
      <div className={`flex items-center gap-2 px-3 py-2 text-[13px] font-bold ${late ? 'bg-red-50 text-red-800' : 'bg-green-50 text-green-800'}`}>
        <span className="min-w-0 flex-1">Shop checks today: {done} of {due.length} done{late ? `, ${late} late` : ''}{reps.length ? `, ${reps.length} open report${reps.length === 1 ? '' : 's'}` : ''}</span>
        <PageToDo pages={SHOP_PAGES} />
      </div>
      {SHOP_PAGES.map(p => {
        const ts = d.tasks.filter(t => t.page === p), dueN = ts.filter(t => t.due), doneN = dueN.filter(t => t.done).length, isOpen = open === p
        return (
          <section key={p} className="border-b-2 border-red-500">
            <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p)} className="flex w-full items-center gap-2 bg-slate-100 px-3 py-1.5 text-left">
              <span className="min-w-0 flex-1 text-[13px] font-extrabold text-slate-800">{p === 'Prop. Exp.' ? 'Properties: equipment, repairs, security' : `${p} Page`}</span>
              <span className={`text-[12px] font-bold ${dueN.length === 0 ? 'text-gray-400' : doneN === dueN.length ? 'text-green-700' : 'text-red-700'}`}>{dueN.length === 0 ? 'No tasks yet' : `${doneN}/${dueN.length} done`}</span>
              <span aria-hidden="true" className="text-gray-400">{isOpen ? '▾' : '▸'}</span>
            </button>
            {isOpen && (ts.length === 0 ? <p className="px-3 py-2 text-[12px] text-gray-500">Nothing set for this page yet. Add or move tasks here on Rules and tasks.</p> : ts.map(t => (
              <div key={t.id} className="flex items-center gap-2 border-t border-gray-100 px-3 py-1.5">
                <span aria-hidden="true" className={`text-[15px] ${t.done ? 'text-green-600' : t.due ? 'text-red-600' : 'text-gray-300'}`}>{t.done ? '✓' : t.due ? '○' : '–'}</span>
                <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold leading-snug text-gray-900">{t.title}</span>
                  <span className="block text-[11px] text-gray-500">{t.done ? `Done ${hm(t.at)} by ${staffLabel(String(t.by ?? '').toLowerCase())}` : t.due ? `Not done${t.time ? `, due ${t.time}` : ''}` : `Not due today${t.frequency ? ` · ${t.frequency}` : ''}`}</span></span>
                {t.photo && <a href={t.photo} target="_blank" rel="noreferrer" className="shrink-0 text-[11px] font-bold text-blue-700 underline">Photo</a>}
                <span className="flex shrink-0 gap-0.5" aria-label="Last 7 days">{t.week.map((w, i) => <span key={i} className={`h-2.5 w-2.5 rounded-sm ${w === null ? (t.done ? 'bg-green-500' : 'border border-gray-400') : DOT[w]}`} />)}</span>
              </div>
            )))}
          </section>
        )
      })}
      <p className="bg-gray-100 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-700">Repairs and unfortunate events: still to fix</p>
      {reps.length === 0 ? <p className="px-3 py-2 text-[12px] text-gray-500">Nothing open.</p> : reps.map(r => (
        <div key={r.id} className="flex items-start gap-2 border-b border-gray-100 px-3 py-1.5">
          <span className="mt-0.5 shrink-0 rounded bg-amber-100 px-1 text-[10px] font-extrabold text-amber-900">{r.kind === 'Repair' ? 'FIX' : 'EVENT'}</span>
          <span className="min-w-0 flex-1"><span className="block text-[13px] leading-snug text-gray-900">{r.note || '(no note)'}</span><span className="block text-[11px] text-gray-500">{r.day} · {staffLabel(r.by.toLowerCase())}</span></span>
          {r.photo && <a href={r.photo} target="_blank" rel="noreferrer" className="shrink-0 text-[11px] font-bold text-blue-700 underline">Photo</a>}
          <button type="button" onClick={() => void mark(r.id)} className="shrink-0 rounded-full border border-green-600 bg-green-50 px-2.5 py-0.5 text-[12px] font-bold text-green-800">Mark fixed</button>
        </div>
      ))}
      {fixedReps.length > 0 && <p className="bg-gray-100 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-700">Fixed lately</p>}
      {fixedReps.map(r => (
        <div key={r.id} className="flex items-start gap-2 border-b border-gray-100 px-3 py-1.5 text-gray-400">
          <span className="min-w-0 flex-1"><span className="block text-[13px] leading-snug line-through">{r.note || '(no note)'}</span><span className="block text-[11px]">Fixed {hm(r.fixed!.at)} by {staffLabel(String(r.fixed!.by ?? '').toLowerCase())}</span></span>
          <button type="button" onClick={() => void mark(r.id, true)} className="shrink-0 text-[11px] font-bold text-gray-500 underline">Undo</button>
        </div>
      ))}
    </div>
  )
}
