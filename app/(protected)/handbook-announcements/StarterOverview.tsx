'use client'
import { useEffect, useState } from 'react'

// Starter checklist, all people (279, 2 Jan 2027): for the owner and Joe only. Everyone enrolled, with the first-shift items still to tick before they can clock in.
type Row = { staff: string; enrolled_at: string; missing: string[]; done: number; of: number }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export default function StarterOverview() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [mgr, setMgr] = useState(false)
  useEffect(() => {
    fetch('/api/starter?all=1', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { setRows(j?.rows ?? []); setMgr(!!j?.mgr) }).catch(() => setRows([]))
  }, [])
  if (!rows || !mgr || rows.length === 0) return null
  return (
    <section className="mb-3 rounded-xl border border-blue-200 bg-blue-50 p-2.5">
      <p className="mb-1 text-[12px] font-extrabold uppercase tracking-wide text-blue-900">🧭 Starter checklist</p>
      <ul className="space-y-1.5">{rows.map(r => (
        <li key={r.staff} className="rounded-lg bg-white px-2.5 py-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[13px] font-bold text-gray-900">{cap(r.staff)}</p>
            <p className={`text-[12px] font-semibold ${r.missing.length ? 'text-orange-700' : 'text-emerald-700'}`}>{r.missing.length ? `${r.done} of ${r.of} first-shift items` : 'Ready to clock in'}</p>
          </div>
          {r.missing.length > 0 && <p className="text-[12px] text-gray-700">To tick: {r.missing.join(', ')}.</p>}
        </li>))}</ul>
    </section>
  )
}
