'use client'
import { useMemo, useState } from 'react'
import { useJson, dropJson } from './HubListKit'
import { savePropertyLeaveOut } from '@/lib/usePropertyTypes'
import { nameKey, propLabel, type PropertyLeaveOut } from '@/lib/propertyLeaveOut'

// "What is not a property?" (30 Dec 2026): tick the item groups and the names that stay out of the Properties list. Nothing is deleted.
type P = { id: number; name: string; expense_description?: string | null; item_group?: string | null }
export default function PropertyLeaveOutSheet({ all, value, onClose, onMoved, movedCount }: { all: P[]; value: PropertyLeaveOut; onClose: () => void; onMoved?: () => void; movedCount?: number }) {
  const { data: raw } = useJson<(string | null)[]>('/api/items/groups', [])
  const [groups, setGroups] = useState(value.groups), [names, setNames] = useState(value.names), [tab, setTab] = useState<'groups' | 'names'>('groups'), [q, setQ] = useState(''), [busy, setBusy] = useState(false)
  const groupRows = useMemo(() => {
    const n = new Map<string, number>(); for (const p of all) if (p.item_group) n.set(p.item_group, (n.get(p.item_group) ?? 0) + 1)
    return Array.from(new Set([...(Array.isArray(raw) ? raw : []).filter((g): g is string => !!g), ...n.keys(), ...value.groups])).map(g => ({ key: g, label: g, n: n.get(g) ?? 0 })).sort((a, b) => a.label.localeCompare(b.label))
  }, [all, raw, value.groups])
  const nameRows = useMemo(() => {
    const m = new Map<string, { key: string; label: string; n: number }>()
    for (const p of all) { const l = propLabel(p), k = nameKey(l), c = m.get(k); if (c) c.n++; else m.set(k, { key: k, label: l, n: 1 }) }
    for (const k of value.names) if (!m.has(k)) m.set(k, { key: k, label: k, n: 0 })
    return [...m.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label))
  }, [all, value.names])
  const on = tab === 'groups' ? groups : names, set = tab === 'groups' ? setGroups : setNames
  const shown = (tab === 'groups' ? groupRows : nameRows).filter(r => r.label.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="What is not a property" className="mx-auto flex max-h-[88vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="space-y-2 border-b border-gray-200 px-3 py-2">
          <p className="text-[15px] font-bold">What is not a property?</p>
          {onMoved && <button type="button" onClick={onMoved} className="mt-1 block text-[12px] font-semibold text-blue-700 underline">See the {movedCount ?? 0} moved to Non Prop. Exp. (their history)</button>}
          <p className="text-[12px] text-gray-600">Tick what must stay out of the Properties list. Nothing is deleted, and you can untick it any time.</p>
          <div className="grid grid-cols-2 gap-1.5">{([['groups', `Item groups · ${groups.length}`], ['names', `Names · ${names.length}`]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => { setTab(k); setQ('') }} className={`rounded-lg py-1.5 text-[13px] font-bold ${tab === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{l}</button>)}</div>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={tab === 'groups' ? 'Find a group' : 'Find a name'} className="w-full rounded-lg border border-gray-300 px-2 py-1.5 text-[14px]" />
          {tab === 'names' && <p className="text-[11px] text-gray-500">For things with no item group, bought through Expenses. The most repeated are first.</p>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {shown.map(r => <label key={r.key} className="flex items-center gap-2 border-b border-gray-100 px-3 py-2 text-[14px]"><input type="checkbox" checked={on.includes(r.key)} onChange={() => set(on.includes(r.key) ? on.filter(x => x !== r.key) : [...on, r.key])} className="h-5 w-5" /><span className={`min-w-0 flex-1 truncate ${on.includes(r.key) ? 'text-gray-400 line-through' : ''}`}>{r.label}</span><span className="shrink-0 text-[12px] text-gray-500">{r.n || ''}</span></label>)}
          {shown.length === 0 && <p className="p-4 text-center text-[13px] text-gray-500">Nothing matches.</p>}
        </div>
        <div className="flex gap-2 border-t border-gray-200 p-3">
          <button type="button" disabled={busy} onClick={async () => { setBusy(true); const ok = await savePropertyLeaveOut({ ...value, groups, names }); if (ok) await fetch('/api/property-leave-out/apply', { method: 'POST' }).catch(() => null); setBusy(false); if (ok) { dropJson('/api/expenses'); dropJson('/api/properties'); onClose() } }} className="flex-1 rounded-xl bg-[#14213D] py-2.5 text-sm font-bold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" onClick={onClose} className="rounded-xl bg-gray-100 px-4 py-2.5 text-sm font-bold text-gray-700">Cancel</button>
        </div>
      </div>
    </div>
  )
}
