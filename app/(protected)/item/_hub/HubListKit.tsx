'use client'
import { useEffect, useState, type ReactNode } from 'react'
import type { HubCtx } from './useHubState'

// Small pieces shared by the lists built on the list engine.

// Fetch a JSON list once, share it for five minutes, and refetch after a save.
const cache = new Map<string, { at: number; data: unknown }>()
export const dropJson = (url: string) => { cache.delete(url) }   // forget a cached list, so the next open refetches it (after a save somewhere else)
export function useJson<T>(url: string, fallback: T): { data: T; loading: boolean; failed: boolean; reload: () => void } {
  const [data, setData] = useState<T>(() => { const c = cache.get(url); return c && Date.now() - c.at < 5 * 60 * 1000 ? (c.data as T) : fallback })
  const [loading, setLoading] = useState(!cache.has(url))
  const [failed, setFailed] = useState(false)   // the last read was refused or did not arrive: it is not remembered, and a list can say so instead of looking empty
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    const c = cache.get(url)
    if (tick === 0 && c && Date.now() - c.at < 5 * 60 * 1000) { setData(c.data as T); setLoading(false); return }
    setLoading(true)
    fetch(url, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() }).then(d => { cache.set(url, { at: Date.now(), data: d }); if (live) { setData(d as T); setFailed(false); setLoading(false) } }).catch(() => { if (live) { setFailed(true); setLoading(false) } })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, tick])
  // A box in a row that saved something asks the list to read itself again (see reloadJson).
  useEffect(() => { const f = (e: Event) => { if ((e as CustomEvent<string>).detail === url) { cache.delete(url); setTick(t => t + 1) } }; window.addEventListener('json-reload', f); return () => window.removeEventListener('json-reload', f) }, [url])
  return { data, loading, failed, reload: () => { cache.delete(url); setTick(t => t + 1) } }
}

// The list (default) or the classic page it replaced: a small bar to switch, remembered per device. The classic page is where records are created and edited.
export function ListOrClassic({ id, list, classic, bar = true }: { bar?: boolean; id: string; list: (openClassic: (search?: string) => void) => ReactNode; classic: (search: string) => ReactNode }) {
  const [mode, setMode] = useState<'list' | 'classic'>('list')
  const [search, setSearch] = useState('')
  useEffect(() => { try { if (bar && localStorage.getItem('listClassic:' + id) === 'classic') setMode('classic') } catch { /* ignore */ } }, [id, bar])
  const choose = (m: 'list' | 'classic') => { setMode(m); try { localStorage.setItem('listClassic:' + id, m) } catch { /* ignore */ } }
  // A page that hides this bar (a phone) can still switch it with window.dispatchEvent(new CustomEvent('list-classic', { detail: { id, mode } })).
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent).detail; if (d?.id === id) setMode(d.mode === 'classic' ? 'classic' : 'list') }; window.addEventListener('list-classic', f); return () => window.removeEventListener('list-classic', f) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div>
      {bar && <div className="flex items-center justify-end gap-1 border-b border-gray-100 bg-white px-3 py-1">
        <span className="mr-auto text-[11px] font-semibold text-gray-500">View</span>
        {([['list', '☰ List'], ['classic', 'Classic (add and edit)']] as const).map(([m, label]) => (
          <button key={m} type="button" onClick={() => choose(m)} className={`chip-sm rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${mode === m ? 'border-[#14213D] bg-[#14213D] text-white' : 'border-gray-300 bg-white text-gray-600'}`}>{label}</button>
        ))}
      </div>}
      {mode === 'list' ? list((s) => { setSearch(s ?? ''); choose('classic') }) : classic(search)}
    </div>
  )
}

// A bottom sheet for one record: a title, facts, optional lines, and buttons.
export function InfoSheet({ title, subtitle, facts, extra, onClose, actions }: { title: string; subtitle?: string; facts: [string, ReactNode][]; extra?: ReactNode; onClose: () => void; actions?: { label: string; onClick: () => void }[] }) {
  return (
    <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={onClose}>
      <div className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="mb-2 flex items-start justify-between gap-2">
          <div className="min-w-0"><p className="truncate text-[16px] font-bold text-gray-900">{title}</p>{subtitle && <p className="text-[13px] text-gray-600">{subtitle}</p>}</div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
        </div>
        <dl className="mb-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[13px]">
          {facts.map(([k, v]) => <div key={k} className="flex flex-col"><dt className="text-[11px] text-gray-400">{k}</dt><dd className="min-w-0 break-words text-gray-800">{v}</dd></div>)}
        </dl>
        {extra}
        {actions && actions.length > 0 && (
          <div className="mt-2 grid grid-cols-1 gap-2">
            {actions.map(a => <button key={a.label} type="button" onClick={a.onClick} className="rounded-xl bg-gray-100 px-3 py-2.5 text-[14px] font-semibold text-blue-700">{a.label}</button>)}
          </div>
        )}
      </div>
    </div>
  )
}

