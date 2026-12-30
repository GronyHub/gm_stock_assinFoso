'use client'
import { useCallback, useEffect, useState } from 'react'
import { dropJson } from './HubListKit'
import { canEditPropertyTypesNow, propertyLeaveOutNow, savePropertyLeaveOut } from '@/lib/usePropertyTypes'
import { nameKey } from '@/lib/propertyLeaveOut'

// Two sheets for the Properties list (30 Dec 2026): a standalone Type filter, and the Account manager (owner and Joe: merge, delete, create).
export function TypeFilterSheet({ counts, value, onPick, onClose }: { counts: [string, number][]; value: string; onPick: (t: string) => void; onClose: () => void }) {
  const total = counts.reduce((s, [, n]) => s + n, 0)
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Filter by type" className="mx-auto flex max-h-[80vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <p className="border-b border-gray-200 px-3 py-2 text-[15px] font-bold">Filter by type</p>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <button type="button" onClick={() => onPick('')} className={`flex w-full items-center justify-between border-b border-gray-100 px-3 py-2.5 text-left text-[15px] ${!value ? 'font-bold text-blue-700' : ''}`}><span>All types</span><span className="text-[13px] text-gray-500">{total}</span></button>
          {counts.map(([t, n]) => (
            <button key={t} type="button" onClick={() => onPick(t)} className={`flex w-full items-center justify-between border-b border-gray-100 px-3 py-2.5 text-left text-[15px] ${value === t ? 'font-bold text-blue-700' : ''}`}><span>{t}</span><span className="text-[13px] text-gray-500">{n}</span></button>
          ))}
        </div>
        <button type="button" onClick={onClose} className="border-t border-gray-200 py-2.5 text-[15px] font-bold text-gray-700">Close</button>
      </div>
    </div>
  )
}

