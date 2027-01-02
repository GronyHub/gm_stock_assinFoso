'use client'
import { useEffect, useState } from 'react'

// Settings > Automatic counting (15 Dec 2026): what "Automatic" means for Count every. Opened by the open-count-criteria event. The same for everyone; only the
// owner and Joe change it. The starting values are the rules the app always used.
type C = { dormantOn: boolean; dormantCounts: number; gmcOn: boolean; gmcDays: number; steadyOn: boolean; steadyCounts: number; steadyDays: number; normalDays: number; fixOn: boolean; fixOverdueDays: number }
const num = 'w-12 !min-h-0 h-6 rounded border border-gray-300 px-1 text-center text-[12px]'

// The same settings as the dialog, as a panel inside the To count task card (15 Dec 2026): Automatic, the To fix switch and days, and who. Points, the weekly number and
// the clock-in rule are the task editor's own parts of that card, so they are not repeated here.
export function CountPanel() {
  const [c, setC] = useState<C | null>(null), [who, setWho] = useState<string[]>([]), [busy, setBusy] = useState(false), [saved, setSaved] = useState(false)
  useEffect(() => { fetch('/api/count-criteria', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const v = j?.data ?? j; if (v?.criteria) { setC(v.criteria); setWho(v.fix?.who ?? []) } }).catch(() => {}) }, [])
  if (!c) return <p className="p-3 text-sm text-gray-500">Loading…</p>
  const set = (p: Partial<C>) => setC(v => (v ? { ...v, ...p } : v))
  const save = async () => {
    setBusy(true)
    const r = await fetch('/api/count-criteria', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ criteria: c, fixWho: who }) }).catch(() => null)
    setBusy(false)
    if (!r || !r.ok) { const j = await r?.json().catch(() => null); window.alert(j?.error ?? 'Could not save.'); return }
    window.dispatchEvent(new CustomEvent('count-criteria-saved')); setSaved(true); setTimeout(() => setSaved(false), 2500)
  }
  const N = (k: keyof C, min: number, max: number) => <input type="number" inputMode="numeric" min={min} max={max} value={Number(c[k] ?? 0)} onChange={e => set({ [k]: Number(e.target.value) } as Partial<C>)} className={num} />
  const Row = ({ on, onFlip, title, children }: { on: boolean; onFlip: () => void; title: string; children: React.ReactNode }) => (
    <div className="border-b border-gray-100 px-2 py-1">
      <label className="flex items-center gap-2 text-[12px] font-bold text-gray-900"><input type="checkbox" checked={on} onChange={onFlip} />{title}</label>
      <div className={`mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-gray-700 ${on ? '' : 'opacity-40'}`}>{children}</div>
    </div>
  )
  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white text-gray-900">
      <p className="border-b border-gray-200 bg-gray-50 px-2 py-0.5 text-[12px] font-bold">Count every column: settings <span className="font-normal text-gray-500">(the same for everyone)</span></p>
      <table className="w-full border-collapse text-[12px]">
        <colgroup><col style={{ width: '36%' }} /><col /></colgroup>
        <tbody className="divide-y divide-gray-100">
          <tr><td colSpan={2} className="bg-gray-50 px-2 py-1 text-[11px] font-bold text-gray-700">Automatic: how often an item left on Automatic is counted</td></tr>
          <tr className={c.dormantOn ? '' : 'opacity-40'}>
            <th className="px-2 py-1 text-left align-top font-bold text-gray-900"><label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5" checked={c.dormantOn} onChange={() => set({ dormantOn: !c.dormantOn })} />Dormant items leave the count lists</label></th>
            <td className="px-2 py-1 text-[11px] text-gray-700">When the last {N('dormantCounts', 1, 10)} counts were all zero and nothing was bought since.</td>
          </tr>
          <tr className={c.gmcOn ? '' : 'opacity-40'}>
            <th className="px-2 py-1 text-left align-top font-bold text-gray-900"><label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5" checked={c.gmcOn} onChange={() => set({ gmcOn: !c.gmcOn })} />Items used in the shop (GMC)</label></th>
            <td className="px-2 py-1 text-[11px] text-gray-700">Counted every {N('gmcDays', 1, 365)} days.</td>
          </tr>
          <tr className={c.steadyOn ? '' : 'opacity-40'}>
            <th className="px-2 py-1 text-left align-top font-bold text-gray-900"><label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5" checked={c.steadyOn} onChange={() => set({ steadyOn: !c.steadyOn })} />Steady items are counted less often</label></th>
            <td className="px-2 py-1 text-[11px] text-gray-700">When the last {N('steadyCounts', 2, 10)} counts were the same number and nothing was bought since, count every {N('steadyDays', 1, 365)} days.</td>
          </tr>
          <tr>
            <th className="px-2 py-1 text-left align-top font-bold text-gray-900">Everything else</th>
            <td className="px-2 py-1 text-[11px] text-gray-700">Counted every {N('normalDays', 1, 365)} days.</td>
          </tr>
          <tr className={c.fixOn ? '' : 'opacity-40'}>
            <th className="px-2 py-1 text-left align-top font-bold text-gray-900"><label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5" checked={c.fixOn} onChange={() => set({ fixOn: !c.fixOn })} />Overdue counts are a To count task</label></th>
            <td className="px-2 py-1 text-[11px] text-gray-700">An item becomes a To count task when it is {N('fixOverdueDays', 0, 365)} days overdue (0 = as soon as it is due). Items below zero are always included.</td>
          </tr>
          <tr>
            <th className="px-2 py-1 text-left align-top font-bold text-gray-900">Who it belongs to</th>
            <td className="px-2 py-1">
              <div className="flex flex-wrap gap-1">{([['ceo', 'CEO'], ['manager', 'Manager'], ['opener', 'Opener'], ['closer', 'Closer'], ['staff', 'All staff, each their own share']] as const).map(([k, l]) => (
                <label key={k} className={`flex items-center gap-1 rounded-full border px-2 py-0 text-[11px] leading-5 ${who.includes(k) ? 'border-green-700 bg-green-50 font-bold text-green-900' : 'border-gray-300 text-gray-700'}`}><input type="checkbox" className="h-4 w-4" checked={who.includes(k)} onChange={() => setWho(w => (w.includes(k) ? w.filter(x => x !== k) : [...w, k]))} />{l}</label>))}</div>
              <p className="mt-1 text-[10px] text-gray-500">One position owns the whole task. Two or more, or All staff, share it.</p>
            </td>
          </tr>
        </tbody>
      </table>
      <div className="flex items-center gap-2 p-2"><button type="button" disabled={busy} onClick={() => void save()} className="flex-1 rounded-xl bg-[#14213D] py-1.5 text-[12px] font-bold text-white disabled:opacity-50">Save column settings</button>{saved && <span className="text-[12px] font-bold text-green-700">✓ Saved</span>}</div>
    </div>
  )
}

