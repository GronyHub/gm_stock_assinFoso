'use client'
import { useCallback, useEffect, useState } from 'react'

// Changes in availability that staff reported (21 Dec 2026): the owner and Joe see everyone's, a staff member their own. Shown on the Rota page.
type Row = { id: number; staff_name: string; kind: string; start_date: string; end_date: string | null; days: string | null; from_time: string | null; to_time: string | null; note: string | null }
const KIND: Record<string, string> = { more: 'can work more', less: 'can work less', change: 'availability changed' }
export default function AvailabilityList({ boss }: { boss: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null)
  const load = useCallback(() => { fetch('/api/rota/availability', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setRows(((j?.data ?? j) as Row[] | null) ?? [])).catch(() => setRows([])) }, [])
  useEffect(() => { load(); window.addEventListener('availability-changed', load); return () => window.removeEventListener('availability-changed', load) }, [load])
  if (!rows || rows.length === 0) return null
  return (
    <div className="mx-2 my-1 rounded-xl border border-indigo-200 bg-indigo-50 p-2">
      <p className="text-[10px] font-extrabold uppercase tracking-wide text-indigo-800">Availability changes · {rows.length}{boss ? '' : ' (yours)'}</p>
      <ul className="mt-1 space-y-0.5">{rows.map(r => (
        <li key={r.id} className="flex items-start gap-1.5 text-[12px] text-gray-900">
          <span className="min-w-0 flex-1"><b>{boss ? r.staff_name + ' ' : ''}{KIND[r.kind] ?? r.kind}</b>: {r.start_date}{r.end_date ? ` to ${r.end_date}` : ' onwards'}{r.days ? `, ${r.days}` : ''}{r.from_time ? `, ${r.from_time}${r.to_time ? '-' + r.to_time : ''}` : ''}{r.note ? ` (${r.note})` : ''}</span>
          <button type="button" onClick={async () => { if (!window.confirm('Remove this change?')) return; await fetch(`/api/rota/availability?id=${r.id}`, { method: 'DELETE' }).catch(() => null); load() }} aria-label="Remove" className="chip-xs !min-h-0 !min-w-0 rounded-full bg-white px-1.5 text-[10px] font-bold text-red-700">✕</button>
        </li>))}</ul>
    </div>
  )
}
