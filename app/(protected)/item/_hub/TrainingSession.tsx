'use client'
import { useCallback, useEffect, useMemo, useState } from 'react'

// The training session (19 Dec 2026): the whole app as a list of pages and topics, in teaching order, with two ticks for each topic: Taught and Practised. The owner and Joe tick while they
// teach; a staff member sees only their own ticks. Topics can be added, renamed, moved and deleted (the Edit topics switch).
type Topic = { id: number; title: string; taught_at: string | null; taught_by: string | null; practised_at: string | null; practised_by: string | null }
type PageG = { page: string; topics: Topic[] }
type Group = { group: string; pages: PageG[] }
type Data = { people: string[]; person: string; mgr: boolean; groups: Group[] }
const nm = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const dd = (s: string | null) => (s ? s.slice(5, 10).replace('-', '/') : '')

export default function TrainingSession({ readOnlyFor }: { readOnlyFor?: string }) {
  const [d, setD] = useState<Data | null>(null)
  const [who, setWho] = useState(readOnlyFor ?? '')
  const [edit, setEdit] = useState(false)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [err, setErr] = useState('')
  const load = useCallback(async (person: string, firstLoad = false) => {
    const r = await fetch(`/api/training-session${person ? `?person=${encodeURIComponent(person)}` : ''}`, { cache: 'no-store' }).catch(() => null)
    const j = r && r.ok ? await r.json().catch(() => null) : null
    const x = (j?.data ?? j) as Data | null
    if (!x) { setErr('Could not load the training session.'); return }
    setErr(''); setD(x); setWho(x.person)
    if (firstLoad) { const next = x.groups.flatMap(g => g.pages).find(p => p.topics.some(t => !t.taught_at)); if (next) setOpen(o => ({ ...o, [next.page]: true })) }
  }, [])
  useEffect(() => { void load(readOnlyFor ?? '', true) }, [load, readOnlyFor])
  const mgr = !!d?.mgr && !readOnlyFor
  const all = useMemo(() => (d?.groups ?? []).flatMap(g => g.pages.flatMap(p => p.topics)), [d])
  const taught = all.filter(t => t.taught_at).length, practised = all.filter(t => t.practised_at).length
  const post = async (url: string, method: string, body: Record<string, unknown>) => {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    if (!r || !r.ok) { const j = await r?.json().catch(() => null); setErr((j as { error?: string } | null)?.error ?? 'Could not save.'); return false }
    setErr(''); return true
  }
  const tick = async (t: Topic, field: 'taught' | 'practised') => {
    if (!mgr) return
    const on = field === 'taught' ? !t.taught_at : !t.practised_at, now = new Date().toISOString()
    setD(x => x && ({ ...x, groups: x.groups.map(g => ({ ...g, pages: g.pages.map(p => ({ ...p, topics: p.topics.map(y => y.id !== t.id ? y : field === 'taught' ? (on ? { ...y, taught_at: now } : { ...y, taught_at: null, practised_at: null }) : (on ? { ...y, taught_at: y.taught_at ?? now, practised_at: now } : { ...y, practised_at: null })) })) })) }))
    if (!(await post('/api/training-session', 'PATCH', { person: who, topic: t.id, [field]: on }))) void load(who)
  }
  const topicApi = async (body: Record<string, unknown>) => { if (await post('/api/training-session', 'POST', body)) await load(who) }
  const nextUp = () => {
    const p = (d?.groups ?? []).flatMap(g => g.pages).find(x => x.topics.some(t => !t.taught_at)); if (!p) return
    const t = p.topics.find(x => !x.taught_at)!
    setOpen(o => ({ ...o, [p.page]: true }))
    setTimeout(() => document.getElementById(`ts-topic-${t.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80)
  }
  if (!d) return <p className="p-3 text-[12px] text-gray-500">{err || 'Loading…'}</p>
  const tickCls = (on: boolean, tone: string) => `!min-h-0 h-7 shrink-0 rounded-full px-2 text-[11px] font-bold leading-7 ${on ? tone : 'border border-gray-300 bg-white text-gray-500'}`
  return (
    <div className="pb-24">
      <div className="sticky top-0 z-10 border-b border-gray-200 bg-white px-2 py-1.5">
        {mgr && <div className="flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none]">{d.people.map(p => <button key={p} type="button" onClick={() => void load(p)} className={`!min-h-0 h-7 shrink-0 rounded-full px-3 text-[12px] font-bold leading-7 ${p === who ? 'bg-[#14213D] text-white' : 'border border-gray-300 bg-white text-gray-700'}`}>{nm(p)}</button>)}</div>}
        <div className="flex items-center gap-2 text-[12px]">
          <span className="min-w-0 flex-1 font-bold text-gray-900">{readOnlyFor ? 'My training session' : nm(who)}: <span className="text-green-700">{taught} of {all.length} taught</span> · <span className="text-blue-700">{practised} practised</span></span>
          <button type="button" onClick={nextUp} className="!min-h-0 h-7 shrink-0 rounded-full bg-amber-100 px-3 text-[11px] font-bold leading-7 text-amber-900">Next topic</button>
          {mgr && <button type="button" onClick={() => setEdit(e => !e)} className={`!min-h-0 h-7 shrink-0 rounded-full px-3 text-[11px] font-bold leading-7 ${edit ? 'bg-[#14213D] text-white' : 'border border-gray-300 text-gray-700'}`}>Edit topics</button>}
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100"><div className="h-full bg-green-500" style={{ width: `${all.length ? Math.round((taught / all.length) * 100) : 0}%` }} /></div>
        {err && <p className="mt-1 text-[12px] font-semibold text-red-600">{err}</p>}
      </div>
      {d.groups.map(g => (
        <section key={g.group}>
          <p className="bg-slate-800 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-white">{g.group}</p>
          {g.pages.map(p => {
            const nT = p.topics.filter(t => t.taught_at).length, isOpen = !!open[p.page]
            return (
              <div key={p.page} className="border-b border-gray-200">
                <button type="button" onClick={() => setOpen(o => ({ ...o, [p.page]: !o[p.page] }))} className="flex w-full items-center gap-2 bg-slate-100 px-3 py-1.5 text-left">
                  <span className="w-3 text-[11px] text-gray-500">{isOpen ? '▾' : '▸'}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-gray-900">{p.page}</span>
                  <span className={`shrink-0 text-[11px] font-bold ${p.topics.length && nT === p.topics.length ? 'text-green-700' : 'text-gray-500'}`}>{nT}/{p.topics.length}</span>
                </button>
                {isOpen && (
                  <div>
                    {p.topics.length === 0 && <p className="px-3 py-1 text-[12px] text-gray-400">No topics yet.</p>}
                    {p.topics.map((t, i) => (
                      <div key={t.id} id={`ts-topic-${t.id}`} className="flex items-center gap-1.5 border-t border-gray-100 px-3 py-1">
                        <span className={`min-w-0 flex-1 text-[12px] leading-snug ${t.taught_at ? 'text-gray-500' : 'font-semibold text-gray-900'}`}>{t.title}</span>
                        {edit && mgr ? (
                          <span className="flex shrink-0 items-center gap-1">
                            <button type="button" disabled={i === 0} onClick={() => void topicApi({ action: 'move', id: t.id, dir: -1 })} className="!min-h-0 !min-w-0 h-6 w-6 rounded bg-gray-100 text-[11px] disabled:opacity-30">▲</button>
                            <button type="button" disabled={i === p.topics.length - 1} onClick={() => void topicApi({ action: 'move', id: t.id, dir: 1 })} className="!min-h-0 !min-w-0 h-6 w-6 rounded bg-gray-100 text-[11px] disabled:opacity-30">▼</button>
                            <button type="button" onClick={() => { const v = window.prompt('Topic', t.title); if (v && v.trim()) void topicApi({ action: 'rename', id: t.id, title: v }) }} className="!min-h-0 !min-w-0 h-6 w-6 rounded bg-gray-100 text-[11px]">✎</button>
                            <button type="button" onClick={() => { if (window.confirm(`Delete "${t.title}"? Its ticks for every person go too.`)) void topicApi({ action: 'delete', id: t.id }) }} className="!min-h-0 !min-w-0 h-6 w-6 rounded bg-red-50 text-[11px] text-red-700">✕</button>
                          </span>
                        ) : (
                          <>
                            <button type="button" disabled={!mgr} onClick={() => void tick(t, 'taught')} aria-pressed={!!t.taught_at} title={t.taught_by ? `Taught by ${t.taught_by}` : 'Tap when you have taught it'} className={tickCls(!!t.taught_at, 'bg-green-600 text-white')}>{t.taught_at ? `✓ Taught ${dd(t.taught_at)}` : 'Taught'}</button>
                            <button type="button" disabled={!mgr} onClick={() => void tick(t, 'practised')} aria-pressed={!!t.practised_at} title={t.practised_by ? `Practised, confirmed by ${t.practised_by}` : 'Tap when they have practised it'} className={tickCls(!!t.practised_at, 'bg-blue-600 text-white')}>{t.practised_at ? `✓ Practised ${dd(t.practised_at)}` : 'Practised'}</button>
                          </>
                        )}
                      </div>
                    ))}
                    {edit && mgr && <button type="button" onClick={() => { const v = window.prompt(`New topic for ${p.page}`); if (v && v.trim()) void topicApi({ action: 'add', page: p.page, title: v }) }} className="m-2 !min-h-0 h-7 rounded-full border border-dashed border-gray-400 px-3 text-[12px] font-bold leading-7 text-gray-700">＋ Add a topic to {p.page}</button>}
                  </div>
                )}
              </div>
            )
          })}
        </section>
      ))}
    </div>
  )
}
