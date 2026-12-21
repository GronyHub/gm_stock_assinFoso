'use client'
import { useState } from 'react'

// A value in a list cell that is tapped to change: text, number or a choice. Shared by the Live list and the To do table.
export default function EditCell({ kind, value, shown, options, save }: { kind: 'text' | 'number' | 'select' | 'date' | 'time'; value: string; shown: string; options?: [string, string][]; save: (v: string) => Promise<string | null> }) {
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState(value)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const go = async (val: string) => { setBusy(true); setErr(''); const e = await save(val); setBusy(false); if (e) { setErr(e); window.alert(e) } else setEdit(false) }   // a refusal is said out loud, not only as a small red mark (21 Dec 2026)
  if (!edit) return <button type="button" onClick={e => { e.stopPropagation(); setV(value); setEdit(true) }} className="block w-full truncate rounded px-0.5 text-left text-gray-800 underline decoration-dotted decoration-gray-300 underline-offset-2">{shown}{err && <span className="text-red-600" title={err}> !</span>}</button>
  return (
    <span onClick={e => e.stopPropagation()} className="flex w-full min-w-0 items-center gap-0.5">
      {kind === 'select'
        ? <select autoFocus value={v} disabled={busy} onChange={e => { setV(e.target.value); void go(e.target.value) }} onBlur={() => !busy && setEdit(false)} className="!min-h-0 h-6 min-w-0 flex-1 rounded border border-blue-400 bg-white px-0.5 text-[11px]">{!options?.some(o => o[0] === v) && <option value={v}>{shown}</option>}{(options ?? []).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        : <><input autoFocus type={kind} inputMode={kind === 'number' ? 'decimal' : undefined} value={v} disabled={busy} onChange={e => setV(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void go(v); if (e.key === 'Escape') setEdit(false) }} className="!min-h-0 h-6 min-w-0 flex-1 rounded border border-blue-400 bg-white px-1 text-[11px]" />
          <button type="button" disabled={busy} onClick={() => void go(v)} className="!min-h-0 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full bg-green-600 p-0 text-[11px] font-bold text-white disabled:opacity-40">✓</button></>}
      {err && <span className="shrink-0 text-[10px] text-red-600" title={err}>!</span>}
    </span>
  )
}
