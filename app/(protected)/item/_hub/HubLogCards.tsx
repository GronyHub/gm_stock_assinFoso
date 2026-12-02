'use client'
import { useState } from 'react'
import HubLogList from './HubLogList'
import HubLogDaySheet from './HubLogDaySheet'
import type { HubCtx } from './useHubState'

// The Sales Log on a phone, as one list on the shared engine: a row per day that expands in place to show its sales.
// Tapping a day opens a sheet with its cash, photos, bank confirmation and Edit; tapping a sale opens that sale's actions.
// (The wide table is for computers; the one-card-per-sale view, and the separate Days and Receipts lists, were retired on 30 Nov 2026.)
export default function HubLogCards({ h }: { h: HubCtx }) {
  const [sheetDate, setSheetDate] = useState<string | null>(null)
  return (
    <div className="sm:hidden">
      <HubLogList h={h} onOpenDay={setSheetDate} lens={(h.logLens as string) === 'money' ? 'cash' : h.logLens} />
      {sheetDate && <HubLogDaySheet h={h} date={sheetDate} onClose={() => setSheetDate(null)} />}
    </div>
  )
}
