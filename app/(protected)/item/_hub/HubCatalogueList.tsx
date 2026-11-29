'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { formatACP } from '@/lib/fmtNumber'
import { useFeatures } from '@/lib/useFeatures'
import CustomerBox from '../_components/CustomerBox'
import { formatPrice, itemAttentionFlags } from './hubShared'
import type { HubCtx } from './useHubState'

// List view of the Live items: one row per item under shared column headers, for reviewing and fixing flags.
// Each row also has the same Qty / Price / Who? boxes and green tick as a tile, so selling works here too.
// Tapping a row opens the item sheet; tapping a flagged cell goes straight to where it is fixed
// (Count tab for a due count, Ledger tab for losses and cost problems).
type SortKey = 'name' | 'soh' | 'acp' | 'sp' | 'days' | 'netc' | 'netq' | 'lossd' | 'gaind' | 'sold90' | 'wic' | 'gmc' | 'bl' | 'cnv' | 'vcp' | 'below' | 'empty' | 'lastsold' | 'avgmo'
type Row = {
  item: HubCtx['liveSortedCatalogueItems'][number]
  soh: number; acp: number; sp: number; days: number | null; overdue: boolean; due: boolean; loss: number
  netc: number; netq: number; lossd: number; gaind: number; sold90: number; wic: number; gmc: number; bl: number; cnv: number; vcp: number; below: number; empty: number; lastsold: number | null; avgmo: number
  flags: string[]
}

// Every figure the ledger summary shows for an item, one column each (swipe sideways; the item name stays put).
const W_NAME = 148
const W_TICK = 42
const COLS_DEF: { key: SortKey; label: string; w: number; tip: string }[] = [
  { key: 'soh', label: 'Stk', w: 42, tip: 'Stock on hand' },
  { key: 'acp', label: 'ACP', w: 46, tip: 'Adjusted cost price' },
  { key: 'sp', label: 'SP', w: 46, tip: 'Selling price' },
  { key: 'days', label: 'Cnt', w: 50, tip: 'Count due / days overdue' },
  { key: 'netc', label: 'Net ₵', w: 62, tip: 'Net loss (red) or gain (green) in cedis -- same as the ledger badge' },
  { key: 'netq', label: 'Net qty', w: 54, tip: 'Net loss (red, -) or gain (green, +) in units' },
  { key: 'lossd', label: 'Loss d', w: 50, tip: 'Number of loss days' },
  { key: 'gaind', label: 'Gain d', w: 50, tip: 'Number of gain days' },
  { key: 'sold90', label: 'Sold 90d', w: 62, tip: 'Units sold in the last 90 days from live sales -- the blue badge on the tile' },
  { key: 'wic', label: 'WIC', w: 54, tip: 'All-time units sold to customers (ledger WIC)' },
  { key: 'gmc', label: 'GMC', w: 50, tip: 'All-time units taken for internal use (ledger GMC)' },
  { key: 'bl', label: 'Bills', w: 50, tip: 'All-time units bought' },
  { key: 'cnv', label: 'CNV', w: 46, tip: 'Units converted in from another item' },
  { key: 'vcp', label: 'VCP j', w: 48, tip: 'Number of VCP jumps (20%+ cost rises)' },
  { key: 'below', label: 'Below', w: 50, tip: 'Days sold at or under cost' },
  { key: 'empty', label: 'Empty', w: 50, tip: 'Empty-data rows in the ledger' },
  { key: 'lastsold', label: 'Last sold', w: 62, tip: 'Days since the last sale (the ledger summary\'s Last sold)' },
  { key: 'avgmo', label: 'Avg/mo', w: 54, tip: 'Average units sold per month (the ledger summary\'s Avg monthly sales)' },
]

