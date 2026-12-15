'use client'
import { useCallback, useEffect, useState } from 'react'
import { contractClauses, EMPTY_TERMS, TERM_FIELDS, type ContractVersion, type Terms } from '@/lib/contract'

// Team > Contract (15 Dec 2026). One person: their current contract (numbered clauses), who has signed it, and for the owner and Joe the
// Terms form, countersign and print. Everyone (owner and Joe): each person's latest version and signatures, and the shared Conditions of service.
const cap = (n: string) => n.charAt(0).toUpperCase() + n.slice(1)
const when = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const btn = 'rounded px-2 py-0.5 text-[11px] font-bold'

function Clauses({ c, fullName }: { c: ContractVersion; fullName: string | null }) {
  let n = 0
  return (
    <div className="px-2 py-1 text-[12px] leading-snug text-gray-900">
      <p className="text-center text-[13px] font-extrabold uppercase tracking-wide">Contract of employment</p>
      <p className="mb-1 text-center text-[10px] text-gray-500">Version {c.version} · made {when(c.created_at)}</p>
      {contractClauses({ ...c, full_name: fullName }).map(s => (
        <div key={s.head} className="mb-1">
          <p className="text-[11px] font-bold uppercase text-gray-600">{s.head}</p>
          {s.lines.map((l, i) => <p key={i} className="pl-1">{++n}. {l}</p>)}
        </div>
      ))}
    </div>
  )
}

function printContract(c: ContractVersion, fullName: string | null) {
  const w = window.open('', '_blank'); if (!w) return
  let n = 0
  const esc = (s: string) => s.replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]!))
  const body = contractClauses({ ...c, full_name: fullName }).map(s => `<h3>${esc(s.head)}</h3>${s.lines.map(l => `<p>${++n}. ${esc(l)}</p>`).join('')}`).join('')
  const sig = (label: string, at: string | null, by?: string | null) => `<div class="sig"><div class="line"></div>${esc(label)}${at ? ` · accepted on the app ${esc(when(at))}${by ? ` by ${esc(cap(by))}` : ''}` : ''}</div>`
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Contract ${esc(c.staff)} v${c.version}</title><style>body{font:12pt/1.45 Georgia,serif;max-width:720px;margin:24px auto;padding:0 16px;color:#111}h1{text-align:center;font-size:16pt;margin:0}small{display:block;text-align:center;color:#555;margin-bottom:12px}h3{font-size:11pt;text-transform:uppercase;margin:14px 0 4px}p{margin:2px 0}.sigs{display:flex;gap:40px;margin-top:40px}.sig{flex:1;font-size:10pt}.line{border-top:1px solid #000;margin-bottom:4px;height:36px}</style></head><body><h1>Contract of employment</h1><small>Version ${c.version} · made ${esc(when(c.created_at))}</small>${body}<div class="sigs">${sig(`Employee: ${fullName || cap(c.staff)}`, c.staff_accepted_at)}${sig(`For the employer: ${c.employer}`, c.owner_signed_at, c.owner_signed_by)}</div></body></html>`)
  w.document.close(); setTimeout(() => w.print(), 300)
}