export default function CountCriteriaSettings() {
  const [open, setOpen] = useState(false), [c, setC] = useState<C | null>(null), [d, setD] = useState<C | null>(null), [who, setWho] = useState<string[]>([]), [pts, setPts] = useState<number | null>(null), [lawId, setLawId] = useState<number | null>(null), [target, setTarget] = useState<number | null>(null), [gate, setGate] = useState<'none' | 'missed' | 'before'>('none'), [gate0, setGate0] = useState<'none' | 'missed' | 'before'>('none'), [busy, setBusy] = useState(false)
  useEffect(() => {
    const f = (e: Event) => setTimeout(() => { if (e.defaultPrevented) return; setOpen(true); fetch('/api/count-criteria', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const v = j?.data ?? j; if (v?.criteria) { setC(v.criteria); setD(v.defaults); setWho(v.fix?.who ?? []); setPts(v.fix?.points ?? null); setLawId(v.fix?.lawId ?? null); setTarget(v.fix?.target ?? null); const id = v.fix?.lawId; if (id) void fetch('/api/catchup?all=1', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const k = j?.data ?? j; const g: 'none' | 'missed' | 'before' = (k?.laws ?? []).includes(id) ? 'missed' : k?.gates?.[String(id)] === 'before' ? 'before' : k?.gates?.[String(id)] === 'missed' ? 'missed' : 'none'; setGate(g); setGate0(g) }).catch(() => {}) } }).catch(() => {}) }, 0)
    window.addEventListener('open-count-criteria', f); return () => window.removeEventListener('open-count-criteria', f)
  }, [])
  if (!open) return null
  const set = (p: Partial<C>) => setC(v => (v ? { ...v, ...p } : v))
  const save = async (reset: boolean) => {
    setBusy(true)
    const r = await fetch('/api/count-criteria', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reset ? { reset: true } : { criteria: c, fixWho: who, ...(lawId && pts != null ? { fixPoints: pts } : {}) }) }).catch(() => null)
    setBusy(false)
    if (!r || !r.ok) { const j = await r?.json().catch(() => null); window.alert(j?.error ?? 'Could not save.'); return }
    window.dispatchEvent(new CustomEvent('count-criteria-saved'))
    setOpen(false)
  }
  const N = (k: keyof C, min: number, max: number) => <input type="number" inputMode="numeric" min={min} max={max} value={Number(c?.[k] ?? 0)} onChange={e => set({ [k]: Number(e.target.value) } as Partial<C>)} className={num} />
  const Row = ({ on, onFlip, title, children }: { on: boolean; onFlip: () => void; title: string; children: React.ReactNode }) => (
    <div className="border-b border-gray-100 px-2 py-1">
      <label className="flex items-center gap-2 text-[12px] font-bold text-gray-900"><input type="checkbox" checked={on} onChange={onFlip} />{title}</label>
      <div className={`mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-gray-700 ${on ? '' : 'opacity-40'}`}>{children}</div>
    </div>
  )
  return (
    <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={() => setOpen(false)}>
      <div role="dialog" aria-label="Automatic counting" className="mx-auto flex max-h-[88vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="border-b border-gray-200 px-2 py-1">
          <p className="text-sm font-bold">Automatic counting</p>
          <p className="text-[11px] text-gray-500">How the app decides how often to count an item left on Automatic. An item with its own Count every number is not affected. Same for everyone.</p>
        </div>
        {!c ? <p className="p-4 text-sm text-gray-500">Loading…</p> : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <table className="w-full border-collapse text-[12px]">
              <colgroup><col style={{ width: '36%' }} /><col /></colgroup>
              <tbody className="divide-y divide-gray-100">
                <tr>
                  <td colSpan={2} className="bg-gray-50 px-2 py-1 text-[11px] font-bold text-gray-700">Automatic: how often an item left on Automatic is counted</td>
                </tr>
                <tr className={c.dormantOn ? '' : 'opacity-40'}>
                  <th className="px-2 py-1 text-left align-top font-bold text-gray-900"><label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5" checked={c.dormantOn} onChange={() => set({ dormantOn: !c.dormantOn })} />Dormant items leave the count lists</label></th>
                  <td className="px-2 py-1 text-[11px] text-gray-700">When the last {N('dormantCounts', 1, 10)} counts were all zero and nothing was bought since.</td>
                </tr>
                <tr className={c.gmcOn ? '' : 'opacity-40'}>
                  <th className="px-2 py-1 text-left align-top font-bold text-gray-900"><label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5" checked={c.gmcOn} onChange={() => set({ gmcOn: !c.gmcOn })} />Items used in the shop (GMC)</label></th>
                  <td className="px-2 py-1 text-[11px] text-gray-700">Items taken for the shop&apos;s own use are counted every {N('gmcDays', 1, 365)} days.</td>
                </tr>
                <tr className={c.steadyOn ? '' : 'opacity-40'}>
                  <th className="px-2 py-1 text-left align-top font-bold text-gray-900"><label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5" checked={c.steadyOn} onChange={() => set({ steadyOn: !c.steadyOn })} />Steady items are counted less often</label></th>
                  <td className="px-2 py-1 text-[11px] text-gray-700">When the last {N('steadyCounts', 2, 10)} counts were the same number and nothing was bought since, count every {N('steadyDays', 1, 365)} days.</td>
                </tr>
                <tr>
                  <th className="px-2 py-1 text-left align-top font-bold text-gray-900">Everything else</th>
                  <td className="px-2 py-1 text-[11px] text-gray-700">Counted every {N('normalDays', 1, 365)} days.</td>
                </tr>
                <tr>
                  <td colSpan={2} className="bg-amber-50/50 px-2 py-1 text-[11px] font-extrabold uppercase tracking-wide text-amber-900">To fix</td>
                </tr>
                <tr className={c.fixOn ? '' : 'opacity-40'}>
                  <th className="px-2 py-1 text-left align-top font-bold text-gray-900"><label className="flex items-start gap-2"><input type="checkbox" className="mt-0.5" checked={c.fixOn} onChange={() => set({ fixOn: !c.fixOn })} />Overdue counts are a To count task</label></th>
                  <td className="px-2 py-1 text-[11px] text-gray-700">An item becomes a To count task when it is {N('fixOverdueDays', 0, 365)} days overdue (0 = as soon as it is due). Items below zero are always included.</td>
                </tr>
                <tr>
                  <th className="px-2 py-1 text-left align-top font-bold text-gray-900">Who it belongs to</th>
                  <td className="px-2 py-1">
                    <div className="flex flex-wrap gap-1">{([['ceo', 'CEO'], ['manager', 'Manager'], ['opener', 'Opener'], ['closer', 'Closer'], ['staff', 'All staff, each their own share']] as const).map(([k, l]) => (
                      <label key={k} className={`flex items-center gap-1 rounded-full border px-2 py-0 text-[11px] leading-5 ${who.includes(k) ? 'border-green-700 bg-green-50 font-bold text-green-900' : 'border-gray-300 text-gray-700'}`}><input type="checkbox" className="h-4 w-4" checked={who.includes(k)} onChange={() => setWho(w => (w.includes(k) ? w.filter(x => x !== k) : [...w, k]))} />{l}</label>))}</div>
                    <p className="mt-1 text-[10px] text-gray-500">One position owns the whole task. Two or more, or All staff, share it.</p>
                  </td>
                </tr>
                <tr>
                  <th className="px-2 py-1 text-left align-top font-bold text-gray-900">Points if the weekly count is missed</th>
                  <td className="px-2 py-1">
                    {lawId && pts != null ? <p className="text-[11px] text-gray-700"><input type="number" inputMode="numeric" min={0} max={20} value={pts} onChange={e => setPts(Number(e.target.value))} className={num} /> point{pts === 1 ? '' : 's'} (0 = no penalty)</p> : <p className="text-[10px] text-gray-500">No weekly count task is linked to To count yet, so there are no points to set.</p>}
                  </td>
                </tr>
                {lawId && <tr>
                  <th className="px-2 py-1 text-left align-top font-bold text-gray-900">Weekly count and the clock-in</th>
                  <td className="px-2 py-1">
                    <p className="text-[11px] text-gray-700">Every staff member counts at least <input type="number" inputMode="numeric" min={1} max={10000} value={target ?? 0} onChange={e => setTarget(Number(e.target.value))} className={num} /> items a week.</p>
                    <label className="mt-2 block text-[12px] font-semibold text-gray-700">If it is not done: the clock-in</label>
                    <select value={gate} onChange={e => setGate(e.target.value as 'none' | 'missed' | 'before')} className="mt-0.5 w-full rounded-lg border border-gray-300 px-2 py-1.5 text-[14px]"><option value="none">Nothing happens to the clock-in</option><option value="missed">Missed it: no clock-in until it is done</option><option value="before">Must be done before clocking in</option></select>
                    <p className="mt-1 text-[10px] text-gray-500">The catch-up master switch (Someone who has not caught up cannot clock in) is on the To count task card, under ⓘ.</p>
                  </td>
                </tr>}
                <tr>
                  <td colSpan={2} className="px-2 py-1 text-[11px] text-gray-500">Starting values: dormant after {d?.dormantCounts} zero counts, shop use every {d?.gmcDays} days, steady after {d?.steadyCounts} equal counts then every {d?.steadyDays} days, everything else every {d?.normalDays} days; To count on, as soon as due. The Daily items (the opening count) are set on each item, not here.</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <div className="flex gap-2 border-t border-gray-200 p-3">
          <button type="button" disabled={busy || !c} onClick={() => void save(false)} className="flex-1 rounded-xl bg-[#14213D] py-1.5 text-[12px] font-bold text-white disabled:opacity-50">Save</button>
          <button type="button" disabled={busy} onClick={() => { if (window.confirm('Go back to the starting values for Automatic and To fix days? Who and points stay as they are.')) void save(true) }} className="rounded-xl bg-amber-50 px-2 py-1 text-sm font-bold text-amber-900">Reset</button>
          <button type="button" onClick={() => setOpen(false)} className="rounded-xl bg-gray-100 px-4 py-1.5 text-[12px] font-bold text-gray-700">Cancel</button>
        </div>
      </div>
    </div>
  )
}
