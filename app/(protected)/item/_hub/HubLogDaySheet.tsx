'use client'
import DayCashCell from '../_components/DayCashCell'
import { DayMoney, WeekHeader } from '../_components/DayMoney'
import LogDayPhotos from '../_components/LogDayPhotos'
import MoneyText from '@/components/MoneyText'
import type { Tap } from './hubShared'
import type { HubCtx } from './useHubState'

// One day of the Sales Log as a sheet: its sales and profit, the cash counted, the photos, the bank confirmation, and Edit. Opened from a row of the Days list.
export default function HubLogDaySheet({ h, date, onClose, onShowSales }: { h: HubCtx; date: string; onClose: () => void; onShowSales: (date: string) => void }) {
  const entry = h.logDays.find(([d]) => d === date)
  const logDay = entry?.[1]
  const dateTaps = (logDay?.taps ?? []).filter((t): t is Tap => t != null)
  const recTotal = (logDay?.lines ?? []).reduce((s, l) => s + Number(l.item_total ?? 0), 0)
  const recProfit = (logDay?.lines ?? []).reduce((s, l) => { const cp = l.item_id ? h.liveCostPriceByItemId.get(l.item_id) : undefined; return s + (cp !== undefined && l.quantity != null ? Number(l.item_total ?? 0) - cp * Number(l.quantity) : 0) }, 0)
  const live = dateTaps.filter(t => !t.undone)
  const dateTotal = live.reduce((s, t) => s + Number(t.price) * t.quantity, 0) + recTotal + h.jobMoneyOn(date)
  const dateProfit = live.reduce((s, t) => s + (Number(t.price) - (h.liveCostPriceByItemId.get(t.item_id) ?? 0)) * t.quantity, 0) + recProfit
  const wicRec = logDay?.receipts.find(r => !r.is_gmc) ?? null
  const wic = dateTaps.filter(t => !t.is_gmc)
  const rid = wicRec?.id ?? wic.find(t => t.receipt_id)?.receipt_id ?? null
  const ccRaw = wicRec ? wicRec.cash_counted : wic.find(t => t.receipt_id === rid)?.receipt_cash_counted
  const cc = ccRaw === null || ccRaw === undefined || ccRaw === '' ? null : Number(ccRaw)
  const rtRaw = wicRec ? wicRec.total : wic.find(t => t.receipt_id === rid)?.receipt_total
  const wicTotal = rtRaw !== null && rtRaw !== undefined && rtRaw !== '' ? Number(rtRaw) : wic.filter(t => !t.undone).reduce((s, t) => s + Number(t.price) * t.quantity, 0)
  const title = new Date(date + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={onClose}>
      <div className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="mb-2 flex items-start justify-between gap-2">
          <p className="text-[16px] font-bold text-green-800">{title}</p>
          <button type="button" onClick={onClose} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
        </div>
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px]">
          <span className="text-gray-600">Sales <b className="text-[15px] text-gray-900"><MoneyText v={dateTotal} /></b></span>
          <span className="text-gray-600">Profit <b className={dateProfit < 0 ? 'text-red-600' : 'text-green-700'}><MoneyText v={dateProfit} /></b></span>
        </div>
        <div className="mb-2 rounded-xl bg-green-50 p-2">
          <p className="mb-1 text-[11px] font-bold uppercase text-green-800">Cash counted and photos</p>
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <DayCashCell receiptId={rid} cashCounted={cc} salesTotal={wicTotal}
              onSaved={(v, total) => {
                h.setLiveTaps(prev => prev.map(t => t.receipt_id === rid ? { ...t, receipt_cash_counted: v, ...(total !== null ? { receipt_total: total } : {}) } : t))
                h.setLogRecs(p => p ? { ...p, receipts: p.receipts.map(r => r.id === rid ? { ...r, cash_counted: String(v), ...(total !== null ? { total: String(total) } : {}) } : r) } : p)
              }} />
            {logDay && logDay.receipts.length > 0 && <LogDayPhotos receipts={logDay.receipts} />}
          </span>
        </div>
        <div className="mb-2 rounded-xl bg-gray-50 p-2">
          <p className="mb-1 text-[11px] font-bold uppercase text-gray-600">Money and bank</p>
          <WeekHeader date={date} />
          <DayMoney date={date} className="mt-1" />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => { onShowSales(date) }} className="rounded-xl bg-gray-100 px-3 py-2.5 text-[14px] font-semibold text-blue-700">🧾 This day's sales</button>
          <button type="button" onClick={() => { h.setLiveEditingFullTapId(-1); h.setLiveEditingCurrentDate(date); onClose() }} className="rounded-xl bg-gray-100 px-3 py-2.5 text-[14px] font-semibold text-green-800">✎ Edit day</button>
        </div>
      </div>
    </div>
  )
}