export const c0 = (v: number) => `₵${Math.round(v).toLocaleString('en-GH')}`
export const c2 = (v: number) => `₵${v.toLocaleString('en-GH', { maximumFractionDigits: 2 })}`
export const dash = <span className="text-gray-300">—</span>
export const dShort = (iso: string | null | undefined) => { if (!iso) return ''; const d = new Date(String(iso).slice(0, 10) + 'T00:00:00Z'); return `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}` }
export const how = (what: string, text: string) => ({ what, text })

// An item name anywhere in a list: tapping it opens that item's ledger (by id when known, else by exact name).
// If the name matches no item it stays plain text. Stops the tap so the row's own action does not also fire.
export function ItemLink({ h, name, id, className }: { h: HubCtx; name: string; id?: number | null; className?: string }) {
  const it = id != null ? h.liveAllItems.find(i => i.id === id) : h.liveAllItems.find(i => i.name.toLowerCase() === name.toLowerCase())
  if (!it) return <span className={className}>{name}</span>
  return <button type="button" onClick={e => { e.stopPropagation(); h.setLiveGridEditStartTab('overview'); h.openEditGridItem(it.id) }} className={`chip-sm min-w-0 truncate text-left ${className ?? ''}`}>{name}</button>
}

export const reloadJson = (...urls: string[]) => { for (const u of urls) { dropJson(u); window.dispatchEvent(new CustomEvent('json-reload', { detail: u })) } }

// A box inside a list row that fixes what the row's flag is about: type it (or choose it), press the tick, and it is saved without leaving the list.
// kind 'button' is a single "do it" button (for example "Confirm"). save returns an error text, or null when it worked.
export function InlineField({ kind = 'text', options, placeholder, label, width, save }: { kind?: 'text' | 'tel' | 'email' | 'number' | 'select' | 'button'; options?: [string, string][]; placeholder?: string; label?: string; width?: number; save: (value: string) => Promise<string | null> }) {
  const [v, setV] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const go = async (val: string) => { setBusy(true); setErr(''); const e = await save(val); setBusy(false); if (e) setErr(e) }
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  if (kind === 'button') return <span onClick={stop} className="flex flex-col items-end"><button type="button" disabled={busy} onClick={() => void go('')} className="!min-h-0 !min-w-0 h-6 whitespace-nowrap rounded bg-green-600 px-2 text-[11px] font-bold leading-none text-white disabled:opacity-50">{busy ? '…' : label ?? 'Confirm'}</button>{err && <span className="text-[10px] text-red-600">{err}</span>}</span>
  return (
    <span onClick={stop} className="flex min-w-0 items-center gap-0.5" style={width ? { width } : undefined}>
      {kind === 'select'
        ? <select value={v} disabled={busy} onChange={e => { setV(e.target.value); if (e.target.value) void go(e.target.value) }} className="!min-h-0 h-6 min-w-0 flex-1 rounded border border-amber-400 bg-white px-0.5 text-[11px]"><option value="">{placeholder ?? 'Choose'}</option>{(options ?? []).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        : <><input type={kind} inputMode={kind === 'number' ? 'decimal' : undefined} value={v} disabled={busy} placeholder={placeholder} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && v.trim()) void go(v.trim()) }} className="!min-h-0 h-6 min-w-0 flex-1 rounded border border-amber-400 bg-white px-1 text-[11px]" /><button type="button" aria-label="Save" hidden={!v.trim()} disabled={busy || !v.trim()} onClick={() => void go(v.trim())} className="!min-h-0 !min-w-0 h-6 shrink-0 rounded bg-green-600 px-1.5 text-[11px] font-bold text-white disabled:opacity-40">✓</button></>}
      {err && <span className="shrink-0 text-[10px] text-red-600" title={err}>!</span>}
    </span>
  )
}

// PATCH or PUT a few fields of a record and refresh the lists that show it.
export async function patchRecord(url: string, body: Record<string, unknown>, reload: string[], method: 'PATCH' | 'PUT' = 'PATCH'): Promise<string | null> {
  try {
    const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    if (!r.ok) { const d = await r.json().catch(() => ({})); return d.error ?? 'Could not save.' }
    reloadJson(...reload); return null
  } catch { return 'Could not save.' }
}
