'use client'
import { useEffect, useState } from 'react'

// The settings of an original column on the Live list (15 Dec 2026), opened by the gear on its header (event open-column-settings, detail { col }): the To fix task behind
// the column. On or off, who it belongs to, and its points. A column with no task yet gets a general "empty" case, off until switched on here.
type Conf = { on: boolean; days: number; perDay: number }
type Info = { fix: { label: string; chip: string; generic?: boolean; noFix?: boolean; confirm?: string; what: string }; on: boolean; who: string[]; points: number | null; lawId: number | null; confirm: Conf | null }
const POS: [string, string][] = [['ceo', 'CEO'], ['manager', 'Manager'], ['opener', 'Opener'], ['closer', 'Closer'], ['staff', 'All staff, each their own share']]

export function ColumnPanel({ col, onSaved, hidePoints, tasks }: { col: string; onSaved?: () => void; hidePoints?: boolean; tasks?: { label: string; check: boolean; n: number; go: () => void }[] }) {
  const [i, setI] = useState<Info | null>(null), [on, setOn] = useState(false), [who, setWho] = useState<string[]>([]), [pts, setPts] = useState<number | null>(null), [cf, setCf] = useState<Conf>({ on: false, days: 0, perDay: 0 }), [busy, setBusy] = useState(false), [bad, setBad] = useState(false), [saved, setSaved] = useState(false)
  useEffect(() => {
    setI(null); setBad(false)
    fetch(`/api/column-fixes?col=${encodeURIComponent(col)}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const v = (j?.data ?? j) as Info | null; if (v?.fix) { setI(v); setOn(v.on); setWho(v.who); setPts(v.points); if (v.confirm) setCf(v.confirm) } else setBad(true) }).catch(() => setBad(true))
  }, [col])
  const save = async () => {
    setBusy(true)
    const r = await fetch('/api/column-fixes', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ col, ...(i?.fix.noFix ? {} : { on, who }), ...(i?.lawId && pts != null ? { points: pts } : {}), ...(i?.fix.confirm ? { confirm: cf } : {}) }) }).catch(() => null)
    setBusy(false)
    if (!r || !r.ok) { const j = await r?.json().catch(() => null); window.alert(j?.error ?? 'Could not save.'); return }
    window.dispatchEvent(new CustomEvent('column-fixes-saved')); setSaved(true); setTimeout(() => setSaved(false), 2500); onSaved?.()
  }
  if (bad) return <p className="p-3 text-sm text-gray-600">This column has no settings yet.</p>
  if (!i) return <p className="p-3 text-sm text-gray-500">Loading…</p>
  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white text-gray-900">
      <p className="border-b border-gray-200 bg-gray-50 px-2 py-0.5 text-[12px] font-bold">{i.fix.label} column: settings <span className="font-normal text-gray-500">(the same for everyone)</span></p>
      {tasks && tasks.length > 0 && <div className="border-b border-gray-100">
        <p className="px-2 pt-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-600">{tasks.length === 1 ? '1 task' : `${tasks.length} tasks`} on this column</p>
        {tasks.map(t => <button key={t.label} type="button" onClick={t.go} className="flex w-full items-center gap-2 px-2 py-0.5 text-left"><span className={`shrink-0 rounded px-1 text-[10px] font-extrabold uppercase ${t.check ? 'bg-sky-100 text-sky-800' : 'bg-red-100 text-red-800'}`}>{t.check ? 'check' : 'fix'}</span><span className="min-w-0 flex-1 truncate text-[12px] font-bold text-gray-900">{t.label}</span><span className={`shrink-0 rounded-full px-2 text-[12px] font-bold ${t.check ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{t.n > 999 ? '999+' : t.n}</span></button>)}
        <p className="px-2 pb-1 text-[11px] text-gray-500">The fix is for items with nothing set; the check is for items that look right and are looked at again from time to time (set below). Tap one to show its items.</p>
      </div>}
            <table className="w-full border-collapse text-[12px]">
              <colgroup><col style={{ width: '34%' }} /><col /></colgroup>
              <tbody className="divide-y divide-gray-100">
                {!i.fix.noFix && <tr>
                  <th className="px-2 py-1 text-left align-top font-bold text-gray-900">{i.fix.generic ? 'Empty values' : 'To fix task'}</th>
                  <td className="px-2 py-1">
                    <label className="flex items-center gap-2 font-bold text-gray-900"><input type="checkbox" checked={on} onChange={() => setOn(v => !v)} />{i.fix.generic ? 'Empty values are a To fix task' : 'This is a To fix task'}</label>
                    <p className="mt-1 text-[11px] text-gray-700">{i.fix.what}{i.fix.generic ? ' Off until you switch it on; then it shows in Tasks & Rules as a fix task named "' + i.fix.label + ' empty".' : ''}</p>
                  </td>
                </tr>}
                {!i.fix.noFix && <tr className={on ? '' : 'opacity-40'}>
                  <th className="px-2 py-1 text-left align-top font-bold text-gray-900">Who it belongs to</th>
                  <td className="px-2 py-1">
                    <div className="flex flex-wrap gap-1">{POS.map(([k, l]) => <label key={k} className={`flex items-center gap-1 rounded-full border px-2 py-0 text-[11px] leading-5 ${who.includes(k) ? 'border-green-700 bg-green-50 font-bold text-green-900' : 'border-gray-300 text-gray-700'}`}><input type="checkbox" className="h-4 w-4" checked={who.includes(k)} onChange={() => setWho(w => (w.includes(k) ? w.filter(x => x !== k) : [...w, k]))} />{l}</label>)}</div>
                    <p className="mt-1 text-[10px] text-gray-500">One position owns the whole task. Two or more, or All staff, share it.</p>
                  </td>
                </tr>}
                {!hidePoints && !i.fix.noFix && <tr className={on ? '' : 'opacity-40'}>
                  <th className="px-2 py-1 text-left align-top font-bold text-gray-900">Points</th>
                  <td className="px-2 py-1">
                    {i.lawId && pts != null
                      ? <p className="text-[11px] text-gray-700"><input type="number" inputMode="numeric" min={0} max={20} value={pts} onChange={e => setPts(Number(e.target.value))} className="w-12 !min-h-0 h-6 rounded border border-gray-300 px-1 text-center text-[12px]" /> point{pts === 1 ? '' : 's'} when it is not fixed (0 = no penalty)</p>
                      : <p className="text-[10px] text-gray-500">{i.fix.generic ? 'This general case has no rule behind it yet, so it carries no points. Add a rule for it in Rules and tasks when you want points.' : 'No rule is on file for this one, so there are no points to set.'}</p>}
                  </td>
                </tr>}
                {i.fix.confirm && <tr className={i.fix.noFix && !cf.on ? '' : ''}>
                  <th className="px-2 py-1 text-left align-top font-bold text-gray-900">{i.fix.noFix
                    ? <label className="flex items-center gap-2"><input type="checkbox" checked={cf.on} onChange={() => setCf(c => ({ ...c, on: !c.on }))} />Check from time to time</label>
                    : 'Check that it is still right'}</th>
                  <td className="px-2 py-1">
                    {i.fix.noFix && <p className="mb-1 text-[11px] font-bold text-gray-900">Check from time to time that every {i.fix.label.toLowerCase()} is right</p>}
                    <div className={`space-y-1 text-[11px] text-gray-700 ${i.fix.noFix && !cf.on ? 'opacity-40' : ''}`}>
                      <p>A confirmation lasts <input type="number" inputMode="numeric" min={0} max={3650} value={cf.days} onChange={e => setCf(c => ({ ...c, days: Number(e.target.value) }))} className="w-12 !min-h-0 h-6 rounded border border-gray-300 px-1 text-center text-[12px]" /> days, then the item comes back to be checked (0 = it never expires).</p>
                      <p>Show at most <input type="number" inputMode="numeric" min={0} max={1000} value={cf.perDay} onChange={e => setCf(c => ({ ...c, perDay: Number(e.target.value) }))} className="w-12 !min-h-0 h-6 rounded border border-gray-300 px-1 text-center text-[12px]" /> items a day (0 = no limit), the oldest confirmation first.</p>
                      <p className="text-[11px] text-gray-500">{i.fix.noFix ? 'It shows in Tasks & Rules as "' + i.fix.label + ' right", with a ✔ on each item.' : 'This is the "' + i.fix.label.split(' ')[0] + ' right" check in Tasks & Rules.'}</p>
                    </div>
                  </td>
                </tr>}
              </tbody>
            </table>
      <div className="flex items-center gap-2 border-t border-gray-200 p-2">
        <button type="button" disabled={busy} onClick={() => void save()} className="flex-1 rounded-xl bg-[#14213D] py-1.5 text-[12px] font-bold text-white disabled:opacity-50">Save column settings</button>
        {saved && <span className="text-[12px] font-bold text-green-700">✓ Saved</span>}
      </div>
    </div>
  )
}

