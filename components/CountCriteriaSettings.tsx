'use client'
import { useEffect, useState } from 'react'

// Settings > Automatic counting (15 Dec 2026): what "Automatic" means for Count every. Opened by the open-count-criteria event. The same for everyone; only the
// owner and Joe change it. The starting values are the rules the app always used.
type C = { dormantOn: boolean; dormantCounts: number; gmcOn: boolean; gmcDays: number; steadyOn: boolean; steadyCounts: number; steadyDays: number; normalDays: number; fixOn: boolean; fixOverdueDays: number }
const num = 'w-16 rounded-lg border border-gray-300 px-2 py-1 text-center text-[14px]'

export default function CountCriteriaSettings() {
  const [open, setOpen] = useState(false), [c, setC] = useState<C | null>(null), [d, setD] = useState<C | null>(null), [busy, setBusy] = useState(false)
  useEffect(() => {
    const f = () => { setOpen(true); fetch('/api/count-criteria', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const v = j?.data ?? j; if (v?.criteria) { setC(v.criteria); setD(v.defaults) } }).catch(() => {}) }
    window.addEventListener('open-count-criteria', f); return () => window.removeEventListener('open-count-criteria', f)
  }, [])
  if (!open) return null
  const set = (p: Partial<C>) => setC(v => (v ? { ...v, ...p } : v))
  const save = async (reset: boolean) => {
    setBusy(true)
    const r = await fetch('/api/count-criteria', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(reset ? { reset: true } : { criteria: c }) }).catch(() => null)
    setBusy(false)
    if (!r || !r.ok) { const j = await r?.json().catch(() => null); window.alert(j?.error ?? 'Could not save.'); return }
    window.dispatchEvent(new CustomEvent('count-criteria-saved'))
    setOpen(false)
  }
  const N = (k: keyof C, min: number, max: number) => <input type="number" inputMode="numeric" min={min} max={max} value={Number(c?.[k] ?? 0)} onChange={e => set({ [k]: Number(e.target.value) } as Partial<C>)} className={num} />
  const Row = ({ on, onFlip, title, children }: { on: boolean; onFlip: () => void; title: string; children: React.ReactNode }) => (
    <div className="border-b border-gray-100 px-3 py-2">
      <label className="flex items-center gap-2 text-[14px] font-bold text-gray-900"><input type="checkbox" checked={on} onChange={onFlip} />{title}</label>
      <div className={`mt-1 flex flex-wrap items-center gap-1.5 text-[13px] text-gray-700 ${on ? '' : 'opacity-40'}`}>{children}</div>
    </div>
  )
  return (
    <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={() => setOpen(false)}>
      <div role="dialog" aria-label="Automatic counting" className="mx-auto flex max-h-[88vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="border-b border-gray-200 px-3 py-2">
          <p className="text-sm font-bold">Automatic counting</p>
          <p className="text-[11px] text-gray-500">How the app decides how often to count an item left on Automatic. An item with its own Count every number is not affected. Same for everyone.</p>
        </div>
        {!c ? <p className="p-4 text-sm text-gray-500">Loading…</p> : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <Row on={c.dormantOn} onFlip={() => set({ dormantOn: !c.dormantOn })} title="Dormant items leave the count lists">
              When the last {N('dormantCounts', 1, 10)} counts were all zero and nothing was bought since.
            </Row>
            <Row on={c.gmcOn} onFlip={() => set({ gmcOn: !c.gmcOn })} title="Items used in the shop (GMC)">
              Items taken for the shop's own use are counted every {N('gmcDays', 1, 365)} days.
            </Row>
            <Row on={c.steadyOn} onFlip={() => set({ steadyOn: !c.steadyOn })} title="Steady items are counted less often">
              When the last {N('steadyCounts', 2, 10)} counts were the same number and nothing was bought since, count every {N('steadyDays', 1, 365)} days.
            </Row>
            <div className="border-b border-gray-100 px-3 py-2">
              <p className="text-[14px] font-bold text-gray-900">Everything else</p>
              <p className="mt-1 text-[13px] text-gray-700">Counted every {N('normalDays', 1, 365)} days.</p>
            </div>
            <div className="border-b border-gray-100 bg-amber-50/50 px-3 py-1"><p className="text-[11px] font-extrabold uppercase tracking-wide text-amber-900">To fix</p></div>
            <Row on={c.fixOn} onFlip={() => set({ fixOn: !c.fixOn })} title="Overdue counts are a To count task">
              An item becomes a To count task when it is {N('fixOverdueDays', 0, 365)} days overdue (0 = as soon as it is due). Items below zero are always included. Points, who and the clock-in rule are on the task: tap ⓘ beside To count in Tasks &amp; Rules.
            </Row>
            <p className="px-3 py-2 text-[11px] text-gray-500">Starting values: dormant after {d?.dormantCounts} zero counts, shop use every {d?.gmcDays} days, steady after {d?.steadyCounts} equal counts then every {d?.steadyDays} days, everything else every {d?.normalDays} days; To count on, as soon as due. The Daily items (the opening count) are set on each item, not here.</p>
          </div>
        )}
        <div className="flex gap-2 border-t border-gray-200 p-3">
          <button type="button" disabled={busy || !c} onClick={() => void save(false)} className="flex-1 rounded-xl bg-[#14213D] py-2 text-sm font-bold text-white disabled:opacity-50">Save</button>
          <button type="button" disabled={busy} onClick={() => { if (window.confirm('Go back to the starting values?')) void save(true) }} className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-900">Reset</button>
          <button type="button" onClick={() => setOpen(false)} className="rounded-xl bg-gray-100 px-4 py-2 text-sm font-bold text-gray-700">Cancel</button>
        </div>
      </div>
    </div>
  )
}
