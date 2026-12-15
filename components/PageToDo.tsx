'use client'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { pageOfLaw } from '@/lib/taskPage'

// The "✅ To do" dropdown for a page that is not a ListEngine list (15 Dec 2026), e.g. Adverts: this page's tasks (T) and, below, its rules (R), same as the To do
// dropdown on every other page. The count is the tasks only; rules are never counted or ticked. Which page an item belongs to is the same as on Rules and tasks
// (an owner's page override wins), so moving an item there moves it here.
type L = { id: number; law_type: string; category: string | null; sub: string; text: string; title: string | null; frequency: string | null; law_time: string | null; assignment: string | null; audience: string }
type D = { rules: L[]; tasks: L[]; pages?: Record<number, string> }
const t = (s: string | null | undefined) => String(s ?? '').replace(/\s+/g, ' ').trim()
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export default function PageToDo({ pages }: { pages: string[] }) {
  const [d, setD] = useState<D | null>(null)
  const [open, setOpen] = useState(false)
  const [top, setTop] = useState(80)
  useEffect(() => { fetch('/api/rule-links', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setD((j?.data ?? j) as D)).catch(() => setD(null)) }, [])
  const mine = (l: L) => pages.includes(d?.pages?.[l.id] ?? pageOfLaw(l.category, l.sub) ?? 'Team')
  const tasks = (d?.tasks ?? []).filter(mine), rules = (d?.rules ?? []).filter(mine)
  if (!d || (tasks.length === 0 && rules.length === 0)) return null
  const who = (l: L) => { const a = t(l.assignment); return a.toLowerCase().startsWith('person:') ? cap(a.slice(7)) : a ? cap(a) : 'Everyone' }
  const when = (l: L) => (l.law_type === 'flag' ? 'When rows exist' : l.law_type === 'target' ? 'Weekly target' : [t(l.law_time).slice(0, 5), cap(t(l.frequency))].filter(Boolean).join(' · '))
  const head = 'bg-gray-100 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-700'
  return (
    <>
      <button type="button" aria-expanded={open} onClick={e => { setTop(e.currentTarget.getBoundingClientRect().bottom + 4); setOpen(v => !v) }} className="shrink-0 rounded-full border border-amber-400 bg-amber-50 px-2.5 py-0.5 text-[12px] font-bold text-amber-900">✅ Tasks &amp; Rules {tasks.length}</button>
      {open && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[80]" onClick={() => setOpen(false)}>
          <div className="absolute inset-x-2 max-h-[60vh] overflow-y-auto rounded-xl border border-gray-300 bg-white shadow-xl sm:inset-x-auto sm:left-4 sm:w-80" style={{ top }} onClick={e => e.stopPropagation()}>
            {tasks.length > 0 && <p className={head}>Tasks for this page</p>}
            {tasks.map(l => <div key={'t' + l.id} className="flex items-start gap-2 border-b border-gray-100 px-3 py-2"><span className="mt-0.5 rounded bg-green-100 px-1 text-[10px] font-extrabold text-green-800">T</span><span className="min-w-0 flex-1"><span className="block text-[14px] font-bold leading-snug text-gray-900">{t(l.title) || t(l.text)}</span><span className="block text-[11px] font-semibold text-indigo-700">{who(l)}{when(l) ? ` · ${when(l)}` : ''}</span></span></div>)}
            {rules.length > 0 && <p className={head}>Rules for this page: always apply</p>}
            {rules.map(l => <div key={'r' + l.id} className="flex items-start gap-2 border-b border-gray-100 px-3 py-2"><span className="mt-0.5 rounded bg-blue-100 px-1 text-[10px] font-extrabold text-blue-800">R</span><span className="min-w-0 flex-1 text-[14px] leading-snug text-gray-900">{t(l.title) || t(l.text)}</span></div>)}
          </div>
        </div>, document.body)}
    </>
  )
}
