'use client'
import { cap } from '@/lib/strings'
import { useCallback, useEffect, useState } from 'react'
import { tierLabel } from '@/lib/penaltyRules'

type Person = { staff: string; display_name: string; role: string; points: number; warnings: number; pilot?: number }
type Pending = { id: number; staff: string; points: number; reason: string; day: string; created_by: string; status?: string; dispute_note?: string | null }
type Sanction = { id: number; staff: string; tier: number; points_at: number; status: string; days: number; hours: number; start_date: string | null; end_date: string | null }
type Entry = { id: number; staff: string; points: number; kind: string; reason: string; source: string; day: string; counted: boolean; status: string; created_by: string | null }
type Data = { settings: { launch: string; startCounting: string }; people: Person[]; pending: Pending[]; sanctions: Sanction[]; recent: Entry[]; laws: { id: number; text: string; category: string; points: number }[] }
type Rating = { staff: string; n: number; avg: number; low: number }
type Ratings = { month: Rating[]; week: Rating[]; star: string | null; recent: { staff: string; stars: number; comment: string | null; customer: string | null; rated_at: string }[] }
const json = { 'Content-Type': 'application/json' }
const dlabel = (d: string) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const bandCls = (p: number) => p >= 20 ? 'bg-red-600 text-white' : p >= 10 ? 'bg-amber-400 text-gray-900' : 'bg-green-500 text-white'

