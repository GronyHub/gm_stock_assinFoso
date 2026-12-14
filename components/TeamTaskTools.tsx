'use client'
import { useEffect, useState } from 'react'

// The small buttons on the Team Tasks table's button row (14 Dec 2026): report late or absent, add a to-do for a date, and (owner) prompt Joe.
// They used to be big buttons above the old Waiting-for-team page.
const chip = 'chip-xs flex h-5 shrink-0 items-center rounded-full border border-white/50 px-1 text-[10px]'
const nm = (n: string) => n.charAt(0).toUpperCase() + n.slice(1)

export default function TeamTaskTools({ owner }: { owner: boolean }) {
  const [adding, setAdding] = useState(false)
  const [canAdd, setCanAdd] = useState(false)
  const [people, setPeople] = useState<string[]>([])
  const [form, setForm] = useState({ title: '', date: '', who: '', notes: '' })
  const [msg, setMsg] = useState('')
  const today = new Date().toISOString().slice(0, 10)
  useEffect(() => {
    fetch('/api/todo?days=1', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { setCanAdd(!!j?.canAdd); setPeople(j?.people ?? []) }).catch(() => {})
  }, [])
  const say = (t: string) => { setMsg(t); setTimeout(() => setMsg(''), 3500) }
  async function add() {
    const r = await fetch('/api/todo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) }); const j = await r.json().catch(() => ({}))
    say(r.ok ? 'Added.' : (j.error ?? 'Could not add.'))
    if (r.ok) { setForm({ title: '', date: '', who: '', notes: '' }); setAdding(false) }
  }
  async function prompt() {
    const r = await fetch('/api/clock/nudge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    const d = await r.json().catch(() => ({}))
    say(r.ok ? (d?.sent ? 'Joe has been prompted.' : 'Nothing is waiting for Joe.') : (d?.error ?? 'Only the owner can prompt Joe.'))
  }
  return (
    <>
      <button type="button" title="Report late or absent" aria-label="Report late or absent" className={chip}
        onClick={() => { const d = { handled: false }; window.dispatchEvent(new CustomEvent('open-absence-report', { detail: d })); if (!d.handled) window.location.href = '/item?me=times' }}>🙋</button>
      {canAdd && <button type="button" title="Add a to-do for a date" aria-label="Add a to-do" className={chip} onClick={() => setAdding(true)}>＋<span className="hidden sm:inline"> To do</span></button>}
      {owner && <button type="button" title="Prompt Joe to check clock times to approve and CCTV reviews (nothing is sent when nothing is waiting)" aria-label="Prompt Joe" className={chip} onClick={() => void prompt()}>📣</button>}
      {msg && <span className="fixed inset-x-2 bottom-[calc(var(--tabs-h,56px)+8px)] z-[90] rounded-lg bg-gray-900 px-3 py-1.5 text-xs text-white">{msg}</span>}
      {adding && (
        <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={() => setAdding(false)}>
          <div role="dialog" aria-label="Add a to-do" className="mx-auto w-full max-w-md space-y-2 rounded-t-2xl bg-white p-3 pb-6 text-gray-900" onClick={e => e.stopPropagation()}>
            <p className="text-sm font-bold">Add a to-do</p>
            <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="What has to be done?" className="w-full rounded-lg border border-gray-300 p-2 text-sm" />
            <div className="grid grid-cols-2 gap-2">
              <input type="date" min={today} value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} className="rounded-lg border border-gray-300 p-2 text-sm" />
              <select value={form.who} onChange={e => setForm(f => ({ ...f, who: e.target.value }))} className="rounded-lg border border-gray-300 p-2 text-sm"><option value="">The manager (Joe)</option>{people.map(p => <option key={p} value={p}>{nm(p)}</option>)}</select>
            </div>
            <textarea value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} rows={2} placeholder="Notes, so they can prepare (optional)" className="w-full rounded-lg border border-gray-300 p-2 text-sm" />
            <button type="button" disabled={!form.title.trim() || !form.date} onClick={() => void add()} className="w-full rounded-xl bg-green-600 py-2 text-sm font-bold text-white disabled:opacity-40">Add to the list</button>
          </div>
        </div>
      )}
    </>
  )
}
