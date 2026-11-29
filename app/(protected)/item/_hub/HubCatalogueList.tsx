'use client'
import { useMemo, useState } from 'react'
import { formatACP } from '@/lib/fmtNumber'
import { useFeatures } from '@/lib/useFeatures'
import CustomerBox from '../_components/CustomerBox'
import { formatPrice, itemAttentionFlags } from './hubShared'
import type { HubCtx } from './useHubState'

// List view of the Live items: one row per item under shared column headers, for reviewing and fixing flags.
// Each row also has the same Qty / Price / Who? boxes and green tick as a tile, so selling works here too.
// Tapping a row opens the item sheet; tapping a flagged cell goes straight to where it is fixed
// (Count tab for a due count, Ledger tab for losses and cost problems).
type SortKey = 'name' | 'soh' | 'acp' | 'sp' | 'days' | 'loss'
type Row = {
  item: HubCtx['liveSortedCatalogueItems'][number]
  soh: number; acp: number; sp: number; days: number | null; overdue: boolean; due: boolean; loss: number
  flags: string[]
}

export default function HubCatalogueList({ h }: { h: HubCtx }) {
  const { liveSortedCatalogueItems, liveCountStatus, liveLossByItemId, liveDuplicateItemIds, liveUnlinkedNamedIds, liveServiceViolationIdSet, liveNetGainByItemId, liveEmptyRowCountByItemId,
    liveSoldBelowCostDatesByItemId, liveVcpJumpDatesByItemId, liveGmcTargetStock, liveGmcOpenOverage, liveLowConfidenceAliasIds, livePrezohoNotesIds, openEditGridItem, setLiveGridEditStartTab,
    liveInlineQtyByItemId, setLiveInlineQtyByItemId, liveInlinePriceByItemId, setLiveInlinePriceByItemId, liveInlineCIDByItemId, setLiveInlineCIDByItemId, liveLabelByKey, setLiveLabelByKey,
    justTappedItemIds, session, custNameRef, miOn, setRegisterFor, liveSaving, recordInlineTap } = h
  const features = useFeatures()
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null)
  const [shown, setShown] = useState(80)

  const rows: Row[] = useMemo(() => liveSortedCatalogueItems.map(item => {
    const st = liveCountStatus.get(item.id)
    const lg = liveLossByItemId.get(item.id)
    const flags = itemAttentionFlags(item, liveDuplicateItemIds, liveUnlinkedNamedIds, liveServiceViolationIdSet, liveNetGainByItemId, liveEmptyRowCountByItemId, liveSoldBelowCostDatesByItemId, liveVcpJumpDatesByItemId, liveGmcTargetStock, liveGmcOpenOverage, liveLowConfidenceAliasIds, livePrezohoNotesIds).map(f => f.label)
    return {
      item, soh: Number(item.soh) || 0, acp: parseFloat(String(item.acp_price ?? item.cost_price)) || 0, sp: parseFloat(String(item.selling_price)) || 0,
      days: st?.days_overdue ?? null, overdue: st?.level === 'overdue', due: !!st, loss: lg && lg.lgAmt > 0.005 ? lg.lgAmt : 0, flags,
    }
  }), [liveSortedCatalogueItems, liveCountStatus, liveLossByItemId, liveDuplicateItemIds, liveUnlinkedNamedIds, liveServiceViolationIdSet, liveNetGainByItemId, liveEmptyRowCountByItemId, liveSoldBelowCostDatesByItemId, liveVcpJumpDatesByItemId, liveGmcTargetStock, liveGmcOpenOverage, liveLowConfidenceAliasIds, livePrezohoNotesIds])

  const has = (r: Row, s: string) => r.flags.some(f => f.includes(s))
  const FILTERS: { key: string; label: string; test: (r: Row) => boolean }[] = [
    { key: 'due', label: 'Count due', test: r => r.due },
    { key: 'loss', label: 'Net loss', test: r => r.loss > 0 },
    { key: 'cost', label: 'Cost ≥ price', test: r => has(r, 'ACP > SP') },
    { key: 'neg', label: 'Negative stock', test: r => has(r, 'NEGATIVE STOCK') },
    { key: 'below', label: 'Sold below cost', test: r => has(r, 'SOLD BELOW COST') },
    { key: 'vcp', label: 'VCP jump', test: r => has(r, 'VCP JUMP') },
    { key: 'review', label: 'Needs review', test: r => has(r, 'NEEDS REVIEW') },
    { key: 'any', label: 'Any flag', test: r => r.flags.length > 0 },
  ]
  const active = FILTERS.find(f => f.key === filter)
  const visible = useMemo(() => {
    let list = active ? rows.filter(active.test) : rows
    if (sort) {
      const v = (r: Row): number | string => sort.key === 'name' ? r.item.name.toLowerCase() : sort.key === 'soh' ? r.soh : sort.key === 'acp' ? r.acp : sort.key === 'sp' ? r.sp : sort.key === 'days' ? (r.days ?? -1) : r.loss
      list = [...list].sort((a, b) => { const x = v(a), y = v(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir })
    }
    return list
  }, [rows, active, sort])

  const head = (key: SortKey, label: string, cls: string) => (
    <button type="button" onClick={() => setSort(s => s?.key === key ? (s.dir === -1 ? { key, dir: 1 } : null) : { key, dir: key === 'name' ? 1 : -1 })}
      className={`${cls} text-[11px] font-bold uppercase tracking-tight ${sort?.key === key ? 'text-blue-700' : 'text-gray-500'}`}>
      {label}{sort?.key === key ? (sort.dir === -1 ? '▼' : '▲') : ''}
    </button>
  )
  const open = (id: number, tab: 'stock' | 'count' | 'overview') => (e: React.MouseEvent) => { e.stopPropagation(); setLiveGridEditStartTab(tab); openEditGridItem(id) }
  const COLS = 'grid grid-cols-[minmax(0,1fr)_38px_40px_40px_40px_58px] items-center gap-x-1.5 px-2'

  return (
    <div className="col-span-2 sm:col-span-3 md:col-span-6 bg-white">
      <div className="sticky top-0 z-10 border-b border-gray-200 bg-white px-2 py-1.5">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Filter items">
          <button type="button" onClick={() => setFilter('all')} className={`shrink-0 rounded-full border px-2.5 py-1 text-[12px] font-semibold ${filter === 'all' ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>All {rows.length}</button>
          {FILTERS.map(f => {
            const n = rows.filter(f.test).length
            if (n === 0 && filter !== f.key) return null
            return <button key={f.key} type="button" onClick={() => setFilter(filter === f.key ? 'all' : f.key)} className={`shrink-0 rounded-full border px-2.5 py-1 text-[12px] font-semibold ${filter === f.key ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>{f.label} {n}</button>
          })}
        </div>
      </div>
      <div className={`${COLS} sticky top-[41px] z-10 border-b border-gray-200 bg-gray-50 py-1`}>
        {head('name', 'Item', 'text-left')}{head('soh', 'Stk', 'text-right')}{head('acp', 'ACP', 'text-right')}{head('sp', 'SP', 'text-right')}{head('days', 'Cnt', 'text-right')}{head('loss', 'Loss ₵', 'text-right')}
      </div>
      {visible.slice(0, shown).map(r => {
        const item = r.item
        const canSell = item.product_type === 'service' || r.soh > 0
        const box = 'min-w-0 rounded-md border border-gray-300 bg-white px-1 py-0.5 flex items-center gap-0.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-200'
        const inp = 'w-full min-w-0 text-[13px] font-semibold text-gray-900 outline-none bg-transparent disabled:opacity-50 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none'
        return (
        <div key={item.id} className={`border-b border-gray-100 ${r.overdue ? 'border-l-4 border-l-red-500' : r.due ? 'border-l-4 border-l-amber-400' : r.flags.length ? 'border-l-4 border-l-orange-400' : ''}`}>
          <div onClick={open(item.id, 'overview')} className={`${COLS} min-h-[36px] cursor-pointer py-1 text-[12px] tabular-nums active:bg-gray-100`}>
            <span className={`min-w-0 truncate font-semibold ${item.product_type !== 'service' && r.soh === 0 ? 'text-gray-400 line-through' : 'text-blue-700'}`}>{item.name}{r.flags.length > 0 && <span className="ml-1 text-orange-600" title={r.flags.join(', ')}>⚠{r.flags.length > 1 ? r.flags.length : ''}</span>}</span>
            <span className={`text-right ${r.soh < 0 ? 'font-bold text-red-600' : 'text-gray-700'}`}>{item.product_type === 'service' ? '—' : Math.ceil(r.soh)}</span>
            <span className={`text-right ${has(r, 'ACP > SP') ? 'font-bold text-orange-600' : 'text-green-700'}`}>{item.product_type === 'service' ? '—' : <button type="button" onClick={has(r, 'ACP > SP') ? open(item.id, 'stock') : undefined}>{formatACP(item.acp_price ?? item.cost_price)}</button>}</span>
            <span className="text-right text-blue-700">{formatPrice(item.selling_price)}</span>
            <span className="text-right">{r.due ? <button type="button" onClick={open(item.id, 'count')} className={`font-extrabold ${r.overdue ? 'text-red-600' : 'text-amber-600'}`}>⏱{r.days != null && r.days > 0 ? `${r.days}d` : 'now'}</button> : <span className="text-gray-300">—</span>}</span>
            <span className="text-right">{r.loss > 0 ? <button type="button" onClick={open(item.id, 'stock')} className="font-bold text-red-600">▼{Math.round(r.loss).toLocaleString('en-GH')}</button> : <span className="text-gray-300">—</span>}</span>
          </div>
          {canSell && (
            <div className="flex items-center gap-1 px-2 pb-1.5" onClick={e => e.stopPropagation()}>
              <label className={`${box} flex-[0.8]`}>
                <input type="number" inputMode="decimal" placeholder="Qty" disabled={!session}
                  value={liveInlineQtyByItemId[item.id] ?? '1'}
                  onChange={e => setLiveInlineQtyByItemId(prev => ({ ...prev, [item.id]: e.target.value }))}
                  onKeyDown={e => { if (e.key === 'Enter') recordInlineTap(item) }}
                  onFocus={e => { const el = e.currentTarget; setTimeout(() => el.select(), 0) }}
                  className={inp} />
              </label>
              <label className={`${box} flex-[1.8]`}>
                <span className="text-[12px] text-gray-400">₵</span>
                <input type="number" inputMode="decimal" disabled={!session}
                  value={liveInlinePriceByItemId[item.id] ?? formatPrice(item.selling_price)}
                  onChange={e => setLiveInlinePriceByItemId(prev => ({ ...prev, [item.id]: e.target.value }))}
                  onKeyDown={e => { if (e.key === 'Enter') recordInlineTap(item) }}
                  onFocus={e => { const el = e.currentTarget; setTimeout(() => el.select(), 0) }}
                  className={inp} />
              </label>
              {!miOn && features.live_who && (
                <label className={`${box} flex-[1.4]`}>
                  <CustomerBox disabled={!session} value={liveInlineCIDByItemId[item.id] ?? ''}
                    onChange={v => setLiveInlineCIDByItemId(prev => ({ ...prev, [item.id]: v }))}
                    onName={n => { custNameRef.current = n }}
                    label={liveLabelByKey[String(item.id)] ?? ''}
                    onLabel={l => setLiveLabelByKey(prev => ({ ...prev, [String(item.id)]: l ?? '' }))}
                    onRegister={(phone, done) => setRegisterFor({ phone, done })}
                    onEnter={() => recordInlineTap(item)} placeholder="Who?"
                    className="w-full min-w-0 text-[13px] font-semibold text-gray-900 outline-none bg-transparent disabled:opacity-50" />
                </label>
              )}
              <button type="button" disabled={liveSaving || !session} onClick={() => recordInlineTap(item)} aria-label={`Record sale for ${item.name}`}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[14px] font-bold text-white disabled:opacity-50 ${justTappedItemIds.has(item.id) ? 'bg-green-900 ring-2 ring-green-300' : 'bg-green-600 hover:bg-green-700'}`}>✓</button>
            </div>
          )}
        </div>
        )
      })}
      {visible.length === 0 && <p className="py-6 text-center text-sm text-gray-400">No items match this filter.</p>}
      {shown < visible.length && <button type="button" onClick={() => setShown(n => n + 80)} className="w-full py-3 text-sm font-semibold text-blue-600">Show more ({visible.length - shown} left)</button>}
    </div>
  )
}