export default function HubCatalogueList({ h }: { h: HubCtx }) {
  const { liveSortedCatalogueItems, liveCountStatus, liveLossByItemId, liveDuplicateItemIds, liveUnlinkedNamedIds, liveServiceViolationIdSet, liveNetGainByItemId, liveEmptyRowCountByItemId,
    liveSoldBelowCostDatesByItemId, liveVcpJumpDatesByItemId, liveGmcTargetStock, liveGmcOpenOverage, liveLowConfidenceAliasIds, livePrezohoNotesIds, openEditGridItem, setLiveGridEditStartTab,
    liveSalesCounts, liveInlineQtyByItemId, setLiveInlineQtyByItemId, liveInlinePriceByItemId, setLiveInlinePriceByItemId, liveInlineCIDByItemId, setLiveInlineCIDByItemId, liveLabelByKey, setLiveLabelByKey,
    justTappedItemIds, session, custNameRef, miOn, setRegisterFor, liveSaving, recordInlineTap } = h
  const features = useFeatures()
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null)
  const [shown, setShown] = useState(80)
  // Last sold date and average monthly sales per item: the same cached bulk list the ledger summary reads (/api/items/sale-history).
  const [saleHist, setSaleHist] = useState<Map<number, { last: string; avg: number }>>(new Map())
  useEffect(() => {
    fetch('/api/items/sale-history').then(r => r.json())
      .then((d: { item_id: number; last_sale_date: string; avg_monthly_qty: number }[]) => setSaleHist(new Map((Array.isArray(d) ? d : []).map(x => [x.item_id, { last: x.last_sale_date, avg: Number(x.avg_monthly_qty) || 0 }]))))
      .catch(() => {})
  }, [])

  const rows: Row[] = useMemo(() => liveSortedCatalogueItems.map(item => {
    const st = liveCountStatus.get(item.id)
    const lg = liveLossByItemId.get(item.id)
    const flags = itemAttentionFlags(item, liveDuplicateItemIds, liveUnlinkedNamedIds, liveServiceViolationIdSet, liveNetGainByItemId, liveEmptyRowCountByItemId, liveSoldBelowCostDatesByItemId, liveVcpJumpDatesByItemId, liveGmcTargetStock, liveGmcOpenOverage, liveLowConfidenceAliasIds, livePrezohoNotesIds).map(f => f.label)
    return {
      item, soh: Number(item.soh) || 0, acp: parseFloat(String(item.acp_price ?? item.cost_price)) || 0, sp: parseFloat(String(item.selling_price)) || 0,
      days: st?.days_overdue ?? null, overdue: st?.level === 'overdue', due: !!st, loss: lg && lg.lgAmt > 0.005 ? lg.lgAmt : 0, flags,
      netc: lg?.lgAmt ?? 0, netq: lg?.lgQty ?? 0, lossd: lg?.lossCount ?? 0, gaind: lg?.gainCount ?? 0, sold90: liveSalesCounts.get(item.id) ?? 0,
      wic: lg?.wic ?? 0, gmc: lg?.gmc ?? 0, bl: lg?.bl ?? 0, cnv: lg?.cnv ?? 0, vcp: liveVcpJumpDatesByItemId.get(item.id)?.length ?? 0,
      below: liveSoldBelowCostDatesByItemId.get(item.id)?.length ?? 0, empty: lg?.emptyRowCount ?? 0,
      lastsold: saleHist.get(item.id)?.last ? Math.floor((Date.now() - new Date(saleHist.get(item.id)!.last.slice(0, 10) + 'T00:00:00Z').getTime()) / 86400000) : null, avgmo: saleHist.get(item.id)?.avg ?? 0,
    }
  }), [liveSortedCatalogueItems, liveCountStatus, liveLossByItemId, liveSalesCounts, saleHist, liveDuplicateItemIds, liveUnlinkedNamedIds, liveServiceViolationIdSet, liveNetGainByItemId, liveEmptyRowCountByItemId, liveSoldBelowCostDatesByItemId, liveVcpJumpDatesByItemId, liveGmcTargetStock, liveGmcOpenOverage, liveLowConfidenceAliasIds, livePrezohoNotesIds])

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
      const v = (r: Row): number | string => sort.key === 'name' ? r.item.name.toLowerCase() : sort.key === 'days' ? (r.days ?? -1) : sort.key === 'lastsold' ? (r.lastsold ?? 99999) : (r[sort.key] as number)
      list = [...list].sort((a, b) => { const x = v(a), y = v(b); return (x < y ? -1 : x > y ? 1 : 0) * sort.dir })
    }
    return list
  }, [rows, active, sort])

  const wrapEl = useRef<HTMLDivElement | null>(null)
  const hdrInner = useRef<HTMLDivElement | null>(null)
  const [wrapW, setWrapW] = useState(0)
  useEffect(() => {
    const el = wrapEl.current
    if (!el) return
    const measure = () => setWrapW(el.clientWidth)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const whoOn = !miOn && !!features.live_who
  // Sideways swiping moves one whole page at a time: page 1 is the sale boxes with the green tick, then each page holds as many
  // figure columns as fit the screen. The item name stays put on the left.
  const pageW = Math.max(200, wrapW || 360 - W_NAME)
  const statPages = useMemo(() => {
    const pages: { col: typeof COLS_DEF[number]; w: number }[][] = []
    let cur: typeof COLS_DEF[number][] = [], used = 0
    const flush = () => {
      if (cur.length === 0) return
      const sum = cur.reduce((a, c) => a + c.w, 0)
      pages.push(cur.map(c => ({ col: c, w: (c.w * pageW) / sum })))
      cur = []; used = 0
    }
    for (const c of COLS_DEF) { if (used + c.w > pageW) flush(); cur.push(c); used += c.w }
    flush()
    return pages
  }, [pageW])
  const head = (key: SortKey, label: string, w: number | null, tip?: string) => (
    <button type="button" title={tip} onClick={() => setSort(s => s?.key === key ? (s.dir === -1 ? { key, dir: 1 } : null) : { key, dir: key === 'name' ? 1 : -1 })}
      style={w ? { width: w } : undefined}
      className={`shrink-0 whitespace-nowrap px-0.5 text-[11px] font-bold uppercase tracking-tight ${key === 'name' ? 'text-left' : 'text-right'} ${sort?.key === key ? 'text-blue-700' : 'text-gray-500'}`}>
      {label}{sort?.key === key ? (sort.dir === -1 ? '▼' : '▲') : ''}
    </button>
  )
  const open = (id: number, tab: 'stock' | 'count' | 'overview') => (e: React.MouseEvent) => { e.stopPropagation(); setLiveGridEditStartTab(tab); openEditGridItem(id) }
  const f0 = (n: number) => (n === 0 ? <span className="text-gray-300">—</span> : <>{Math.round(n * 100) / 100}</>)

  const rowsOut = visible.slice(0, shown).map((r, idx) => {
            const item = r.item
            const canSell = item.product_type === 'service' || r.soh > 0
            const goods = item.product_type !== 'service'
            const box = 'min-w-0 rounded-md border border-gray-300 bg-white px-1 py-0.5 flex items-center gap-0.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-200'
            const inp = 'w-full min-w-0 text-[13px] font-semibold text-gray-900 outline-none bg-transparent disabled:opacity-50 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none'
            const fill = idx % 2 === 0 ? 'bg-white' : 'bg-slate-100'   // alternate fills tell one row from the next
            const edge = r.overdue ? 'border-l-red-500' : r.due ? 'border-l-amber-400' : r.flags.length ? 'border-l-orange-400' : 'border-l-transparent'
            const stat: Record<Exclude<SortKey, 'name'>, React.ReactNode> = {
              soh: <span className={goods && r.soh < 0 ? 'font-bold text-red-600' : 'text-gray-700'}>{goods ? Math.ceil(r.soh) : '—'}</span>,
              acp: goods ? <button type="button" onClick={has(r, 'ACP > SP') ? open(item.id, 'stock') : undefined} className={has(r, 'ACP > SP') ? 'font-bold text-orange-600' : 'text-green-700'}>{formatACP(item.acp_price ?? item.cost_price)}</button> : '—',
              sp: <span className="text-blue-700">{formatPrice(item.selling_price)}</span>,
              days: r.due ? <button type="button" onClick={open(item.id, 'count')} className={`font-extrabold ${r.overdue ? 'text-red-600' : 'text-amber-600'}`}>⏱{r.days != null && r.days > 0 ? `${r.days}d` : 'now'}</button> : <span className="text-gray-300">—</span>,
              netc: r.netc === 0 ? <span className="text-gray-300">—</span> : <button type="button" onClick={open(item.id, 'stock')} className={`font-bold ${r.netc > 0 ? 'text-red-600' : 'text-green-600'}`}>{r.netc > 0 ? '-' : '+'}{Math.round(Math.abs(r.netc)).toLocaleString('en-GH')}</button>,
              netq: r.netq === 0 ? <span className="text-gray-300">—</span> : <span className={r.netq > 0 ? 'text-red-600' : 'text-green-600'}>{r.netq > 0 ? '-' : '+'}{Math.round(Math.abs(r.netq) * 100) / 100}</span>,
              lossd: f0(r.lossd),
              gaind: f0(r.gaind),
              sold90: f0(r.sold90),
              wic: f0(r.wic),
              gmc: f0(r.gmc),
              bl: f0(r.bl),
              cnv: f0(r.cnv),
              vcp: r.vcp ? <button type="button" onClick={open(item.id, 'stock')} className="font-bold text-orange-600">{r.vcp}</button> : <span className="text-gray-300">—</span>,
              below: r.below ? <button type="button" onClick={open(item.id, 'stock')} className="font-bold text-purple-700">{r.below}</button> : <span className="text-gray-300">—</span>,
              empty: f0(r.empty),
              lastsold: !goods ? '—' : r.lastsold == null ? <span className="text-gray-400">never</span> : <span className={r.lastsold > 60 ? 'font-semibold text-amber-600' : 'text-gray-700'}>{r.lastsold === 0 ? 'today' : `${r.lastsold}d`}</span>,
              avgmo: goods ? f0(r.avgmo) : '—',
            }
            return {
            left: (
              <div key={item.id} onClick={open(item.id, 'overview')} className={`flex h-11 cursor-pointer items-center border-b border-slate-200 border-l-4 text-[12px] active:bg-blue-100 ${edge} ${fill}`}>
                <span className={`min-w-0 truncate ${fill} pl-1.5 font-semibold ${goods && r.soh === 0 ? 'text-gray-400 line-through' : 'text-blue-700'}`} style={{ width: W_NAME - 4 }}>{item.name}{r.flags.length > 0 && <span className="ml-1 text-orange-600" title={r.flags.join(', ')}>⚠{r.flags.length > 1 ? r.flags.length : ''}</span>}</span>
              </div>
            ),
            right: (
            <div key={item.id} onClick={open(item.id, 'overview')} className={`flex h-11 cursor-pointer items-center border-b border-slate-200 text-[12px] tabular-nums ${fill}`}>
                <div className="flex shrink-0 snap-start snap-always items-center" style={{ width: pageW }}>
                {canSell ? (<>
                  <span className="flex-[0.75] px-0.5" onClick={e => e.stopPropagation()}>
                    <label className={box}>
                      <input type="number" inputMode="decimal" placeholder="Qty" disabled={!session}
                        value={liveInlineQtyByItemId[item.id] ?? '1'}
                        onChange={e => setLiveInlineQtyByItemId(prev => ({ ...prev, [item.id]: e.target.value }))}
                        onKeyDown={e => { if (e.key === 'Enter') recordInlineTap(item) }}
                        onFocus={e => { const el = e.currentTarget; setTimeout(() => el.select(), 0) }}
                        className={inp} />
                    </label>
                  </span>
                  <span className="flex-[1.15] px-0.5" onClick={e => e.stopPropagation()}>
                    <label className={box}>
                      <span className="text-[12px] text-gray-400">₵</span>
                      <input type="number" inputMode="decimal" disabled={!session}
                        value={liveInlinePriceByItemId[item.id] ?? formatPrice(item.selling_price)}
                        onChange={e => setLiveInlinePriceByItemId(prev => ({ ...prev, [item.id]: e.target.value }))}
                        onKeyDown={e => { if (e.key === 'Enter') recordInlineTap(item) }}
                        onFocus={e => { const el = e.currentTarget; setTimeout(() => el.select(), 0) }}
                        className={inp} />
                    </label>
                  </span>
                  {whoOn && (
                    <span className="flex-[0.95] px-0.5" onClick={e => e.stopPropagation()}>
                      <label className={box}>
                        <CustomerBox disabled={!session} value={liveInlineCIDByItemId[item.id] ?? ''}
                          onChange={v => setLiveInlineCIDByItemId(prev => ({ ...prev, [item.id]: v }))}
                          onName={n => { custNameRef.current = n }}
                          label={liveLabelByKey[String(item.id)] ?? ''}
                          onLabel={l => setLiveLabelByKey(prev => ({ ...prev, [String(item.id)]: l ?? '' }))}
                          onRegister={(phone, done) => setRegisterFor({ phone, done })}
                          onEnter={() => recordInlineTap(item)} placeholder="Who?"
                          className="w-full min-w-0 text-[13px] font-semibold text-gray-900 outline-none bg-transparent disabled:opacity-50" />
                      </label>
                    </span>
                  )}
                </>) : <span className="flex-1 px-1 text-[11px] text-gray-400">no stock</span>}
                <span className={`flex shrink-0 items-center justify-center`} style={{ width: W_TICK }} onClick={e => e.stopPropagation()}>
                  {canSell && <button type="button" disabled={liveSaving || !session} onClick={() => recordInlineTap(item)} aria-label={`Record sale for ${item.name}`}
                    className={`flex h-8 w-8 items-center justify-center rounded-full text-[14px] font-bold text-white disabled:opacity-50 ${justTappedItemIds.has(item.id) ? 'bg-green-900 ring-2 ring-green-300' : 'bg-green-600 hover:bg-green-700'}`}>✓</button>}
                </span>
                </div>
                {statPages.map((pg, i) => (
                  <div key={i} className="flex shrink-0 snap-start snap-always items-center" style={{ width: pageW }}>
                    {pg.map(({ col, w }) => <span key={col.key} className="shrink-0 px-0.5 text-right" style={{ width: w }}>{stat[col.key as Exclude<SortKey, 'name'>]}</span>)}
                  </div>
                ))}
            </div>
            ),
            }
          })

  return (
    <div className="col-span-2 sm:col-span-3 md:col-span-6 bg-white">
      <div className="sticky top-0 z-20 bg-white">
      <div className="border-b border-gray-200 px-2 py-1.5">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Filter items">
          <button type="button" onClick={() => setFilter('all')} className={`shrink-0 rounded-full border px-2.5 py-1 text-[12px] font-semibold ${filter === 'all' ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>All {rows.length}</button>
          {FILTERS.map(f => {
            const n = rows.filter(f.test).length
            if (n === 0 && filter !== f.key) return null
            return <button key={f.key} type="button" onClick={() => setFilter(filter === f.key ? 'all' : f.key)} className={`shrink-0 rounded-full border px-2.5 py-1 text-[12px] font-semibold ${filter === f.key ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>{f.label} {n}</button>
          })}
        </div>
      </div>
        <div className="flex border-b border-gray-200 bg-gray-50">
          <div className="flex h-8 shrink-0 items-center pl-2" style={{ width: W_NAME }}>{head('name', 'Item', null)}</div>
          <div className="min-w-0 flex-1 overflow-hidden">
          <div ref={hdrInner} className="flex h-8 items-center will-change-transform" style={{ width: (1 + statPages.length) * pageW }}>
            <div className="flex shrink-0 snap-start snap-always items-center" style={{ width: pageW }}>
              <span className="flex-[0.75] px-0.5 text-[11px] font-bold uppercase text-gray-500">Qty</span>
              <span className="flex-[1.15] px-0.5 text-[11px] font-bold uppercase text-gray-500">Price</span>
              {whoOn && <span className="flex-[0.95] px-0.5 text-[11px] font-bold uppercase text-gray-500">Who</span>}
              <span className="shrink-0 text-center text-[11px] font-bold text-gray-400" style={{ width: W_TICK }}>1/{1 + statPages.length}</span>
            </div>
            {statPages.map((pg, i) => (
              <div key={i} className="flex shrink-0 snap-start snap-always items-center" style={{ width: pageW }}>
                {pg.map(({ col, w }) => <span key={col.key} className="shrink-0">{head(col.key, col.label, w, col.tip)}</span>)}
              </div>
            ))}
          </div>
          </div>
        </div>
      </div>
      <div className="flex">
        <div className="shrink-0" style={{ width: W_NAME }}>
          {rowsOut.map(x => x.left)}
        </div>
      <div ref={wrapEl} onScroll={e => { if (hdrInner.current) hdrInner.current.style.transform = `translateX(${-e.currentTarget.scrollLeft}px)` }} className="min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto">
        <div style={{ width: (1 + statPages.length) * pageW }}>
          {rowsOut.map(x => x.right)}
        </div>
      </div>
      </div>
      {visible.length === 0 && <p className="py-6 text-center text-sm text-gray-400">No items match this filter.</p>}
      {shown < visible.length && <button type="button" onClick={() => setShown(n => n + 80)} className="w-full py-3 text-sm font-semibold text-blue-600">Show more ({visible.length - shown} left)</button>}
    </div>
  )
}
