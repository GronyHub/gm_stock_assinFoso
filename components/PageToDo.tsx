'use client'
import { useCallback, useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { isOwnerLevel } from '@/lib/roles'
import { pageOfLaw } from '@/lib/taskPage'
import { ASSIGNMENTS } from '@/lib/assignment'
import { parseViolations } from '@/lib/lawViolations'
import { TodoTable, type TodoRow } from '@/app/(protected)/item/_hub/ListEngine'
import TaskRuleCard from '@/app/(protected)/item/_hub/TaskRuleCard'
import type { FullLaw } from '@/app/(protected)/laws/LawsClient'

// The "✅ To do" button of a page that is not a list (Adverts, Shop checks, Rota, Time, Done, Points...): it opens the same To do table as a list page, with this page's
// tasks, fix tasks and rules (16 Dec 2026). The owner changes the settings in the cells and uses the Actions page; staff only read. Which page a task belongs to is the
// same as on Rules and tasks (an owner's page override wins).
type L = FullLaw & { status?: string }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export default function PageToDo({ pages }: { pages: string[] }) {
  const { data: session } = useSession()
  const owner = isOwnerLevel(session?.user as never)
  const [laws, setLaws] = useState<L[] | null>(null)
  const [over, setOver] = useState<Record<number, string>>({})
  const [open, setOpen] = useState(false)
  const [card, setCard] = useState<L | null>(null)
  const load = useCallback(() => {
    fetch('/api/page-laws', { cache: 'no-store' }).then(r => (r.ok ? r.json() : [])).then(j => setLaws((Array.isArray(j) ? j : j?.data ?? []) as L[])).catch(() => setLaws([]))
    fetch('/api/rule-links', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setOver(((j?.data ?? j)?.pages ?? {}) as Record<number, string>)).catch(() => {})
  }, [])
  useEffect(load, [load])
  const mine = (laws ?? []).filter(l => ['recurring', 'target', 'flag', 'standing', 'app'].includes(l.law_type) && (l.status === 'live' || (owner && l.status === 'draft')) && pages.includes(over[l.id] ?? pageOfLaw(l.category, l.subcategory) ?? ''))
  if (!laws || (mine.length === 0 && !owner)) return null   // the owner keeps the button on an empty page: the app tasks of the page are in its table
  const who = (l: L) => { const a = String(l.assignment ?? '').trim(); const low = a.toLowerCase(); return low.startsWith('person:') ? cap(a.slice(7)) : ASSIGNMENTS.find(x => x.key === low)?.label ?? (a ? cap(a) : 'Everyone') }
  const rows: TodoRow[] = mine.map(l => {
    const vs = parseViolations(l.violations), kind = l.law_type === 'flag' ? 'fix' as const : l.law_type === 'recurring' || l.law_type === 'target' ? 'task' as const : 'rule' as const
    const pg = over[l.id] ?? pageOfLaw(l.category, l.subcategory) ?? ''
    return { key: String(l.id), kind, col: pg.slice(0, 10), ord: kind === 'fix' ? 100 : kind === 'task' ? 200 : 300, title: (l.title || l.text).replace(/\s+/g, ' ').trim(), who: kind === 'rule' ? '' : who(l), pts: vs.reduce((m, v) => Math.max(m, v.points), 0) || null, n: null, how: '', facts: '', when: '', mgr: l.audience === 'managers', law: l, pos: [], viol: vs }
  }).sort((a, b) => a.ord - b.ord || a.title.localeCompare(b.title))
  const n = mine.filter(l => l.law_type !== 'standing' && l.law_type !== 'app').length
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="chip-xs !min-h-0 shrink-0 rounded-full border border-amber-400 bg-amber-50 px-2 text-[11px] font-bold leading-5 text-amber-900">✅ To do {n}</button>
      {open && <TodoTable appPages={pages} pageName={pages[0]} rows={rows} canEdit={owner} onChanged={load} onClose={() => setOpen(false)} onPick={() => {}} onInfo={r => { if (r.law) setCard(r.law as L) }} />}
      {card && <TaskRuleCard law={card} onClose={() => setCard(null)} onChanged={load} />}
    </>
  )
}
