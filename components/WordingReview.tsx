'use client'
import { useEffect, useMemo, useState } from 'react'

// Guide > Wording review (15 Dec 2026). Each rule or task: the old wording, the proposed command wording and its kind, and three marks:
// Yes (use the new wording), Change (write your own) or Leave (keep it as it is). Marks save at once. Nothing in the rulebook changes until they are applied.
type R = { id: number; kind: string; new_text: string; note: string | null; decision: string | null; edited_text: string | null; law_type: string; category: string | null; sub: string; old_text: string; full_text: string; dos: string | null; donts: string | null; points: number | null; law_time: string | null; frequency: string | null }
const KINDS = ['Always', 'Never', 'When', 'At a time', 'Fix']
const WAS: Record<string, string> = { standing: 'Rule', app: 'App rule', recurring: 'Task', flag: 'Fix task', target: 'Weekly task' }
const TONE: Record<string, string> = { Always: 'bg-blue-100 text-blue-800', Never: 'bg-red-100 text-red-800', When: 'bg-amber-100 text-amber-800', 'At a time': 'bg-green-100 text-green-800', Fix: 'bg-purple-100 text-purple-800' }
const btn = 'rounded px-2 py-0.5 text-[11px] font-bold'

export default function WordingReview() {
  const [rows, setRows] = useState<R[] | null>(null)
  const [kind, setKind] = useState('all')
  const [show, setShow] = useState<'todo' | 'all' | 'merge'>('todo')
  const [open, setOpen] = useState<number | null>(null)
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null)
  const [msg, setMsg] = useState('')
  useEffect(() => { fetch('/api/law-reword', { cache: 'no-store' }).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error ?? 'Could not load'); setRows((j.data ?? j).rows) }).catch(e => { setMsg((e as Error).message); setRows([]) }) }, [])
  async function mark(r: R, decision: 'yes' | 'change' | 'leave' | null, edited?: string) {
    const res = await fetch('/api/law-reword', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id, decision, edited_text: edited }) })
    const j = await res.json().catch(() => ({}))
    if (!res.ok) { setMsg(j.error ?? 'Could not save.'); return }
    setRows(all => (all ?? []).map(x => (x.id === r.id ? { ...x, decision, edited_text: decision === 'change' ? edited ?? null : null } : x))); setEditing(null); setMsg('')
  }
  const list = useMemo(() => (rows ?? []).filter(r => (kind === 'all' || r.kind === kind) && (show === 'all' || (show === 'todo' ? !r.decision : /merge|pairs|overlap|could/i.test(r.note ?? '')))), [rows, kind, show])
  const done = (rows ?? []).filter(r => r.decision).length
  let last = ''
  return (
    <div>
      <div className="sticky top-0 z-10 border-b border-gray-200 bg-white">
        <p className="px-2 py-0.5 text-[11px] text-gray-600"><b>{done}</b> of {(rows ?? []).length} marked · Yes uses the new wording · Change lets you write your own · Leave keeps it as it is</p>
        <div className="flex flex-nowrap gap-0.5 overflow-x-auto px-1.5 pb-0.5 [scrollbar-width:none]">
          {([['todo', 'Not marked'], ['merge', 'Merge or overlap'], ['all', 'All']] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setShow(k)} className={`shrink-0 rounded-full px-2 text-[11px] font-bold leading-5 ${show === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{l}</button>)}
          <span className="mx-1 w-px shrink-0 bg-gray-300" />
          {['all', ...KINDS].map(k => <button key={k} type="button" onClick={() => setKind(k)} className={`shrink-0 rounded-full px-2 text-[11px] font-bold leading-5 ${kind === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{k === 'all' ? 'Every kind' : k} {k === 'all' ? '' : (rows ?? []).filter(r => r.kind === k && (show !== 'todo' || !r.decision)).length}</button>)}
        </div>
      </div>
      {msg && <p className="m-1.5 rounded bg-gray-900 px-2 py-1 text-[12px] text-white">{msg}</p>}
      {rows === null && <p className="px-2 py-3 text-[13px] text-gray-400">Loading…</p>}
      {rows && list.length === 0 && <p className="px-2 py-4 text-[13px] text-gray-500">{show === 'todo' ? 'Everything here is marked.' : 'Nothing here.'}</p>}
      {list.map(r => {
        const head = `${r.category ?? ''}${r.sub ? ' › ' + r.sub : ''}`, showHead = head !== last; last = head
        const mine = r.decision === 'change' ? r.edited_text : r.new_text
        return (
          <div key={r.id}>
            {showHead && <p className="bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#14213D]">{head}</p>}
            <div className={`border-b border-gray-100 px-2 py-1 ${r.decision === 'leave' ? 'bg-gray-50' : r.decision ? 'bg-green-50/50' : ''}`}>
              <p className="flex items-center gap-1 text-[10px] text-gray-500"><span className={`rounded px-1 font-bold ${TONE[r.kind]}`}>{r.kind}</span><span>was: {WAS[r.law_type] ?? r.law_type}</span>{r.note && <span className="truncate font-semibold text-amber-700">· {r.note}</span>}<span className="ml-auto tabular-nums">#{r.id}</span></p>
              <p className="text-[12px] leading-snug text-gray-500 line-through decoration-gray-300">{r.old_text}</p>
              <p className={`text-[13px] font-semibold leading-snug ${r.decision === 'leave' ? 'text-gray-400' : 'text-gray-900'}`}>{r.decision === 'leave' ? '(left as it is)' : mine}</p>
              {editing?.id === r.id ? (
                <div className="mt-0.5 space-y-0.5">
                  <textarea value={editing.text} onChange={e => setEditing({ id: r.id, text: e.target.value })} rows={3} className="w-full rounded border border-gray-300 px-1 py-0.5 text-[12px]" />
                  <div className="flex gap-1"><button type="button" onClick={() => void mark(r, 'change', editing.text)} className={`${btn} bg-green-600 text-white`}>Save my wording</button><button type="button" onClick={() => setEditing(null)} className={`${btn} bg-gray-200 text-gray-800`}>Cancel</button></div>
                </div>
              ) : (
                <div className="mt-0.5 flex flex-wrap items-center gap-1">
                  <button type="button" onClick={() => void mark(r, r.decision === 'yes' ? null : 'yes')} className={`${btn} ${r.decision === 'yes' ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-800'}`}>✓ Yes</button>
                  <button type="button" onClick={() => setEditing({ id: r.id, text: r.edited_text ?? r.new_text })} className={`${btn} ${r.decision === 'change' ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-800'}`}>✎ Change</button>
                  <button type="button" onClick={() => void mark(r, r.decision === 'leave' ? null : 'leave')} className={`${btn} ${r.decision === 'leave' ? 'bg-gray-600 text-white' : 'bg-gray-100 text-gray-800'}`}>Leave</button>
                  <button type="button" onClick={() => setOpen(o => (o === r.id ? null : r.id))} className="ml-auto text-[11px] font-bold text-blue-700">{open === r.id ? 'Hide' : 'Full old text'}</button>
                </div>
              )}
              {open === r.id && <div className="mt-0.5 rounded bg-gray-50 p-1 text-[11px] leading-snug text-gray-700"><p>{r.full_text}</p>{r.dos && <p className="text-green-800"><b>Do:</b> {r.dos}</p>}{r.donts && <p className="text-red-700"><b>Don't:</b> {r.donts}</p>}<p className="text-gray-500">Points {r.points ?? 0}{r.law_time ? ` · ${r.law_time}` : ''}{r.frequency ? ` · ${r.frequency}` : ''}</p></div>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
