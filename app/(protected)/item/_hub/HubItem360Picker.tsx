'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { HubCtx } from './useHubState'

// The Item 360 tab: find any item by name and open its page. (The items come from the active list, so a merged-away duplicate is never offered.)
export default function HubItem360Picker({ h, onClose }: { h: HubCtx; onClose: () => void }) {
  const [q, setQ] = useState('')
  const inp = useRef<HTMLInputElement | null>(null)
  useEffect(() => { inp.current?.focus() }, [])
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (t.length < 2) return []
    const words = t.split(/\s+/)
    return h.liveAllItems.filter(i => { const n = i.name.toLowerCase(); return words.every(w => n.includes(w)) }).slice(0, 40)
  }, [q, h.liveAllItems])
  const open = (id: number) => { onClose(); h.setLiveGridEditStartTab('overview'); void h.openEditGridItem(id) }
  return (
    <div className="fixed inset-x-0 top-[var(--toprow-h,0px)] bottom-[var(--tabs-h,56px)] z-[74] flex flex-col bg-white" role="dialog" aria-label="Item 360">
      <div className="flex items-center gap-2 border-b border-gray-200 px-3 py-2">
        <p className="text-[15px] font-extrabold text-[#14213D]">🔎 Item 360</p>
        <button type="button" onClick={onClose} className="ml-auto rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
      </div>
      <div className="px-3 py-2"><input ref={inp} value={q} onChange={e => setQ(e.target.value)} placeholder="Type an item name…" aria-label="Find an item" className="h-10 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 text-[15px] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-200" /></div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {q.trim().length < 2 && <p className="px-4 py-6 text-center text-[13px] text-gray-500">Type at least 2 letters. Tap an item to see its sales, stock, counts, price history and what is to fix.</p>}
        {q.trim().length >= 2 && hits.length === 0 && <p className="px-4 py-6 text-center text-[13px] text-gray-500">No item matches &ldquo;{q.trim()}&rdquo;.</p>}
        {hits.map(i => (
          <button key={i.id} type="button" onClick={() => open(i.id)} className="flex w-full items-center justify-between gap-2 border-b border-gray-100 px-4 py-2.5 text-left">
            <span className="min-w-0"><span className="block truncate text-[14px] font-bold text-blue-700">{i.name}</span><span className="block truncate text-[12px] text-gray-500">{i.group || 'No group'}</span></span>
            <span className="shrink-0 text-right text-[12px] text-gray-700"><span className="block">Stk {Number(i.soh) || 0}</span><span className="block">SP {Number(i.selling_price) || '—'}</span></span>
          </button>))}
      </div>
    </div>
  )
}
