'use client'
import { useEffect, useState } from 'react'
import { openTaskCard } from '@/components/TaskTile'

// Guide > App tasks (15 Dec 2026): the app's own build list for the owner (parts unfinished, untested on a phone, or with a known limit).
// These are not shop work, so they are kept off the Tasks page. Tick one when it is dealt with.
type T = { id: number; title: string; notes: string | null; done: boolean; created_at: string; task_type: string | null; completed_at: string | null }

// System checks (16 Dec 2026): what is unfinished in the task and rule book itself, worked out fresh by /api/app-audit. Each check can be switched off or given its days (the
// gear), and a finding can be snoozed. Owner only: the route refuses anyone else, and then nothing is drawn.
type Check = { key: string; label: string; what: string; daysLabel?: string; days?: number }
type Finding = { key: string; check: string; lawId: number; title: string; detail: string }
type AuditData = { cfg: Record<string, { on: boolean; days: number }>; checks: Check[]; findings: Finding[]; snoozed: number }
function SystemChecks() {
  const [d, setD] = useState<AuditData | null>(null), [gear, setGear] = useState(false), [open, setOpen] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const load = () => fetch('/api/app-audit', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const v = (j?.data ?? j) as AuditData | null; setD(v?.findings ? v : null) }).catch(() => setD(null))
  useEffect(() => { void load() }, [])
  if (!d) return null
  const save = async (cfg: AuditData['cfg']) => { setBusy(true); await fetch('/api/app-audit', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cfg }) }).catch(() => null); setBusy(false); void load() }
  const snooze = async (key: string, days: number) => { await fetch('/api/app-audit', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ snooze: { key, days } }) }).catch(() => null); void load() }
  const by = (c: string) => d.findings.filter(f => f.check === c)
  return (
    <div className="border-b-2 border-red-500">
      <div className="flex items-center gap-1 bg-slate-100 px-1.5 py-0.5">
        <span className="min-w-0 flex-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-700">System checks · {d.findings.length}{d.snoozed ? ` (${d.snoozed} snoozed)` : ''}</span>
        <button type="button" onClick={() => setGear(g => !g)} aria-label="System check settings" className="chip-xs !min-h-0 rounded-full border border-slate-300 bg-white px-2 text-[11px] font-bold leading-5 text-slate-700">⚙</button>
      </div>
      {gear && <div className="space-y-1 border-b border-gray-200 bg-white px-2 py-1.5">
        {d.checks.map(c => <div key={c.key} className="flex flex-wrap items-center gap-1.5 text-[12px] text-gray-800">
          <label className="flex min-w-0 items-center gap-1.5 font-bold"><input type="checkbox" disabled={busy} checked={d.cfg[c.key]?.on !== false} onChange={e => void save({ ...d.cfg, [c.key]: { ...d.cfg[c.key], on: e.target.checked } })} />{c.label}</label>
          {c.daysLabel && <label className="flex items-center gap-1 text-[11px] text-gray-600">{c.daysLabel}<input type="number" min={0} max={3650} defaultValue={d.cfg[c.key]?.days ?? c.days} onBlur={e => void save({ ...d.cfg, [c.key]: { ...d.cfg[c.key], days: Number(e.target.value) } })} className="w-14 rounded border border-gray-300 px-1 text-center" /></label>}
          <span className="basis-full text-[10px] text-gray-500">{c.what}</span>
        </div>)}
      </div>}
      {d.checks.filter(c => d.cfg[c.key]?.on !== false).map(c => { const list = by(c.key); return (
        <div key={c.key}>
          <button type="button" onClick={() => setOpen(open === c.key ? null : c.key)} aria-expanded={open === c.key} className="flex w-full items-center gap-1 border-t border-gray-100 px-1.5 py-0.5 text-left">
            <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-gray-900">{c.label}</span>
            <span className={`shrink-0 rounded-full px-2 text-[11px] font-bold leading-4 ${list.length ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>{list.length}</span>
            <span aria-hidden="true" className="w-3 shrink-0 text-gray-400">{open === c.key ? '▾' : '▸'}</span>
          </button>
          {open === c.key && list.map(f => (
            <div key={f.key} className="flex items-center gap-1 border-t border-gray-50 bg-gray-50 px-2 py-0.5">
              <span className="min-w-0 flex-1"><a href={`/laws?law=${f.lawId}&embed=1`} onClick={e => { if (openTaskCard(`/laws?law=${f.lawId}&embed=1`)) e.preventDefault() }} className="block truncate text-[11px] font-semibold text-blue-700 underline">{f.title}</a><span className="block truncate text-[10px] text-gray-500">{f.detail}</span></span>
              <button type="button" onClick={() => void snooze(f.key, 7)} className="chip-xs !min-h-0 shrink-0 rounded-full border border-gray-300 bg-white px-1.5 text-[10px] font-bold leading-4 text-gray-600">Snooze 7d</button>
            </div>
          ))}
          {open === c.key && list.length === 0 && <p className="bg-gray-50 px-2 py-1 text-[11px] text-gray-500">Nothing to do here.</p>}
        </div>) })}
    </div>
  )
}
export default function AppTasksList() {
  const [rows, setRows] = useState<T[] | null>(null)
  const [show, setShow] = useState<'open' | 'done'>('open')
  const [openId, setOpenId] = useState<number | null>(null)
  const load = () => fetch('/api/tasks', { cache: 'no-store' }).then(r => (r.ok ? r.json() : [])).then(d => setRows((Array.isArray(d) ? d : d?.data ?? []).filter((t: T) => t.task_type === 'App task'))).catch(() => setRows([]))
  useEffect(() => { void load() }, [])
  async function tick(t: T) {
    await fetch(`/api/tasks/${t.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ done: !t.done }) }).catch(() => null)
    void load()
  }
  const list = (rows ?? []).filter(t => (show === 'done') === !!t.done).sort((a, b) => b.id - a.id)
  return (
    <div>
      <SystemChecks />
      <div className="flex items-center gap-1 border-b border-gray-200 bg-gray-50 px-1.5 py-0.5">
        {(['open', 'done'] as const).map(k => <button key={k} type="button" onClick={() => setShow(k)} className={`rounded-full px-2 text-[11px] font-bold leading-5 ${show === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{k === 'open' ? 'Open' : 'Dealt with'} {(rows ?? []).filter(t => (k === 'done') === !!t.done).length}</button>)}
      </div>
      {rows === null && <p className="px-2 py-3 text-[13px] text-gray-400">Loading…</p>}
      {rows && list.length === 0 && <p className="px-2 py-3 text-[13px] text-gray-500">Nothing here.</p>}
      {list.map(t => (
        <div key={t.id} className="border-b border-gray-100 px-1.5 py-0.5">
          <div className="flex items-center gap-1">
            <input type="checkbox" checked={!!t.done} onChange={() => void tick(t)} title="Dealt with" className="h-3.5 w-3.5 shrink-0" />
            <button type="button" onClick={() => setOpenId(o => (o === t.id ? null : t.id))} className="min-w-0 flex-1 truncate text-left text-[12px] text-gray-900">{t.title}</button>
            <span className="shrink-0 text-[10px] tabular-nums text-gray-400">#{t.id} · {new Date(t.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
          </div>
          {openId === t.id && t.notes && <p className="pb-1 pl-5 text-[11px] leading-snug text-gray-600">{t.notes}</p>}
        </div>
      ))}
    </div>
  )
}