export default function ColumnSettings() {
  const [col, setCol] = useState<string | null>(null), [i, setI] = useState<Info | null>(null), [on, setOn] = useState(false), [who, setWho] = useState<string[]>([]), [pts, setPts] = useState<number | null>(null), [cf, setCf] = useState<Conf>({ on: false, days: 0, perDay: 0 }), [busy, setBusy] = useState(false), [bad, setBad] = useState(false)
  useEffect(() => {
    const f = (e: Event) => setTimeout(() => {   // a list that can show the column's task opens it in the task card instead (it cancels the event)
      if (e.defaultPrevented) return
      const c = String((e as CustomEvent).detail?.col ?? ''); if (!c) return
      setCol(c); setI(null); setBad(false)
      fetch(`/api/column-fixes?col=${encodeURIComponent(c)}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const v = (j?.data ?? j) as Info | null; if (v?.fix) { setI(v); setOn(v.on); setWho(v.who); setPts(v.points); if (v.confirm) setCf(v.confirm) } else setBad(true) }).catch(() => setBad(true))
    }, 0)
    window.addEventListener('open-column-settings', f); return () => window.removeEventListener('open-column-settings', f)
  }, [])
  if (!col) return null
  const save = async () => {
    setBusy(true)
    const r = await fetch('/api/column-fixes', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ col, ...(i?.fix.noFix ? {} : { on, who }), ...(i?.lawId && pts != null ? { points: pts } : {}), ...(i?.fix.confirm ? { confirm: cf } : {}) }) }).catch(() => null)
    setBusy(false)
    if (!r || !r.ok) { const j = await r?.json().catch(() => null); window.alert(j?.error ?? 'Could not save.'); return }
    window.dispatchEvent(new CustomEvent('column-fixes-saved')); setCol(null)
  }
  return (
    <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={() => setCol(null)}>
      <div role="dialog" aria-label="Column settings" className="mx-auto flex max-h-[88vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="border-b border-gray-200 px-2 py-1">
          <p className="text-sm font-bold">{i ? i.fix.label : 'Column'}: settings</p>
          <p className="text-[11px] text-gray-500">The To fix task behind this column. The same for everyone.</p>
        </div>
        {bad ? <p className="p-4 text-sm text-gray-600">This column has no settings yet.</p> : !i ? <p className="p-4 text-sm text-gray-500">Loading…</p> : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {!i.fix.noFix && <>
            <div className="border-b border-gray-100 px-2 py-1">
              <label className="flex items-center gap-2 text-[12px] font-bold text-gray-900"><input type="checkbox" checked={on} onChange={() => setOn(v => !v)} />{i.fix.generic ? 'Empty values are a To fix task' : 'This is a To fix task'}</label>
              <p className="mt-1 text-[11px] text-gray-700">{i.fix.what}{i.fix.generic ? ' Off until you switch it on; then it shows in Tasks & Rules as a fix task named "' + i.fix.label + ' empty".' : ''}</p>
            </div>
            <div className={`border-b border-gray-100 px-2 py-1 ${on ? '' : 'opacity-40'}`}>
              <p className="text-[12px] font-bold text-gray-900">Who it belongs to</p>
              <div className="mt-0.5 flex flex-wrap gap-1">{POS.map(([k, l]) => <label key={k} className={`flex items-center gap-1 rounded-full border px-2 py-0 text-[11px] leading-5 ${who.includes(k) ? 'border-green-700 bg-green-50 font-bold text-green-900' : 'border-gray-300 text-gray-700'}`}><input type="checkbox" className="h-4 w-4" checked={who.includes(k)} onChange={() => setWho(w => (w.includes(k) ? w.filter(x => x !== k) : [...w, k]))} />{l}</label>)}</div>
              <p className="text-[10px] text-gray-500">One position owns the whole task. Two or more, or All staff, share it.</p>
            </div>
            <div className={`border-b border-gray-100 px-2 py-1 ${on ? '' : 'opacity-40'}`}>
              <p className="text-[12px] font-bold text-gray-900">Points</p>
              {i.lawId && pts != null
                ? <p className="mt-1 text-[11px] text-gray-700"><input type="number" inputMode="numeric" min={0} max={20} value={pts} onChange={e => setPts(Number(e.target.value))} className="w-12 !min-h-0 h-6 rounded border border-gray-300 px-1 text-center text-[12px]" /> point{pts === 1 ? '' : 's'} when it is not fixed (0 = no penalty)</p>
                : <p className="mt-1 text-[10px] text-gray-500">{i.fix.generic ? 'This general case has no rule behind it yet, so it carries no points. Add a rule for it in Rules and tasks when you want points.' : 'No rule is on file for this one, so there are no points to set.'}</p>}
            </div>
            </>}
            {i.fix.confirm && <div className="border-b border-gray-100 px-2 py-1">
              {i.fix.noFix
                ? <label className="flex items-center gap-2 text-[12px] font-bold text-gray-900"><input type="checkbox" checked={cf.on} onChange={() => setCf(c => ({ ...c, on: !c.on }))} />Check from time to time that every {i.fix.label.toLowerCase()} is right</label>
                : <p className="text-[12px] font-bold text-gray-900">Check that it is still right</p>}
              <div className={`mt-1 space-y-1 text-[11px] text-gray-700 ${i.fix.noFix && !cf.on ? 'opacity-40' : ''}`}>
                <p>A confirmation lasts <input type="number" inputMode="numeric" min={0} max={3650} value={cf.days} onChange={e => setCf(c => ({ ...c, days: Number(e.target.value) }))} className="w-12 !min-h-0 h-6 rounded border border-gray-300 px-1 text-center text-[12px]" /> days, then the item comes back to be checked (0 = it never expires).</p>
                <p>Show at most <input type="number" inputMode="numeric" min={0} max={1000} value={cf.perDay} onChange={e => setCf(c => ({ ...c, perDay: Number(e.target.value) }))} className="w-12 !min-h-0 h-6 rounded border border-gray-300 px-1 text-center text-[12px]" /> items a day (0 = no limit), the oldest confirmation first.</p>
                <p className="text-[11px] text-gray-500">{i.fix.noFix ? 'It shows in Tasks & Rules as "' + i.fix.label + ' right", with a ✔ on each item.' : 'This is the "' + i.fix.label.split(' ')[0] + ' right" check in Tasks & Rules.'}</p>
              </div>
            </div>}
          </div>
        )}
        <div className="flex gap-2 border-t border-gray-200 p-3">
          <button type="button" disabled={busy || !i} onClick={() => void save()} className="flex-1 rounded-xl bg-[#14213D] py-1.5 text-[12px] font-bold text-white disabled:opacity-50">Save</button>
          <button type="button" onClick={() => setCol(null)} className="rounded-xl bg-gray-100 px-4 py-1.5 text-[12px] font-bold text-gray-700">Cancel</button>
        </div>
      </div>
    </div>
  )
}
