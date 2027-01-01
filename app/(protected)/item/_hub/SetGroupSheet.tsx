'use client'
import { useMemo, useState } from 'react'
import { reloadJson, c2 } from './HubListKit'

// "Set groups" (1 Jan 2027): the related expenses under each property, with a tick box on every one. Tick some, type or choose the group once for that property, Save. Only related expenses change.
export type GroupRow = { id: number; propId: number; prop: string; desc: string; date: string; amount: number | null; group: string }

export default function SetGroupSheet({ rows, onClose }: { rows: GroupRow[]; onClose: () => void }) {
  const [onlyMissing, setOnlyMissing] = useState(true)
  const [ticked, setTicked] = useState<Set<number>>(new Set())
  const [groupFor, setGroupFor] = useState<Record<number, string>>({})
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<string | null>(null)

  const shown = useMemo(() => rows.filter(r => !onlyMissing || !r.group), [rows, onlyMissing])
  const sections = useMemo(() => {
    const m = new Map<number, { propId: number; prop: string; items: GroupRow[] }>()
    for (const r of shown) { const s = m.get(r.propId) ?? { propId: r.propId, prop: r.prop, items: [] }; s.items.push(r); m.set(r.propId, s) }
    return Array.from(m.values()).sort((a, b) => a.prop.localeCompare(b.prop, 'en', { sensitivity: 'base' }))
  }, [shown])
  // The groups already used for each property, so the same name is typed the same way.
  const groupsOf = useMemo(() => {
    const m = new Map<number, Set<string>>()
    for (const r of rows) if (r.group) { const s = m.get(r.propId) ?? new Set<string>(); s.add(r.group); m.set(r.propId, s) }
    return m
  }, [rows])

  const toggle = (id: number) => setTicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const toggleAll = (ids: number[]) => setTicked(prev => { const all = ids.every(id => prev.has(id)); const n = new Set(prev); for (const id of ids) { if (all) n.delete(id); else n.add(id) } return n })

  // One save per property section: its ticked expenses get the group typed for that section.
  const save = async () => {
    setMsg(null)
    const jobs = sections.map(s => ({ s, ids: s.items.filter(r => ticked.has(r.id)).map(r => r.id), group: (groupFor[s.propId] ?? '').trim() })).filter(j => j.ids.length)
    if (!jobs.length) { setMsg('Tick at least one expense.'); return }
    if (jobs.some(j => !j.group)) { setMsg('Type or choose the group for each property that has ticked expenses.'); return }
    setBusy(true)
    let done = 0, failed = false
    try {
      for (const j of jobs) {
        const r = await fetch('/api/expenses/set-group', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: j.ids, group: j.group }) })
        const d = await r.json().catch(() => ({}))
        if (!r.ok) { failed = true; setMsg(d.error ?? 'Could not save.'); break }
        done += Number(d.updated ?? 0)
      }
    } catch { failed = true; setMsg('Could not save. Check the connection and try again.') }
    reloadJson('/api/expenses', '/api/properties')
    if (!failed) { setTicked(new Set()); setMsg(`Saved: ${done} expense${done === 1 ? '' : 's'} grouped.`) }
    setBusy(false)
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Set groups" className="mx-auto flex max-h-[88vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="space-y-2 border-b border-gray-200 px-3 py-2">
          <div className="flex items-center justify-between">
            <p className="text-[15px] font-bold">Set groups</p>
            <button type="button" onClick={onClose} className="rounded border border-gray-300 px-2 py-1 text-[12px] font-semibold">Close</button>
          </div>
          <p className="text-[12px] text-gray-600">Tick related expenses, type or choose the group for their property, then Save. Only related expenses change.</p>
          <label className="flex items-center gap-2 text-[12px] font-semibold"><input type="checkbox" checked={onlyMissing} onChange={e => setOnlyMissing(e.target.checked)} />Only the ones with no group yet</label>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2">
          {!sections.length && <p className="py-6 text-center text-[13px] text-gray-500">{onlyMissing ? 'Every related expense has a group.' : 'No related expenses.'}</p>}
          {sections.map(s => {
            const ids = s.items.map(r => r.id)
            const known = Array.from(groupsOf.get(s.propId) ?? [])
            return (
              <div key={s.propId} className="mb-3 rounded-lg border border-gray-200">
                <div className="space-y-1 border-b border-gray-200 bg-gray-50 px-2 py-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="min-w-0 truncate text-[13px] font-bold">{s.prop}</p>
                    <button type="button" onClick={() => toggleAll(ids)} className="shrink-0 text-[11px] font-semibold text-blue-700 underline">{ids.every(id => ticked.has(id)) ? 'Untick all' : 'Tick all'}</button>
                  </div>
                  <input list={`grp-${s.propId}`} value={groupFor[s.propId] ?? ''} onChange={e => setGroupFor(g => ({ ...g, [s.propId]: e.target.value }))} placeholder="Group (for example Dampers)" aria-label={`Group for ${s.prop}`} className="h-8 w-full rounded border border-gray-300 bg-white px-2 text-[13px] text-gray-900" />
                  <datalist id={`grp-${s.propId}`}>{known.map(g => <option key={g} value={g} />)}</datalist>
                </div>
                <ul className="divide-y divide-gray-100">
                  {s.items.map(r => (
                    <li key={r.id}>
                      <label className="flex cursor-pointer items-center gap-2 px-2 py-1.5 text-[12px]">
                        <input type="checkbox" checked={ticked.has(r.id)} onChange={() => toggle(r.id)} />
                        <span className="w-16 shrink-0 text-gray-500">{r.date.slice(0, 10)}</span>
                        <span className="min-w-0 flex-1 truncate">{r.desc}</span>
                        <span className="shrink-0 text-gray-700">{r.amount == null ? '' : c2(r.amount).replace('₵', '')}</span>
                        {r.group && <span className="shrink-0 rounded bg-emerald-100 px-1 text-[10px] font-semibold text-emerald-800">{r.group}</span>}
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </div>
        <div className="space-y-2 border-t border-gray-200 px-3 py-2">
          {msg && <p className="text-[12px] font-semibold text-gray-800">{msg}</p>}
          <button type="button" disabled={busy} onClick={save} className="w-full rounded-lg bg-slate-800 py-2 text-[14px] font-bold text-white disabled:opacity-50">{busy ? 'Saving…' : `Save groups for ${ticked.size} ticked`}</button>
        </div>
      </div>
    </div>
  )
}