export function PersonContract({ staff, me, boss }: { staff: string; me: string; boss: boolean }) {
  const [d, setD] = useState<{ versions: ContractVersion[]; full_name: string | null } | null>(null)
  const [edit, setEdit] = useState<Terms | null>(null)
  const [old, setOld] = useState(false)
  const [msg, setMsg] = useState('')
  const load = useCallback(() => { fetch(`/api/contracts?staff=${encodeURIComponent(staff)}`, { cache: 'no-store' }).then(r => r.json()).then(j => setD((j?.data ?? j) as never)).catch(() => setD({ versions: [], full_name: null })) }, [staff])
  useEffect(load, [load])
  const act = async (id: number, action: 'accept' | 'countersign') => {
    const r = await fetch('/api/contracts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, action }) })
    const j = await r.json().catch(() => ({})); if (!r.ok) setMsg(j.error ?? 'Could not save.'); load()
  }
  const save = async () => {
    const r = await fetch('/api/contracts', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ staff, terms: edit }) })
    const j = await r.json().catch(() => ({})); if (!r.ok) { setMsg(j.error ?? 'Could not save.'); return } setEdit(null); load()
  }
  if (!d) return <p className="px-2 py-3 text-[13px] text-gray-400">Loading…</p>
  const cur = d.versions[0]
  const mine = staff === me
  return (
    <div>
      {msg && <p className="mx-2 my-1 rounded bg-gray-900 px-2 py-1 text-[12px] text-white">{msg}</p>}
      {/* One line: the signatures and what can be done. */}
      <div className="flex flex-wrap items-center gap-1 border-b border-gray-200 bg-gray-50 px-1.5 py-0.5 text-[11px]">
        {cur ? <>
          <span className={cur.staff_accepted_at ? 'text-green-700' : 'font-bold text-red-600'}>{cur.staff_accepted_at ? `✓ ${mine ? 'You' : cap(staff)} accepted ${when(cur.staff_accepted_at)}` : `Not yet accepted by ${mine ? 'you' : cap(staff)}`}</span>
          <span className="text-gray-300">·</span>
          <span className={cur.owner_signed_at ? 'text-green-700' : 'text-amber-700'}>{cur.owner_signed_at ? `✓ Countersigned ${when(cur.owner_signed_at)}` : 'Not yet countersigned'}</span>
        </> : <span className="text-gray-500">No contract yet.</span>}
        <span className="ml-auto flex gap-1">
          {cur && mine && !cur.staff_accepted_at && <button type="button" onClick={() => { if (window.confirm('I have read this contract and I accept it.')) void act(cur.id, 'accept') }} className={`${btn} bg-green-600 text-white`}>I accept</button>}
          {cur && boss && !cur.owner_signed_at && <button type="button" onClick={() => void act(cur.id, 'countersign')} className={`${btn} bg-[#14213D] text-white`}>Countersign</button>}
          {boss && <button type="button" onClick={() => setEdit({ ...EMPTY_TERMS, ...(cur?.terms ?? {}) })} className={`${btn} bg-gray-200 text-gray-800`}>✎ Terms</button>}
          {cur && <button type="button" onClick={() => printContract(cur, d.full_name)} className={`${btn} bg-gray-200 text-gray-800`} title="Print or save as PDF">🖨</button>}
        </span>
      </div>
      {edit && (
        <div className="space-y-1 border-b border-gray-200 bg-amber-50 p-2">
          <p className="text-[12px] font-bold">Terms for {cap(staff)}: saving makes a new version for both of you to sign.</p>
          <div className="grid grid-cols-2 gap-1">
            {TERM_FIELDS.map(f => (
              <label key={f.key} className="text-[10px] font-semibold text-gray-600">{f.label}
                <input type={f.type ?? 'text'} value={edit[f.key]} placeholder={f.hint} onChange={e => setEdit(x => x && ({ ...x, [f.key]: e.target.value }))} className="mt-px w-full rounded border border-gray-300 px-1 py-0.5 text-[12px] font-normal text-gray-900" />
              </label>))}
          </div>
          <div className="flex gap-1"><button type="button" onClick={() => void save()} className={`${btn} bg-green-600 text-white`}>Save new version</button><button type="button" onClick={() => setEdit(null)} className={`${btn} bg-gray-200 text-gray-800`}>Cancel</button></div>
        </div>
      )}
      {cur && <Clauses c={cur} fullName={d.full_name} />}
      {d.versions.length > 1 && (
        <div className="border-t border-gray-200 px-2 py-1">
          <button type="button" onClick={() => setOld(o => !o)} className="text-[11px] font-bold text-blue-700">{old ? 'Hide' : 'Show'} earlier versions ({d.versions.length - 1})</button>
          {old && d.versions.slice(1).map(v => (
            <p key={v.id} className="flex items-center gap-1 text-[11px] text-gray-600">Version {v.version} · {when(v.created_at)} · {v.staff_accepted_at ? `accepted ${when(v.staff_accepted_at)}` : 'not accepted'} · {v.owner_signed_at ? 'countersigned' : 'not countersigned'}
              <button type="button" onClick={() => printContract(v, d.full_name)} className="text-blue-700">🖨</button></p>))}
        </div>
      )}
    </div>
  )
}