// Penalties for the owner and manager: everyone's points, reports to confirm, sanctions to approve, and a form to record a violation.
export default function PenaltiesClient({ isOwner }: { isOwner: boolean }) {
  const [inShop, setInShop] = useState(false)
  useEffect(() => { setInShop(window.parent !== window) }, [])
  const [d, setD] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [form, setForm] = useState({ staff: '', reason: '', law_id: '', points: '1' })
  const [start, setStart] = useState('')
  const [rt, setRt] = useState<Ratings | null>(null)
  useEffect(() => { fetch('/api/ratings').then(r => r.ok ? r.json() : null).then(setRt).catch(() => {}) }, [])
  const load = useCallback(async () => {
    try { const r = await fetch('/api/penalties', { cache: 'no-store' }); const j = await r.json(); if (!r.ok) throw new Error(j.error ?? 'Could not load'); setD(j); setStart(j.settings.startCounting); setErr('') } catch (e) { setErr((e as Error).message) }
  }, [])
  useEffect(() => { void load() }, [load])
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 3000) }
  async function call(url: string, init: RequestInit, ok: string) {
    const r = await fetch(url, init); const j = await r.json().catch(() => ({}))
    if (!r.ok) { flash(j.error ?? 'Failed'); return }
    flash(ok); void load()
  }
  const counting = d ? new Date().toISOString().slice(0, 10) >= d.settings.startCounting : false

  return (
    <div className="mx-auto max-w-3xl px-3 pb-24 pt-3">
      {/* Inside the Shop's Penalty Points tab the tab already names the page, so the header goes. */}
      {!inShop && <div className="mb-2 flex items-center gap-2">
        <a href="/item" className="text-sm text-gray-500">&larr; Back to app</a>
        <h1 className="mr-auto ml-2 text-xl font-bold text-[#14213D]">Penalty points</h1>
              </div>}
      {err && <p className="text-sm text-red-600">{err}</p>}
      {!d && !err && <p className="text-sm text-gray-400">Loading…</p>}
      {d && (<>
        <div className={`mb-3 rounded-xl p-3 text-xs font-semibold ${counting ? 'bg-green-50 text-green-800' : 'bg-blue-50 text-blue-800'}`}>
          {counting ? `Points are counting (since ${dlabel(d.settings.startCounting)}).` : `PILOT until ${dlabel(d.settings.startCounting)}: the points below are practice. They show here so everyone can see how it will work, and they are reset when counting starts.`}
          {isOwner && <span className="mt-2 flex w-full flex-wrap items-center gap-2">Counting starts <input type="date" value={start} onChange={e => setStart(e.target.value)} className="rounded border border-gray-300 p-0.5 text-[12px]" />
            <button type="button" onClick={() => void call('/api/penalties/settings', { method: 'PATCH', headers: json, body: JSON.stringify({ start_counting: start }) }, 'Date saved')} className="rounded bg-[#14213D] px-2 py-0.5 text-[12px] font-bold text-white">Save</button></span>}
        </div>

        {(d.sanctions.some(s => s.status === 'proposed') || d.pending.length > 0) && (
          <p className="mb-3 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-900">⚖ {d.sanctions.filter(s => s.status === 'proposed').length} sanction(s) and {d.pending.length} violation(s) are waiting for a decision. They are decided on <b>Waiting for team</b> (with your own name or Everyone chosen). <a href="/todo" className="ml-1 underline">Open Waiting for team</a></p>
        )}

        <p className="mb-1 text-xs font-extrabold uppercase text-[#14213D]">Staff</p>
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {d.people.map(p => (
            <div key={p.staff} className="rounded-xl border border-gray-200 bg-white p-2 text-center">
              <div className={`mx-auto flex h-10 w-10 items-center justify-center rounded-xl text-lg font-extrabold ${counting ? bandCls(p.points) : 'bg-blue-100 text-blue-900'}`}>{counting ? p.points : (p.pilot ?? 0)}</div>
              <p className="mt-1 text-sm font-bold text-gray-900">{p.display_name || cap(p.staff)}</p>
              <p className="text-[12px] text-gray-500">{counting ? `${p.warnings} warning${p.warnings === 1 ? '' : 's'}` : `pilot · ${p.warnings} entr${p.warnings === 1 ? 'y' : 'ies'}`}</p>
            </div>
          ))}
        </div>

        <div className="mb-3 space-y-2 rounded-xl border border-gray-200 bg-white p-3">
          <p className="text-sm font-bold">Record a violation</p>
          <select value={form.staff} onChange={e => setForm(f => ({ ...f, staff: e.target.value }))} className="w-full rounded-xl border border-gray-300 p-2.5 text-sm"><option value="">Which staff member?</option>{d.people.map(p => <option key={p.staff} value={p.staff}>{p.display_name || cap(p.staff)}</option>)}</select>
          <select value={form.law_id} onChange={e => { const l = d.laws.find(x => x.id === Number(e.target.value)); setForm(f => ({ ...f, law_id: e.target.value, points: l ? String(l.points) : f.points, reason: l && !f.reason ? l.text.slice(0, 120) : f.reason })) }} className="w-full rounded-xl border border-gray-300 p-2.5 text-sm"><option value="">Law broken (optional)</option>{d.laws.map(l => <option key={l.id} value={l.id}>{l.category}: {l.text.slice(0, 70)}</option>)}</select>
          <textarea value={form.reason} onChange={e => setForm(f => ({ ...f, reason: e.target.value }))} rows={2} placeholder="What happened?" className="w-full rounded-xl border border-gray-300 p-2.5 text-sm" />
          <label className="flex items-center gap-2 text-sm font-semibold">Points <input type="number" min={1} max={20} value={form.points} onChange={e => setForm(f => ({ ...f, points: e.target.value }))} className="w-20 rounded-xl border border-gray-300 p-2 text-sm" /></label>
          <button type="button" disabled={!form.staff || form.reason.trim().length < 4} onClick={() => void call('/api/penalties', { method: 'POST', headers: json, body: JSON.stringify({ staff: form.staff, reason: form.reason, law_id: form.law_id || null, points: Number(form.points) }) }, 'Recorded').then(() => setForm({ staff: '', reason: '', law_id: '', points: '1' }))} className="w-full rounded-xl bg-red-600 py-2.5 text-sm font-bold text-white disabled:opacity-40">Record violation</button>
        </div>

        {d.sanctions.filter(s => s.status === 'approved').length > 0 && (
          <div className="mb-3"><p className="mb-1 text-xs font-extrabold uppercase text-[#14213D]">Approved sanctions</p>
            {d.sanctions.filter(s => s.status === 'approved').map(s => <p key={s.id} className="rounded-lg bg-gray-50 px-2 py-1 text-xs text-gray-800"><b>{cap(s.staff)}</b> · {tierLabel(s.tier)}{s.start_date ? ` · ${s.start_date} to ${s.end_date}` : ''}{s.hours ? ` · deduct ${s.hours} hours on the payslip` : ''}</p>)}
          </div>
        )}

        {/* Two lists: violations that add to a person's penalty points, and violations that are recorded without adding any (a 0-point one that counts towards
            a later point, a pilot or warning one from before points started counting). Both are on record. */}
        {(() => {
          const live = (e: Entry) => e.status === 'active' || e.status === 'pending'
          const costs = (e: Entry) => e.points !== 0 && e.counted
          const why = (e: Entry) => e.points === 0 ? (e.source === 'backdate' ? 'counts towards a point (every 5th costs 1)' : 'recorded, no point') : !e.counted ? (counting ? 'warning, no point' : 'pilot, before points started counting') : ''
          const row = (e: Entry) => (
            <tr key={e.id} className={`text-xs align-top ${!live(e) ? 'bg-gray-100 text-gray-400 line-through' : e.points < 0 ? 'bg-green-50' : costs(e) ? 'bg-red-50' : 'bg-gray-50'}`}>
              <td className="px-2 py-1.5 font-bold text-gray-900 whitespace-nowrap">{cap(e.staff)}</td>
              <td className="px-1 py-1.5 text-right font-semibold tabular-nums whitespace-nowrap">{e.points > 0 ? `+${e.points}` : e.points}</td>
              <td className="px-1 py-1.5 whitespace-nowrap">{dlabel(e.day)}</td>
              <td className="px-1 py-1.5">{e.reason}{!costs(e) && why(e) ? <i className="text-gray-500"> ({why(e)})</i> : null}{e.status === 'pending' ? ' (pending)' : ''}</td>
              <td className="px-1 py-1.5 text-right whitespace-nowrap">{(e.status === 'active') && e.kind === 'violation' && e.points !== 0 && <button type="button" onClick={() => { if (confirm('Take this point back?')) void call(`/api/penalties/${e.id}`, { method: 'PATCH', headers: json, body: JSON.stringify({ action: 'reverse' }) }, 'Point reversed') }} className="shrink-0 font-bold text-red-700 underline">Reverse</button>}</td>
            </tr>)
          const a = d.recent.filter(costs), b = d.recent.filter(e => !costs(e))
          return (<>
            <p className="mb-1 text-xs font-extrabold uppercase text-[#14213D]">Penalty points that count ({a.length})</p>
            <div className="mb-4"><table className="w-full table-fixed border-collapse text-xs"><colgroup><col className="w-[4.5rem]" /><col className="w-[2.8rem]" /><col className="w-[3.4rem]" /><col /><col className="w-[3.8rem]" /></colgroup><thead><tr className="bg-gray-100 text-[9px] font-extrabold uppercase tracking-wide text-gray-500"><th className="text-left px-2 py-1">Who</th><th className="text-right px-1 py-1">Pts</th><th className="text-left px-1 py-1">Day</th><th className="text-left px-1 py-1">What</th><th className="px-1 py-1" /></tr></thead><tbody>{a.map(row)}</tbody></table>{a.length === 0 && <p className="text-sm text-gray-400">None yet.</p>}</div>
            <p className="mb-1 text-xs font-extrabold uppercase text-[#14213D]">Recorded without points ({b.length})</p>
            <p className="mb-1 text-[12px] text-gray-500">On record, but they add nothing to the total: ones that count towards a later point, and pilot or warning ones from before points started counting.</p>
            <div><table className="w-full table-fixed border-collapse text-xs"><colgroup><col className="w-[4.5rem]" /><col className="w-[2.8rem]" /><col className="w-[3.4rem]" /><col /><col className="w-[3.8rem]" /></colgroup><thead><tr className="bg-gray-100 text-[9px] font-extrabold uppercase tracking-wide text-gray-500"><th className="text-left px-2 py-1">Who</th><th className="text-right px-1 py-1">Pts</th><th className="text-left px-1 py-1">Day</th><th className="text-left px-1 py-1">What</th><th className="px-1 py-1" /></tr></thead><tbody>{b.map(row)}</tbody></table>{b.length === 0 && <p className="text-sm text-gray-400">None yet.</p>}</div>
          </>)
        })()}
      </>)}
      {rt && (
        <div className="mt-6">
          <p className="mb-1 text-xs font-extrabold uppercase text-[#14213D]">Customer ratings {rt.star && <span className="ml-1 rounded-full bg-yellow-300 px-2 py-0.5 text-[12px] text-[#14213D]">⭐ Service Star this week: {cap(rt.star)}</span>}</p>
          {rt.month.length === 0 && <p className="text-sm text-gray-400">No ratings yet. They arrive when customers tap the link in a receipt message.</p>}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {rt.month.map(r => { const w = rt.week.find(x => x.staff === r.staff); return (
              <div key={r.staff} className="rounded-xl border border-gray-200 bg-white p-2 text-center">
                <p className="text-lg font-extrabold text-amber-600">{r.avg.toFixed(1)} <span className="text-xs">★</span></p>
                <p className="text-sm font-bold text-gray-900">{cap(r.staff)}</p>
                <p className="text-[12px] text-gray-500">{r.n} in 30 days{r.low ? ` · ${r.low} low` : ''}{w ? ` · ${w.avg.toFixed(1)} this week` : ''}</p>
              </div>) })}
          </div>
          {rt.recent.length > 0 && (<div className="mt-2 space-y-1">{rt.recent.map((r, i) => (
            <div key={i} className={`rounded-lg px-2 py-1 text-xs ${r.stars <= 2 ? 'bg-red-50' : 'bg-gray-50'}`}><b>{cap(r.staff)}</b> · <span className="text-amber-500">{'★'.repeat(r.stars)}{'☆'.repeat(5 - r.stars)}</span>{r.customer ? ` · ${r.customer}` : ''}{r.comment ? ` · "${r.comment}"` : ''}</div>))}</div>)}
        </div>
      )}
      {msg && <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-gray-900 px-4 py-2 text-sm text-white">{msg}</div>}
    </div>
  )
}
