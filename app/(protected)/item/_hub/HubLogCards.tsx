'use client'
import { useEffect, useState } from 'react'
import HubLogDaysList from './HubLogDaysList'
import HubLogReceiptsList from './HubLogReceiptsList'
import HubLogDaySheet from './HubLogDaySheet'
import type { HubCtx } from './useHubState'

// The Sales Log on a phone, on the shared list engine: Days (one row per day) or Receipts (one row per sale).
// Tapping a day opens a sheet with that day's cash, photos, bank confirmation and Edit; its sales open in the Receipts list for that day.
// (The wide table is for computers; the old one-card-per-sale view was retired on 30 Nov 2026.)
export default function HubLogCards({ h }: { h: HubCtx }) {
  const [mode, setMode] = useState<'days' | 'receipts'>('days')
  const [sheetDate, setSheetDate] = useState<string | null>(null)
  const [onlyDay, setOnlyDay] = useState<string | null>(null)
  useEffect(() => { try { if (localStorage.getItem('logListMode') === 'receipts') setMode('receipts') } catch { /* ignore */ } }, [])
  const choose = (m: 'days' | 'receipts') => { setMode(m); setOnlyDay(null); try { localStorage.setItem('logListMode', m) } catch { /* ignore */ } }
  return (
    <div className="sm:hidden">
      <div className="flex items-center justify-end gap-1 border-b border-gray-100 bg-white px-3 py-1">
        <span className="mr-auto text-[11px] font-semibold text-gray-500">View</span>
        {([['days', '☰ Days'], ['receipts', '🧾 Receipts']] as const).map(([m, label]) => (
          <button key={m} type="button" onClick={() => choose(m)} className={`chip-sm rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${mode === m ? 'border-[#14213D] bg-[#14213D] text-white' : 'border-gray-300 bg-white text-gray-600'}`}>{label}</button>
        ))}
      </div>
      {mode === 'days'
        ? <HubLogDaysList h={h} onOpenDay={setSheetDate} />
        : <HubLogReceiptsList h={h} onOpenDay={setSheetDate} onlyDay={onlyDay} clearDay={() => setOnlyDay(null)} />}
      {sheetDate && <HubLogDaySheet h={h} date={sheetDate} onClose={() => setSheetDate(null)} onShowSales={d => { setSheetDate(null); setOnlyDay(d); setMode('receipts') }} />}
    </div>
  )
}