export function ContractsOverview() {
  const [d, setD] = useState<{ latest: ContractVersion[]; staff: string[]; conditions: string; employer: string } | null>(null)
  const [cond, setCond] = useState<{ conditions: string; employer: string } | null>(null)
  const [msg, setMsg] = useState('')
  const load = useCallback(() => { fetch('/api/contracts', { cache: 'no-store' }).then(r => r.json()).then(j => setD((j?.data ?? j) as never)).catch(() => {}) }, [])
  useEffect(load, [load])
  const saveCond = async () => {
    if (!cond || !window.confirm('Saving makes a new version of every contract, which each person accepts again. Save?')) return
    const r = await fetch('/api/contracts', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cond) })
    const j = await r.json().catch(() => ({})); setMsg(r.ok ? `Saved. ${j.data?.renewed ?? j.renewed ?? 0} contracts renewed.` : (j.error ?? 'Could not save.')); setCond(null); load()
  }
  if (!d) return <p className="px-2 py-3 text-[13px] text-gray-400">Loading…</p>
  return (
    <div>
      {msg && <p className="mx-2 my-1 rounded bg-gray-900 px-2 py-1 text-[12px] text-white">{msg}</p>}
      <table className="w-full text-[11px]">
        <thead><tr className="bg-gray-100 text-[10px] uppercase text-gray-500"><th className="px-1.5 py-0.5 text-left">Who</th><th>Ver.</th><th>Pay/h</th><th>Staff</th><th>Countersigned</th></tr></thead>
        <tbody>{d.staff.map(s => { const c = d.latest.find(x => x.staff === s); return (
          <tr key={s} className="border-b border-gray-100 text-center">
            <td className="px-1.5 py-0.5 text-left font-bold text-indigo-800">{cap(s)}</td>
            <td>{c ? c.version : <span className="text-gray-400">none</span>}</td>
            <td>{c?.terms?.rate_per_hour ? `₵${c.terms.rate_per_hour}` : '—'}</td>
            <td className={c?.staff_accepted_at ? 'text-green-700' : 'font-bold text-red-600'}>{c ? (c.staff_accepted_at ? '✓' : 'not yet') : '—'}</td>
            <td className={c?.owner_signed_at ? 'text-green-700' : 'text-amber-700'}>{c ? (c.owner_signed_at ? '✓' : 'not yet') : '—'}</td>
          </tr>) })}</tbody>
      </table>
      <p className="px-1.5 py-0.5 text-[10px] text-gray-500">Pick a name above to set their terms. The conditions below are in every contract.</p>
      <div className="flex items-center gap-1 border-y border-gray-200 bg-gray-50 px-1.5 py-0.5">
        <p className="min-w-0 flex-1 text-[11px] font-bold uppercase text-gray-600">Conditions of service</p>
        {!cond && <button type="button" onClick={() => setCond({ conditions: d.conditions, employer: d.employer })} className={`${btn} bg-gray-200 text-gray-800`}>✎ Change</button>}
      </div>
      {cond ? (
        <div className="space-y-1 p-2">
          <label className="block text-[10px] font-semibold text-gray-600">Employer, as named in the contract<input value={cond.employer} onChange={e => setCond(x => x && ({ ...x, employer: e.target.value }))} className="mt-px w-full rounded border border-gray-300 px-1 py-0.5 text-[12px] font-normal" /></label>
          <label className="block text-[10px] font-semibold text-gray-600">One condition per line<textarea value={cond.conditions} onChange={e => setCond(x => x && ({ ...x, conditions: e.target.value }))} rows={12} className="mt-px w-full rounded border border-gray-300 px-1 py-0.5 text-[12px] font-normal" /></label>
          <div className="flex gap-1"><button type="button" onClick={() => void saveCond()} className={`${btn} bg-green-600 text-white`}>Save</button><button type="button" onClick={() => setCond(null)} className={`${btn} bg-gray-200 text-gray-800`}>Cancel</button></div>
        </div>
      ) : (
        <ol className="list-decimal space-y-0.5 py-1 pl-6 pr-2 text-[12px] text-gray-800">{d.conditions.split('\n').filter(x => x.trim()).map((l, i) => <li key={i}>{l}</li>)}</ol>
      )}
      <p className="px-1.5 pb-2 text-[10px] text-gray-400">Employer: {d.employer}. This wording is a plain template: have it read once by an employment lawyer or labour officer before relying on it.</p>
    </div>
  )
}