type Acc = { name: string; properties: number; expenses: number; ordinary: number; total: number }
// scope 'expenses' (the Non Prop. Exp. page): only accounts with ordinary expenses, counted as expenses; no property-only controls.
export function AccountsSheet({ value, onPick, onChanged, onClose, scope = 'properties' }: { value: string; onPick: (a: string) => void; onChanged: () => void; onClose: () => void; scope?: 'properties' | 'expenses' }) {
  const expScope = scope === 'expenses'
  const owner = canEditPropertyTypesNow()   // the same people who edit property types: the owner and Joe
  const [rows, setRows] = useState<Acc[]>([]), [listed, setListed] = useState<string[]>([])
  const [q, setQ] = useState(''), [err, setErr] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const [newName, setNewName] = useState(''), [mergeInto, setMergeInto] = useState<Record<string, string>>({})
  const load = useCallback(() => { fetch('/api/property-accounts', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { if (j) { setRows(j.accounts ?? []); setListed(j.listed ?? []) } }).catch(() => setErr('Could not load the accounts.')) }, [])
  useEffect(load, [load])
  const send = async (b: Record<string, unknown>) => {
    setBusy(true); setErr(''); setNote('')
    const r = await fetch('/api/property-accounts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).catch(() => null)
    const j = await r?.json().catch(() => ({})) ?? {}; setBusy(false)
    if (!r || !r.ok) { setErr(j.error ?? 'Could not save.'); return false }
    load(); onChanged(); return true
  }
  // Not a property (31 Dec 2026): every expense of this account moves to Non Prop. Exp. at once, and back when untick.
  const notProp = (name: string) => (propertyLeaveOutNow().accounts ?? []).includes(nameKey(name))
  const toggleNotProp = async (name: string, n: number) => { const cur = propertyLeaveOutNow(), k = nameKey(name), on = !notProp(name), cnt = `${n} expense${n === 1 ? '' : 's'}`
    const ask = on ? `Move the ${cnt} of "${name}" to Non Prop. Exp.? They leave the Properties list.` : `Bring the ${cnt} of "${name}" back to Properties?`
    if (!window.confirm(ask)) return
    const accounts = on ? [...(cur.accounts ?? []), k] : (cur.accounts ?? []).filter(x => x !== k); setBusy(true); const ok = await savePropertyLeaveOut({ ...cur, accounts }); if (ok) await fetch('/api/property-leave-out/apply', { method: 'POST' }).catch(() => null); setBusy(false); if (ok) { dropJson('/api/expenses'); dropJson('/api/properties'); onChanged() } }
  // An account marked Not prop is no longer a property account: it moves to its own section at the bottom, and its expenses are on Non Prop. Exp.
  const shown = rows.filter(r => (expScope ? (r.ordinary > 0 || (r.total === 0 && r.properties === 0)) : !notProp(r.name)) && r.name.toLowerCase().includes(q.trim().toLowerCase()))
  const notPropRows = expScope ? [] : rows.filter(r => notProp(r.name))
  // Every account, used or only in the pick-list: a new one can be a merge target too. Type to search it.
  const everyName = Array.from(new Set([...rows.map(r => r.name), ...listed])).sort((x, y) => x.localeCompare(y))
  const unused = listed.filter(n => !rows.some(r => r.name === n))
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Accounts" className="mx-auto flex max-h-[88vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="space-y-2 border-b border-gray-200 px-3 py-2">
          <div className="flex items-center justify-between"><p className="text-[15px] font-bold">Accounts</p>{value && <button type="button" onClick={() => onPick('')} className="text-[13px] font-bold text-blue-700">Show all</button>}</div>
          <p className="text-[12px] text-gray-600">{expScope ? 'Tap an account to show only its expenses.' : 'Tap an account to show only its properties.'} {owner ? 'Merge two accounts into one, delete one nothing uses, or create a new one.' : ''}</p>
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Find an account" className="w-full rounded-lg border border-gray-300 px-2 py-1.5 text-[14px]" />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {shown.map(a => (
            <div key={a.name} className={`flex items-center gap-1 border-b border-gray-100 px-2 py-1 text-[12px] ${value === a.name ? 'bg-blue-50' : ''}`}>
              <button type="button" onClick={() => onPick(a.name)} className="!min-h-0 min-w-0 flex-1 break-words text-left font-semibold leading-tight text-gray-900">{a.name}</button>
              <span className="shrink-0 text-right text-[11px] leading-tight text-gray-500">{expScope ? `${a.ordinary} exp.` : `${a.properties}p · ${a.expenses}e`}</span>
              {owner && (<>
                <input value={mergeInto[a.name] ?? ''} onChange={e => setMergeInto(m => ({ ...m, [a.name]: e.target.value }))} list="acct-all" placeholder="Merge into…" aria-label={`Merge ${a.name} into`} className="!min-h-0 h-6 w-28 shrink-0 rounded border border-gray-300 px-1 text-[11px]" />
                <button type="button" disabled={busy || !mergeInto[a.name]} onClick={async () => { const to = mergeInto[a.name]; if (!window.confirm(`Merge "${a.name}" into "${to}"? Its ${a.expenses} expense${a.expenses === 1 ? '' : 's'} will move to "${to}". This cannot be undone easily.`)) return; if (await send({ action: 'merge', from: a.name, to })) setMergeInto(m => ({ ...m, [a.name]: '' })) }} className="!min-h-0 h-6 shrink-0 rounded bg-[#14213D] px-1.5 text-[11px] font-bold text-white disabled:opacity-30">Merge</button>
                {!expScope && <button type="button" disabled={busy} aria-label={`Not a property: ${a.name}`} aria-pressed={notProp(a.name)} title="Not a property: moves its expenses to Non Prop. Exp. (asks first)" onClick={() => void toggleNotProp(a.name, a.expenses)} className={`!min-h-0 h-6 w-6 shrink-0 rounded border-2 text-[13px] font-bold leading-none disabled:opacity-40 ${notProp(a.name) ? 'border-amber-500 bg-amber-500 text-white' : 'border-gray-400 bg-white text-transparent'}`}>✓</button>}
                <button type="button" disabled={busy} onClick={async () => { const to = window.prompt(`Rename "${a.name}" to:`, a.name)?.trim(); if (!to || to === a.name) return; if (!window.confirm(`Rename "${a.name}" to "${to}" on its ${a.expenses} expense${a.expenses === 1 ? '' : 's'} and ${a.properties} propert${a.properties === 1 ? 'y' : 'ies'}?`)) return; await send({ action: 'rename', from: a.name, to }) }} className="!min-h-0 h-6 shrink-0 rounded border border-gray-400 px-1.5 text-[11px] font-bold text-gray-800 disabled:opacity-40">Rename</button>
                {a.total === 0 && a.properties === 0 && <button type="button" disabled={busy} onClick={() => void send({ action: 'delete', name: a.name })} className="!min-h-0 h-6 shrink-0 rounded bg-red-600 px-1.5 text-[11px] font-bold text-white disabled:opacity-40">Del</button>}
              </>)}
            </div>
          ))}
          {shown.length === 0 && <p className="p-4 text-center text-[13px] text-gray-500">No account matches.</p>}
          {notPropRows.length > 0 && <div className="border-t-2 border-amber-400 bg-amber-50/40 px-2 py-1">
            <p className="py-1 text-[11px] font-bold uppercase text-amber-900">Not a property · on Non Prop. Exp.</p>
            {notPropRows.map(a => (
              <div key={a.name} className="flex items-center gap-1 py-1 text-[12px]">
                <span className="min-w-0 flex-1 truncate font-semibold text-gray-800">{a.name}</span>
                <span className="shrink-0 text-[11px] text-gray-500">{a.expenses} exp.</span>
                {owner && <button type="button" disabled={busy} aria-label={`Not a property: ${a.name}`} aria-pressed={true} title="Tick off to bring its expenses back to Properties (asks first)" onClick={() => void toggleNotProp(a.name, a.expenses)} className="!min-h-0 h-6 w-6 shrink-0 rounded border-2 border-amber-500 bg-amber-500 text-[13px] font-bold leading-none text-white disabled:opacity-40">✓</button>}
              </div>
            ))}
          </div>}
          <datalist id="acct-all">{everyName.map(n => <option key={n} value={n} />)}</datalist>
          {owner && unused.length > 0 && <div className="px-3 py-2"><p className="text-[12px] font-bold uppercase text-gray-500">In the pick-list, not used yet</p>{unused.map(n => <div key={n} className="flex items-center justify-between py-1 text-[14px]"><span>{n}</span><button type="button" disabled={busy} onClick={() => void send({ action: 'delete', name: n })} className="rounded bg-red-600 px-2 py-0.5 text-[12px] font-bold text-white">Delete</button></div>)}</div>}
        </div>
        {err && <p className="px-3 text-[13px] font-semibold text-red-600">{err}</p>}
        {note && <p className="px-3 text-[13px] text-emerald-700">{note}</p>}
        {owner && (
          <div className="flex gap-2 border-t border-gray-200 p-2">
            <input value={newName} onChange={e => setNewName(e.target.value)} placeholder="New account, for example: CCTV" className="min-w-0 flex-1 rounded border border-gray-300 px-2 py-1.5 text-[14px]" />
            <button type="button" disabled={busy || newName.trim().length < 2} onClick={async () => { if (await send({ action: 'create', name: newName })) { setNewName(''); setNote('Added to the pick-list.') } }} className="rounded-xl bg-green-600 px-3 py-1.5 text-[14px] font-bold text-white disabled:opacity-40">Add</button>
          </div>
        )}
        <button type="button" onClick={onClose} className="border-t border-gray-200 py-2.5 text-[15px] font-bold text-gray-700">Close</button>
      </div>
    </div>
  )
}

