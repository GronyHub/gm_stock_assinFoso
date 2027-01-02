'use client'
import { useEffect, useState } from 'react'

// Your role (278, 2 Jan 2027): what each role owes, and the rules with their dos and don'ts. Read it before the first shift. Built from the live tasks and rules.
type Guide = { roles: { key: string; label: string; tasks: { id: number; label: string; when: string }[] }[]; rules: { id: number; label: string; dos: string[]; donts: string[] }[] }
export default function RoleGuide() {
  const [g, setG] = useState<Guide | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => { fetch('/api/role-guide', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setG(j ?? null)).catch(() => setG(null)) }, [])
  if (!g) return null
  return (
    <section className="mb-3 rounded-xl border border-gray-200 bg-white p-2.5">
      <p className="mb-1 text-[12px] font-extrabold uppercase tracking-wide text-gray-700">📘 Roles and rules</p>
      <ul className="divide-y divide-gray-100">{g.roles.map(r => (
        <li key={r.key} className="py-1">
          <button type="button" onClick={() => setOpen(open === r.key ? null : r.key)} className="flex w-full items-center justify-between text-left text-[13px] font-bold text-gray-900">
            <span>{r.label}</span><span className="text-[12px] font-semibold text-gray-500">{r.tasks.length} task{r.tasks.length === 1 ? '' : 's'}</span>
          </button>
          {open === r.key && (r.tasks.length ? <ul className="mt-1 space-y-0.5 pl-2">{r.tasks.map(t => <li key={t.id} className="text-[12px] text-gray-800">{t.label}{t.when ? <span className="text-gray-500"> · {t.when}</span> : null}</li>)}</ul> : <p className="mt-1 pl-2 text-[12px] text-gray-500">No tasks for this role.</p>)}
        </li>))}</ul>
      <details className="mt-2">
        <summary className="cursor-pointer text-[12px] font-bold text-blue-700">Rules: dos and don&apos;ts ({g.rules.length})</summary>
        <ul className="mt-1 space-y-2">{g.rules.map(r => (
          <li key={r.id}>
            <p className="text-[12px] font-bold text-gray-900">{r.label}</p>
            {r.dos.map((d, i) => <p key={'d' + i} className="pl-2 text-[12px] text-emerald-800">✓ {d}</p>)}
            {r.donts.map((d, i) => <p key={'n' + i} className="pl-2 text-[12px] text-red-700">✗ {d}</p>)}
          </li>))}</ul>
      </details>
    </section>
  )
}