// Adds a property from a filtered list (30 Dec 2026): it keeps the type and account of the filter. The date bought is optional: without one,
// Grony gets a task to fill it in. Owned before the app, so no money is recorded. Status can be "not at the shop".
export function AddPropertySheet({ type, account, onClose, onSaved }: { type: string; account: string; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(''), [status, setStatus] = useState('at_shop'), [acct, setAcct] = useState(account), [t, setT] = useState(type)
  const [date, setDate] = useState(''), [prec, setPrec] = useState<'exact' | 'month' | 'year'>('exact'), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const [accts, setAccts] = useState<string[]>([])
  useEffect(() => { fetch('/api/property-accounts', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { if (j) setAccts(Array.from(new Set([...(j.accounts ?? []).map((a: { name: string }) => a.name), ...(j.listed ?? [])]))) }).catch(() => {}) }, [])
  const box = 'w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-[15px]'
  async function save() {
    if (name.trim().length < 2) { setErr('Write what it is.'); return }
    setBusy(true); setErr('')
    const dateOk = date.trim() !== ''
    const body = { mode: 'new', name, property_type: t || null, account_name: acct.trim() || null, property_status: status, owned_before: true,
      date_precision: dateOk ? prec : 'unknown', acquired_date: dateOk ? date : '' }
    const r = await fetch('/api/properties', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    const j = await r?.json().catch(() => ({})) ?? {}; setBusy(false)
    if (!r || !r.ok) { setErr(j.error ?? 'Could not save.'); return }
    onSaved()
  }
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div role="dialog" aria-label="Add a property" className="mx-auto flex max-h-[88vh] w-full max-w-md flex-col gap-2 overflow-y-auto rounded-t-2xl bg-white p-3 text-gray-900" onClick={e => e.stopPropagation()}>
        <p className="text-[15px] font-bold">Add a property</p>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="What is it? For example: HP LaserJet P112" className={box} />
        <label className="block text-[12px] font-bold uppercase text-gray-500">Type<input value={t} onChange={e => setT(e.target.value)} list="pa-types" className={box + ' mt-0.5 normal-case font-normal'} /></label>
        <datalist id="pa-types"><option value="Printer" /><option value="Computer" /><option value="Security" /><option value="Electricity" /><option value="Stationery" /><option value="Computer accessories" /><option value="Cleaning Items" /></datalist>
        <label className="block text-[12px] font-bold uppercase text-gray-500">Account<input value={acct} onChange={e => setAcct(e.target.value)} list="pa-accts" className={box + ' mt-0.5 normal-case font-normal'} /></label>
        <datalist id="pa-accts">{accts.map(a => <option key={a} value={a} />)}</datalist>
        <label className="block text-[12px] font-bold uppercase text-gray-500">Where it is<select value={status} onChange={e => setStatus(e.target.value)} className={box + ' mt-0.5'}><option value="at_shop">At the shop</option><option value="not_at_shop">Not at the shop</option><option value="spoilt">Spoilt</option></select></label>
        <div>
          <p className="text-[12px] font-bold uppercase text-gray-500">Date bought (optional)</p>
          <div className="flex gap-1.5"><select value={prec} onChange={e => setPrec(e.target.value as 'exact' | 'month' | 'year')} className="rounded-lg border border-gray-300 px-1 py-1.5 text-[14px]"><option value="exact">Date</option><option value="month">Month</option><option value="year">Year</option></select>
            <input type={prec === 'exact' ? 'date' : prec === 'month' ? 'month' : 'number'} value={date} onChange={e => setDate(e.target.value)} placeholder={prec === 'year' ? '2025' : ''} className={box} /></div>
          {!date && <p className="mt-1 text-[12px] text-gray-600">Leave it empty: Grony gets a task to fill it in.</p>}
        </div>
        {err && <p className="text-[13px] font-semibold text-red-600">{err}</p>}
        <div className="flex gap-2"><button type="button" disabled={busy} onClick={() => void save()} className="flex-1 rounded-xl bg-green-600 py-2.5 text-[15px] font-bold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Add it'}</button><button type="button" onClick={onClose} className="rounded-xl bg-gray-100 px-4 py-2.5 text-[15px] font-bold text-gray-700">Cancel</button></div>
      </div>
    </div>
  )
}
