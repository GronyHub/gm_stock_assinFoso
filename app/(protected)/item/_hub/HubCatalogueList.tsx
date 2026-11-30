'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { formatACP } from '@/lib/fmtNumber'
import { thumbUrlOf } from '@/lib/itemThumb'
import { CountsTab } from './hubShared'
import { useFeatures } from '@/lib/useFeatures'
import CustomerBox from '../_components/CustomerBox'
import { formatPrice, itemAttentionFlags, shortCountInterval } from './hubShared'
import type { HubCtx } from './useHubState'

// List view of the Live items: one row per item under shared column headers, for reviewing and fixing flags.
// Each row also has the same Qty / Price / Who? boxes and green tick as a tile, so selling works here too.
// Tapping a row opens the item sheet; tapping a flagged cell goes straight to where it is fixed
// (Count tab for a due count, Ledger tab for losses and cost problems).
type SortKey = 'name' | 'soh' | 'days' | 'lastsold' | 'avgmo' | 'daysleft' | 'acp' | 'sp' | 'margin' | 'netc' | 'flcost' | 'vcp' | 'below' | 'missing' | 'review'
  | 'netq' | 'tied' | 'lastcnt' | 'interval' | 'grp' | 'vcplast' | 'belowlast' | 'flagtext' | 'why' | 'sold90' | 'dueorder'
type Row = {
  item: HubCtx['liveSortedCatalogueItems'][number]
  soh: number; acp: number; sp: number; days: number | null; overdue: boolean; due: boolean; loss: number
  netc: number; vcp: number; below: number; lastsold: number | null; avgmo: number
  daysleft: number | null; margin: number | null; flcost: boolean; missing: boolean; review: boolean
  dueorder: number; why?: string; nosp: boolean; nocp: boolean; nogrp: boolean; photo: boolean; sold90: number; netq: number; tied: number; lastcnt: string | null; interval: string; grp: string; vcplast: string | null; belowlast: string | null; flagtext: string
  flags: string[]
}

// The list reads like a story, one swipe page per question. Page 1 is for selling; the rest answer "is it moving?", "are we making money?" and "what's wrong?".
const W_NAME_BASE = 148, W_NAME_PIC = 188   // the name column is wider when item pictures are on
const W_TICK = 42
const COLS: Record<Exclude<SortKey, 'name'>, { label: string; w: number; tip: string }> = {
  soh: { label: 'Stk', w: 46, tip: 'Stock on hand' },
  days: { label: 'Cnt', w: 50, tip: 'Count due: days overdue' },
  lastsold: { label: 'Sold', w: 50, tip: 'Last sold: days since the last sale' },
  avgmo: { label: 'Avg/mo', w: 52, tip: 'Average units sold per month' },
  daysleft: { label: 'Left', w: 52, tip: 'Days left: how long the stock will last at the average sales rate' },
  acp: { label: 'ACP', w: 52, tip: 'Adjusted cost price' },
  sp: { label: 'SP', w: 50, tip: 'Selling price' },
  margin: { label: 'Margin', w: 56, tip: 'Selling price minus cost, as a share of the selling price' },
  netc: { label: 'Net ₵', w: 66, tip: 'Net loss (red) or gain (green) in cedis -- same as the ledger badge' },
  flcost: { label: 'Cost', w: 46, tip: 'Flag: cost at or above the selling price' },
  vcp: { label: 'VCP', w: 44, tip: 'Flag: number of VCP jumps (20%+ cost rises)' },
  below: { label: 'Below', w: 48, tip: 'Flag: days sold at or under cost' },
  missing: { label: 'Missing', w: 56, tip: 'Flag: no selling price, no cost price or no group' },
  review: { label: 'Review', w: 52, tip: 'Flag: item needs review' },
  netq: { label: 'Net qty', w: 56, tip: 'Net loss (red) or gain (green) in units' },
  tied: { label: 'Tied ₵', w: 60, tip: 'Cedis of stock sitting on the shelf (stock times cost)' },
  lastcnt: { label: 'Counted', w: 62, tip: 'Date of the last count' },
  interval: { label: 'Every', w: 46, tip: 'How often this item should be counted' },
  grp: { label: 'Group', w: 70, tip: 'The item\'s group' },
  vcplast: { label: 'Last jump', w: 66, tip: 'Date of the latest VCP jump' },
  belowlast: { label: 'Last', w: 56, tip: 'Date it last sold at or under cost' },
  flagtext: { label: 'Flags', w: 150, tip: 'What is flagged on this item' },
  dueorder: { label: '', w: 0, tip: '' },
  sold90: { label: 'Sold 90d', w: 70, tip: 'Units sold through Live in the last 90 days (the old blue badge)' },
  why: { label: 'What is wrong', w: 200, tip: 'The detail of this flag on the item' },
}
const STORY: { title: string; keys: Exclude<SortKey, 'name'>[] }[] = [
  { title: 'Sell it', keys: [] },
  { title: 'Is it selling?', keys: ['sold90', 'lastsold', 'avgmo'] },
  { title: 'Do we have it?', keys: ['soh', 'daysleft', 'days'] },
  { title: 'Are we making money?', keys: ['acp', 'sp', 'margin', 'netc'] },
  { title: "What's wrong?", keys: ['flcost', 'vcp', 'below', 'missing', 'review'] },
]

// One line of instruction per page, and the "how" behind each figure (opened with the ⓘ button).
const PAGE_HELP: { line: string; how: { what: string; text: string }[] }[] = [
  { line: 'Type the quantity, check the price, tap the green ✓.', how: [
    { what: 'Qty', text: 'How many were sold. It starts at 1.' },
    { what: 'Price', text: 'The selling price is filled in. Change it only if the customer really paid a different price.' },
    { what: 'Who?', text: 'The customer, if you know them. Leave it empty otherwise.' },
    { what: '✓', text: 'Records the sale. It turns dark green for a moment so you know it went through. Undo is in the Sales Log.' },
    { what: 'Hold a row', text: 'Hold an item for half a second to select it, then tap others to add them. A bar appears to sell them together or make a job.' } ] },
  { line: 'Tap a column heading to sort: best sellers first, or slowest.', how: [
    { what: 'Sold 90d', text: 'Units sold through Live in the last 90 days (the number that used to be the blue badge).' },
    { what: 'Sold', text: 'Days since the last sale. Amber after 60 days: dead stock, tell Joe.' },
    { what: 'Avg/mo', text: 'Average units sold per month.' } ] },
  { line: 'Tap a red or amber count to count that item now.', how: [
    { what: 'Stk', text: 'Stock the system thinks is on the shelf. Red means it is below zero: count it.' },
    { what: 'Left', text: 'How long the stock lasts at the average sales rate. Red under 14 days: tell Joe to reorder.' },
    { what: 'Cnt', text: 'Days a count is overdue. Tap it, count what is on the shelf, and save.' } ] },
  { line: 'Margin under 15% means the price needs a look.', how: [
    { what: 'ACP', text: 'What the item really costs us, with its share of expenses.' },
    { what: 'SP', text: 'The selling price.' },
    { what: 'Margin', text: 'What is left of each sale after cost, as a percentage. Amber under 15%, red at zero or below: the price is wrong or the cost is.' },
    { what: 'Net ₵', text: 'Cedis lost (red) or gained (green) from counts. Tap it to open the ledger and see which days caused it.' } ] },
  { line: 'Tap a ⚠ to open the item and fix it.', how: [
    { what: 'Cost', text: 'The cost is at or above the selling price. Check the price, or the latest bill.' },
    { what: 'VCP', text: 'The vendor cost jumped 20% or more. Open the ledger, check the bill, and confirm the jump if it is real.' },
    { what: 'Below', text: 'Days the item sold at or under cost. Open the ledger and see which days.' },
    { what: 'Missing', text: 'No selling price, no cost price or no group. Open Details and fill it in.' },
    { what: 'Review', text: 'An unidentified old-ledger item. Joe confirms it in the Alias Wide page.' } ] },
]
// Option C: tapping a filter chip adds a "Fix it" page right after Sell it, with only the columns that help fix that flag.
type FixDef = { title: string; line: string; keys: Exclude<SortKey, 'name'>[]; how: { what: string; text: string }[] }
const FIX: Record<string, FixDef> = {
  nosp: { title: 'No selling price', line: 'Tap a row, set the selling price in Details, and it drops off the list.', keys: ['sp'], how: [{ what: 'SP', text: 'A red "none" means there is no selling price. Open the item (Details tab) and set it.' }] },
  nocp: { title: 'No cost price', line: 'Tap a row, set the cost price in Details (or add the bill), and it drops off the list.', keys: ['acp'], how: [{ what: 'ACP', text: 'A red "none" means there is no cost price. Open the item (Details tab) and set it.' }] },
  nogrp: { title: 'No group', line: 'Tap a row, pick its group in Details, and it drops off the list.', keys: ['grp'], how: [{ what: 'Group', text: 'A red "none" means the item belongs to no group. Open the item (Details tab) and choose one.' }] },
  due: { title: 'Count these', line: 'Below-zero items first, then the most overdue. Tap one, count the shelf, save.', keys: ['days', 'lastcnt', 'interval'], how: [{ what: 'Cnt', text: 'Days the count is overdue.' }, { what: 'Counted', text: 'The date it was last counted.' }, { what: 'Every', text: 'How often it should be counted.' }] },
  cost: { title: 'Fix the price or the cost', line: 'The cost is at or above the price. Check the latest bill, then correct whichever is wrong.', keys: ['acp', 'sp', 'margin'], how: [{ what: 'Margin', text: 'Zero or negative here is the fault.' }] },
  gain: { title: 'Gains need a cause', line: 'A net gain means a bill or take was never recorded, or a count was wrong. Open the ledger.', keys: ['netc', 'netq'], how: [{ what: 'Net ₵', text: 'Green: more counted than the books expected.' }] },
  loss: { title: 'Where the money went', line: 'Tap Net ₵ to open the ledger and see which days caused the loss.', keys: ['netc', 'netq'], how: [{ what: 'Net ₵', text: 'Red: less counted than the books expected.' }] },
  vcp: { title: 'Check the bill behind each jump', line: 'Open the ledger, check the bill, and confirm the jump if it is real.', keys: ['vcp', 'vcplast', 'acp'], how: [{ what: 'Last jump', text: 'The date of the latest 20%+ cost rise.' }] },
  below: { title: 'Sold under cost', line: 'Open the ledger to see which days sold at or under cost.', keys: ['below', 'belowlast', 'acp', 'sp'], how: [{ what: 'Below', text: 'Number of days sold at or under cost.' }] },
  dead: { title: 'Dead stock', line: 'No sale in 60 days. Tell Joe what to do with it.', keys: ['soh', 'lastsold', 'tied'], how: [{ what: 'Tied ₵', text: 'Money sitting on the shelf.' }] },
  nophoto: { title: 'Add photos', line: 'Tap the 📷 to add a photo. The best sellers are first.', keys: ['sold90', 'soh'], how: [{ what: 'Sold 90d', text: 'Units sold in the last 90 days: photograph the busiest items first.' }] },
  short: { title: 'Running out', line: 'Under 14 days of stock at the average rate. Tell Joe to reorder.', keys: ['soh', 'avgmo', 'daysleft'], how: [{ what: 'Left', text: 'Days the stock will last.' }] },
}
const WHY = (title: string, line: string): FixDef => ({ title, line, keys: ['why'], how: [{ what: 'What is wrong', text: 'The detail of this flag on each item. Tap the row to open the item and fix it.' }] })
FIX.review = WHY('Items to review', 'Tap the item, check it is a real standalone item, and confirm or merge it.')
FIX.dup = WHY('Possible duplicates', 'Tap the item, check whether it is the same as another, and merge it if so.')
FIX.unlinked = WHY('Unlinked sales', 'Tap the item and link the sale to the right item.')
FIX.svc = WHY('Service violations', 'A service should have no stock counts, GMC use or bills. Tap the item to see which.')
FIX.empty = WHY('Empty data', 'Days with nothing in them. Tap the item and clear them.')
FIX.alias = WHY('Aliases to check', 'Tap the item and confirm the alias points to the right item.')
FIX.notes = WHY('Ledger notes to read', 'Tap the item, read its old-ledger notes, then mark them reviewed.')
FIX.gmcstock = WHY('GMC stock', 'The pack or sheet stock behind this service is low or empty. Tell Joe to restock.')
FIX.pack = WHY('Pack usage over what was given', 'Count the packs to find a shortage, or a pack that was opened but never tapped in.')
FIX.any = { title: "Everything flagged", line: 'Tap a row to open the item and fix what is listed.', keys: ['flagtext'], how: [{ what: 'Flags', text: 'Everything that is wrong with each item.' }] }
const WHY_PATTERN: Record<string, string> = { review: 'NEEDS REVIEW', dup: 'DUPLICATE', unlinked: 'UNLINKED', svc: 'SERVICE VIOLATION', empty: 'EMPTY DATA', alias: 'ALIAS NEEDS CHECK', notes: 'LEDGER NOTES', gmcstock: 'GMC STOCK', pack: 'USAGE EXCEEDS PACK' }
// A flag law's key to the list's filter chip, so a "Today" chip lands on the right rows.
const FLAG_TO_FILTER: Record<string, string> = { needs_review: 'review', cost_gte_sp: 'cost', neg_soh: 'due', vcp_jump: 'vcp', no_sp: 'nosp', no_cp: 'nocp', no_group: 'nogrp', to_count: 'due', net_loss: 'loss', empty_row: 'empty', net_gain: 'gain', service_violation: 'svc', duplicates: 'dup', unlinked_named: 'unlinked', low_confidence_alias: 'alias', prezoho_notes: 'notes', gmc_overage: 'pack' }

export default function HubCatalogueList({ h }: { h: HubCtx }) {
  const { liveSortedCatalogueItems, liveCountStatus, liveLossByItemId, liveDuplicateItemIds, liveUnlinkedNamedIds, liveServiceViolationIdSet, liveNetGainByItemId, liveEmptyRowCountByItemId,
    liveSoldBelowCostDatesByItemId, liveVcpJumpDatesByItemId, liveGmcTargetStock, liveGmcOpenOverage, liveLowConfidenceAliasIds, livePrezohoNotesIds, openEditGridItem, setLiveGridEditStartTab,
    liveSalesCounts, liveLastCountDateByItemId, liveInlineQtyByItemId, setLiveInlineQtyByItemId, liveInlinePriceByItemId, setLiveInlinePriceByItemId, liveInlineCIDByItemId, setLiveInlineCIDByItemId, liveLabelByKey, setLiveLabelByKey,
    justTappedItemIds, session, custNameRef, miOn, setRegisterFor, liveSaving, recordInlineTap,
    liveSelectedIds, toggleLiveSelect, liveSaleType } = h
  const features = useFeatures()
  // Hold an item for half a second (finger not moving) to start selecting; once something is selected a tap selects or unselects.
  const selecting = liveSelectedIds.length > 0
  const pressTimer = useRef<number | null>(null)
  const pressFrom = useRef({ x: 0, y: 0 })
  const suppressClick = useRef(false)
  const cancelPress = () => { if (pressTimer.current !== null) { window.clearTimeout(pressTimer.current); pressTimer.current = null } }
  const startPress = (e: React.PointerEvent, id: number) => {
    if (selecting || liveSaleType === 'GMC' || (e.target as HTMLElement).closest('input,select,textarea,[aria-label^="Record sale"]')) return
    pressFrom.current = { x: e.clientX, y: e.clientY }
    cancelPress()
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null
      suppressClick.current = true
      window.setTimeout(() => { suppressClick.current = false }, 800)
      toggleLiveSelect(id)
      try { navigator.vibrate?.(30) } catch { /* ignore */ }
    }, 500)
  }
  const movePress = (e: React.PointerEvent) => { if (pressTimer.current !== null && Math.hypot(e.clientX - pressFrom.current.x, e.clientY - pressFrom.current.y) > 10) cancelPress() }
  const pressProps = (id: number) => ({
    onPointerDown: (e: React.PointerEvent) => startPress(e, id),
    onPointerMove: movePress, onPointerUp: cancelPress, onPointerCancel: cancelPress, onPointerLeave: cancelPress,
    onContextMenu: (e: React.MouseEvent) => { if (!(e.target as HTMLElement).closest('input,textarea')) e.preventDefault() },
    onClickCapture: (e: React.MouseEvent) => {
      if (suppressClick.current) { suppressClick.current = false; e.preventDefault(); e.stopPropagation(); return }
      if (selecting && !(e.target as HTMLElement).closest('input,select,textarea')) { e.preventDefault(); e.stopPropagation(); toggleLiveSelect(id) }
    },
  })
  const [filter, setFilter] = useState('all')
  // Item pictures in the list: each staff member's choice on this device (on by default).
  const [picsOn, setPicsOn] = useState(true)
  useEffect(() => { try { setPicsOn(localStorage.getItem('liveListPics') !== '0') } catch { /* ignore */ } }, [])
  const togglePics = () => setPicsOn(o => { const n = !o; try { localStorage.setItem('liveListPics', n ? '1' : '0') } catch { /* ignore */ } return n })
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
    const soh = Number(item.soh) || 0, acp = parseFloat(String(item.acp_price ?? item.cost_price)) || 0, sp = parseFloat(String(item.selling_price)) || 0
    const goods = item.product_type !== 'service'
    const avgmo = saleHist.get(item.id)?.avg ?? 0
    const lastIso = saleHist.get(item.id)?.last
    return {
      item, soh, acp, sp,
      days: st?.days_overdue ?? null, overdue: st?.level === 'overdue', due: !!st, loss: lg && lg.lgAmt > 0.005 ? lg.lgAmt : 0, flags,
      netc: lg?.lgAmt ?? 0, vcp: liveVcpJumpDatesByItemId.get(item.id)?.length ?? 0, below: liveSoldBelowCostDatesByItemId.get(item.id)?.length ?? 0,
      lastsold: lastIso ? Math.floor((Date.now() - new Date(lastIso.slice(0, 10) + 'T00:00:00Z').getTime()) / 86400000) : null, avgmo,
      daysleft: goods && soh > 0 && avgmo > 0 ? Math.round(soh / (avgmo / 30)) : null,
      margin: goods && sp > 0 && acp > 0 ? Math.round(((sp - acp) / sp) * 100) : null,
      flcost: flags.some(f => f.includes('ACP > SP')),
      missing: flags.some(f => f.includes('MISSING')),
      nosp: flags.some(f => f.includes('MISSING SELLING PRICE')), nocp: flags.some(f => f.includes('MISSING COST PRICE')), nogrp: flags.some(f => f.includes('MISSING GROUP')),
      review: flags.some(f => f.includes('NEEDS REVIEW')),
      dueorder: soh < 0 && goods ? 1e6 + Math.abs(soh) : (st?.days_overdue ?? -1),
      photo: !!(item as { image_url?: string | null }).image_url, sold90: liveSalesCounts.get(item.id) ?? 0,
      netq: lg?.lgQty ?? 0, tied: goods ? Math.max(0, soh) * acp : 0, lastcnt: liveLastCountDateByItemId.get(item.id) ?? null,
      interval: item.count_interval ? shortCountInterval(item.count_interval) : '', grp: String((item as { cf_group?: string | null }).cf_group ?? ''),
      vcplast: (liveVcpJumpDatesByItemId.get(item.id) ?? []).slice(-1)[0] ?? null, belowlast: (liveSoldBelowCostDatesByItemId.get(item.id) ?? []).slice(-1)[0] ?? null,
      flagtext: flags.map(f => f.replace(/^[^A-Za-z0-9]+/, '').replace(/\(.*$/, '').replace(/:.*$/, '').trim().toLowerCase()).join(' · '),
    }
  }), [liveSortedCatalogueItems, liveCountStatus, liveLossByItemId, liveSalesCounts, liveLastCountDateByItemId, saleHist, liveDuplicateItemIds, liveUnlinkedNamedIds, liveServiceViolationIdSet, liveNetGainByItemId, liveEmptyRowCountByItemId, liveSoldBelowCostDatesByItemId, liveVcpJumpDatesByItemId, liveGmcTargetStock, liveGmcOpenOverage, liveLowConfidenceAliasIds, livePrezohoNotesIds])

  const has = (r: Row, s: string) => r.flags.some(f => f.includes(s))
  const FILTERS: { key: string; label: string; kind: 'flag' | 'info'; test: (r: Row) => boolean }[] = [
    { key: 'due', kind: 'flag', label: 'Count due', test: r => r.due || has(r, 'NEGATIVE STOCK') },   // to count: due or overdue, plus anything below zero
    { key: 'loss', kind: 'info', label: 'Net loss', test: r => r.loss > 0 },
    { key: 'cost', kind: 'flag', label: 'Cost ≥ price', test: r => has(r, 'ACP > SP') },
    { key: 'below', kind: 'flag', label: 'Sold below cost', test: r => has(r, 'SOLD BELOW COST') },
    { key: 'vcp', kind: 'flag', label: 'VCP jump', test: r => has(r, 'VCP JUMP') },
    { key: 'review', kind: 'flag', label: 'Needs review', test: r => has(r, 'NEEDS REVIEW') },
    { key: 'nosp', kind: 'flag', label: 'No selling price', test: r => r.nosp },
    { key: 'nocp', kind: 'flag', label: 'No cost price', test: r => r.nocp },
    { key: 'nogrp', kind: 'flag', label: 'No group', test: r => r.nogrp },
    { key: 'dup', kind: 'flag', label: 'Duplicate item', test: r => has(r, 'DUPLICATE') },
    { key: 'unlinked', kind: 'flag', label: 'Unlinked sale', test: r => has(r, 'UNLINKED') },
    { key: 'svc', kind: 'flag', label: 'Service violation', test: r => has(r, 'SERVICE VIOLATION') },
    { key: 'gain', kind: 'flag', label: 'Net gain', test: r => has(r, 'NET GAIN') },
    { key: 'empty', kind: 'flag', label: 'Empty data', test: r => has(r, 'EMPTY DATA') },
    { key: 'alias', kind: 'flag', label: 'Alias needs check', test: r => has(r, 'ALIAS NEEDS CHECK') },
    { key: 'notes', kind: 'flag', label: 'Ledger notes', test: r => has(r, 'LEDGER NOTES') },
    { key: 'gmcstock', kind: 'flag', label: 'GMC stock low', test: r => has(r, 'GMC STOCK') },
    { key: 'pack', kind: 'flag', label: 'Pack overage', test: r => has(r, 'USAGE EXCEEDS PACK') },
    { key: 'dead', kind: 'info', label: 'Dead stock', test: r => r.item.product_type !== 'service' && r.soh > 0 && (r.lastsold == null || r.lastsold > 60) },
    { key: 'nophoto', kind: 'info', label: 'No photo', test: r => !r.photo },
    { key: 'short', kind: 'info', label: 'Running out', test: r => r.daysleft != null && r.daysleft < 14 },
    { key: 'any', kind: 'flag', label: 'Any flag', test: r => r.flags.length > 0 },
  ]
  const active = FILTERS.find(f => f.key === filter)
  // The flags that are not about one item on this list (the old Flags page rows): tapping one opens the page where it is fixed, with the same count the Flags page showed.
  const vc = h.violationCounts as Record<string, number>
  const EXTRAS: { key: string; label: string; n: number; go: () => void }[] = [
    ...h.liveSaleFlagList.filter(f => f.key === 'unknownQty' || f.key.startsWith('alias_')).map(f => ({ key: 'x:' + f.key, label: f.label, n: f.n, go: () => { h.pickLossView('items'); h.pickLiveFlag(f.value) } })),
    { key: 'x:no_cash', label: 'Log: No cash recorded', n: vc['no_cash'] ?? 0, go: () => h.goItemsMode('log') },
    { key: 'x:missing_days', label: 'Log: Missing days', n: vc['missing_days'] ?? 0, go: () => h.goItemsMode('log') },
    { key: 'x:dup_receipts', label: 'Log: Duplicate receipts', n: vc['dup_receipts'] ?? 0, go: () => h.goItemsMode('log') },
    { key: 'x:high_wnw', label: 'Log: High walk-in share', n: vc['high_wnw'] ?? 0, go: () => h.goItemsMode('log') },
    { key: 'x:no_vendor', label: 'Bills: No vendor', n: vc['no_vendor'] ?? 0, go: () => h.goItemsMode('bills') },
    { key: 'x:no_items_bills', label: 'Bills: No items', n: vc['no_items_bills'] ?? 0, go: () => h.goItemsMode('bills') },
    { key: 'x:bill_total_mismatch', label: 'Bills: Total mismatch', n: vc['bill_total_mismatch'] ?? 0, go: () => h.goItemsMode('bills') },
    { key: 'x:bill_no_attachment', label: 'Bills: No attachment', n: vc['bill_no_attachment'] ?? 0, go: () => h.goItemsMode('bills') },
    { key: 'x:bill_no_expense', label: 'Bills: No expense', n: vc['bill_no_expense'] ?? 0, go: () => h.goItemsMode('bills') },
    { key: 'x:cab', label: 'Bank: Not checked', n: h.cabFlagsCount, go: () => h.pickLossView('cab') },
    { key: 'x:losses', label: 'Losses: Gains / cost above price', n: h.lossByDateFlagsCount, go: () => h.goLossSubView('loss_by_date') },
    { key: 'x:staff_times', label: 'Team: Missing staff times', n: h.staffTimesFlagsCount, go: () => h.pickLossView('teamTimes') },
    { key: 'x:dress', label: 'Team: Dress code', n: h.dressFlagsCount, go: () => h.pickLossView('staff_dress' as never) },
    { key: 'x:expenses', label: 'Expenses', n: h.expensesFlagsCount, go: () => h.goItemsMode('expenses') },
    { key: 'x:customers', label: 'Customers: Missing details', n: h.customersFlagsCount, go: () => h.jumpToCustomersTab() },
    { key: 'x:vendors', label: 'Vendors: Missing details', n: h.vendorsFlagsCount, go: () => h.pickLossView('vendors') },
  ]
  const visible = useMemo(() => {
    let list = active ? rows.filter(active.test) : rows
    if (sort) {
      const v = (r: Row): number | string => { if (sort.key === 'name') return r.item.name.toLowerCase(); const raw = r[sort.key]; return typeof raw === 'boolean' ? Number(raw) : (raw ?? (sort.dir === -1 ? -1 : 99999)) }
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
  const W_NAME = picsOn ? W_NAME_PIC : W_NAME_BASE
  const pageW = Math.max(200, wrapW || 360 - W_NAME)
  // With a chip active the list has two pages: Sell it, and a "Fix it" page with only that flag's columns.
  const fixDef = filter !== 'all' ? (FIX[filter] ?? null) : null
  const pages = useMemo(() => (fixDef ? [{ title: fixDef.title, keys: fixDef.keys }] : STORY), [fixDef])   // a chip leaves one page: the flag's own columns (Sell it and the story pages are hidden)
  const helps = useMemo(() => (fixDef ? [{ line: fixDef.line, how: fixDef.how }] : PAGE_HELP), [fixDef])
  const sellOn = !fixDef
  const statPages = useMemo(() => (fixDef ? pages : pages.slice(1)).map(pg => {
    const sum = pg.keys.reduce((a, k) => a + COLS[k].w, 0)
    return pg.keys.map(k => ({ key: k, col: COLS[k], w: (COLS[k].w * pageW) / sum }))
  }), [pages, pageW, fixDef])
  // Tapping a chip jumps to its Fix-it page; clearing it goes back to Sell it.
  // ...and puts the worst first (a header tap still changes the order).
  const FIX_SORT: Record<string, { key: SortKey; dir: 1 | -1 }> = { nophoto: { key: 'sold90', dir: -1 }, due: { key: 'dueorder', dir: -1 }, cost: { key: 'margin', dir: 1 }, gain: { key: 'netc', dir: 1 }, loss: { key: 'netc', dir: -1 }, vcp: { key: 'vcp', dir: -1 }, below: { key: 'below', dir: -1 }, dead: { key: 'tied', dir: -1 }, short: { key: 'daysleft', dir: 1 } }
  useEffect(() => {
    wrapEl.current?.scrollTo({ left: 0 })
    setSort(FIX_SORT[filter] ?? null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter])
  const [pageIdx, setPageIdx] = useState(0)
  const [helpOpen, setHelpOpen] = useState(false)
  const [recordsOpen, setRecordsOpen] = useState(false)   // the old To count page's records (edit, delete, history), opened from the Count due page
  // Today: what the laws expect of this person (the same list as Waiting), limited to what can be done from here.
  const [today, setToday] = useState<{ key: string; title: string; done: boolean; filter: string }[]>([])
  const [moreInWaiting, setMoreInWaiting] = useState(0)
  useEffect(() => {
    const load = () => fetch('/api/my-day?lens=all', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then((d: { items?: { key: string; title: string; category?: string; state?: string; count: number; urgency: string }[] } | null) => {
      const items = d?.items ?? []
      const mine = items.filter(i => i.category === 'Flag' || i.category === 'Weekly target')
      setToday(mine.map(i => {
        const fk = i.key.includes('s:flag:') ? i.key.split(':').pop() ?? '' : ''
        return { key: i.key, title: i.title, done: i.state === 'done' || /done, more are welcome/.test(i.title), filter: fk ? (FLAG_TO_FILTER[fk] ?? 'any') : /count/i.test(i.title) ? 'due' : '' }
      }))
      setMoreInWaiting(items.filter(i => i.category !== 'Flag' && i.category !== 'Weekly target' && i.state !== 'done' && i.urgency !== 'later').length)
    }).catch(() => {})
    load()
    const onVis = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  const head = (key: SortKey, label: string, w: number | null, tip?: string) => (
    <button type="button" title={tip} onClick={() => setSort(s => s?.key === key ? (s.dir === -1 ? { key, dir: 1 } : null) : { key, dir: key === 'name' ? 1 : -1 })}
      style={w ? { width: w } : undefined}
      className={`shrink-0 whitespace-nowrap px-0.5 text-[11px] font-bold uppercase tracking-tight ${key === 'name' ? 'text-left' : 'text-right'} ${sort?.key === key ? 'text-blue-700' : 'text-gray-500'}`}>
      {label}{sort?.key === key ? (sort.dir === -1 ? '▼' : '▲') : ''}
    </button>
  )
  const open = (id: number, tab: 'stock' | 'count' | 'overview' | 'photo') => (e: React.MouseEvent) => { e.stopPropagation(); setLiveGridEditStartTab(tab); openEditGridItem(id) }
  const shortDate = (iso: string) => { const d = new Date(iso.slice(0, 10) + 'T00:00:00Z'); return `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}` }
  const f0 = (n: number) => (n === 0 ? <span className="text-gray-300">—</span> : <>{Math.round(n * 100) / 100}</>)

  const rowsOut = visible.slice(0, shown).map((r, idx) => {
            const item = r.item
            const canSell = item.product_type === 'service' || r.soh > 0
            const goods = item.product_type !== 'service'
            const box = 'min-w-0 rounded-md border border-gray-300 bg-white px-1 py-0.5 flex items-center gap-0.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-200'
            const inp = 'w-full min-w-0 text-[13px] font-semibold text-gray-900 outline-none bg-transparent disabled:opacity-50 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none'
            const selected = liveSelectedIds.includes(item.id)
            const sold = liveSalesCounts.get(item.id) ?? 0   // the blue badge: units sold in the last 90 days
            const fill = selected ? 'bg-green-100' : idx % 2 === 0 ? 'bg-white' : 'bg-slate-100'   // alternate fills tell one row from the next; green when selected
            const edge = r.overdue ? 'border-l-red-500' : r.due ? 'border-l-amber-400' : r.flags.length ? 'border-l-orange-400' : 'border-l-transparent'
            const stat: Record<Exclude<SortKey, 'name'>, React.ReactNode> = {
              soh: <span className={goods && r.soh < 0 ? 'font-bold text-red-600' : 'text-gray-800'}>{goods ? Math.ceil(r.soh) : '—'}</span>,
              days: r.due ? <button type="button" onClick={open(item.id, 'count')} className={`font-extrabold ${r.overdue ? 'text-red-600' : 'text-amber-600'}`}>⏱{r.days != null && r.days > 0 ? `${r.days}d` : 'now'}</button> : <span className="text-gray-300">—</span>,
              lastsold: !goods ? '—' : r.lastsold == null ? <span className="text-gray-400">never</span> : <span className={r.lastsold > 60 ? 'font-semibold text-amber-600' : 'text-gray-700'}>{r.lastsold === 0 ? 'today' : `${r.lastsold}d`}</span>,
              avgmo: goods ? (r.avgmo === 0 ? <span className="text-gray-300">—</span> : <span className="text-gray-700">{Math.round(r.avgmo * 10) / 10}</span>) : '—',
              daysleft: r.daysleft == null ? <span className="text-gray-300">—</span> : <span className={r.daysleft < 14 ? 'font-bold text-red-600' : 'text-gray-700'}>{r.daysleft > 999 ? '999+' : `${r.daysleft}d`}</span>,
              acp: goods ? (r.acp > 0 ? <span className="text-green-700">{formatACP(item.acp_price ?? item.cost_price)}</span> : <button type="button" onClick={open(item.id, 'photo')} className="font-bold text-red-600">none</button>) : '—',
              sp: r.sp > 0 ? <span className="text-blue-700">{formatPrice(item.selling_price)}</span> : <button type="button" onClick={open(item.id, 'photo')} className="font-bold text-red-600">none</button>,
              margin: r.margin == null ? '—' : <span className={r.margin <= 0 ? 'font-bold text-red-600' : r.margin < 15 ? 'font-semibold text-amber-600' : 'text-gray-700'}>{r.margin}%</span>,
              netc: r.netc === 0 ? <span className="text-gray-300">—</span> : <button type="button" onClick={open(item.id, 'stock')} className={`font-bold ${r.netc > 0 ? 'text-red-600' : 'text-green-600'}`}>{r.netc > 0 ? '-' : '+'}{Math.round(Math.abs(r.netc)).toLocaleString('en-GH')}</button>,
              flcost: r.flcost ? <button type="button" onClick={open(item.id, 'stock')} className="font-bold text-orange-600">⚠</button> : <span className="text-gray-300">—</span>,
              vcp: r.vcp ? <button type="button" onClick={open(item.id, 'stock')} className="font-bold text-orange-600">{r.vcp}</button> : <span className="text-gray-300">—</span>,
              below: r.below ? <button type="button" onClick={open(item.id, 'stock')} className="font-bold text-purple-700">{r.below}</button> : <span className="text-gray-300">—</span>,
              missing: r.missing ? <button type="button" onClick={open(item.id, 'photo')} className="font-bold text-red-600">⚠</button> : <span className="text-gray-300">—</span>,
              netq: r.netq === 0 ? <span className="text-gray-300">—</span> : <span className={r.netq > 0 ? 'font-semibold text-red-600' : 'font-semibold text-green-600'}>{r.netq > 0 ? '-' : '+'}{Math.round(Math.abs(r.netq) * 100) / 100}</span>,
              tied: goods && r.tied > 0 ? <span className="font-semibold text-gray-800">{Math.round(r.tied).toLocaleString('en-GH')}</span> : '—',
              lastcnt: r.lastcnt ? <span className="text-gray-700">{shortDate(r.lastcnt)}</span> : <span className="text-red-600">never</span>,
              interval: r.interval ? <span className="text-gray-600">{r.interval}</span> : '—',
              grp: r.grp ? <span className="block truncate text-gray-700">{r.grp}</span> : <button type="button" onClick={open(item.id, 'photo')} className="font-bold text-red-600">none</button>,
              vcplast: r.vcplast ? <span className="text-gray-700">{shortDate(r.vcplast)}</span> : '—',
              belowlast: r.belowlast ? <span className="text-gray-700">{shortDate(r.belowlast)}</span> : '—',
              sold90: r.sold90 > 0 ? <span className="font-semibold text-blue-700">{r.sold90 > 999 ? '999+' : r.sold90}</span> : <span className="text-gray-300">—</span>,
              dueorder: null,
              why: <span className="line-clamp-2 block text-left text-[11px] leading-tight text-orange-800">{(r.flags.filter(f => f.includes(WHY_PATTERN[filter] ?? '\u0000')).map(f => f.replace(/^[^A-Za-z0-9]+/, '').trim())).join(' · ') || '—'}</span>,
              flagtext: <span className="block truncate text-left text-[11px] text-orange-800" title={r.flagtext}>{r.flagtext || '—'}</span>,
              review: r.review ? <span className="font-bold text-fuchsia-700">⚠</span> : <span className="text-gray-300">—</span>,
            }
            return {
            left: (
              <div key={item.id} onClick={open(item.id, 'overview')} {...pressProps(item.id)} className={`flex h-11 cursor-pointer select-none items-center border-b border-slate-200 border-l-4 text-[12px] [-webkit-touch-callout:none] active:bg-blue-100 ${edge} ${fill}`}>
                {selected && <span className="ml-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-600 text-[12px] font-bold text-white" aria-label="Selected">✓</span>}
                {picsOn && (
                  <span className="relative ml-1 shrink-0">
                  <button type="button" onClick={open(item.id, 'photo')} aria-label={`Photo of ${item.name}`} className="chip-sm flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded bg-gray-100">
                    {(item as { image_url?: string | null }).image_url
                      ? <img src={thumbUrlOf((item as { image_url?: string | null }).image_url!)} alt="" loading="lazy" onError={e => { const el = e.currentTarget; if (!el.dataset.fb) { el.dataset.fb = '1'; el.src = (item as { image_url?: string | null }).image_url! } }} className="h-full w-full object-cover" />
                      : <span className="text-[13px] text-gray-400" aria-hidden="true">📷</span>}
                  </button>
                  </span>
                )}
                <span className={`flex min-w-0 items-center ${fill} pl-1.5 pr-1.5 font-semibold ${goods && r.soh === 0 ? 'text-gray-400 line-through' : 'text-blue-700'}`} style={{ width: W_NAME - (picsOn ? 50 : 4) - (selected ? 24 : 0) }}>
                  <span className="min-w-0 truncate">{item.name}</span>
                  {r.flags.length > 0 && <span className="ml-1 shrink-0 text-orange-600 no-underline" title={r.flags.join(', ')}>⚠{r.flags.length > 1 ? r.flags.length : ''}</span>}
                </span>
              </div>
            ),
            right: (
            <div key={item.id} onClick={open(item.id, 'overview')} {...pressProps(item.id)} className={`flex h-11 cursor-pointer select-none items-center border-b border-slate-200 text-[12px] tabular-nums [-webkit-touch-callout:none] [&_input]:select-text ${fill}`}>
                {sellOn && <div className="flex shrink-0 snap-start snap-always items-center" style={{ width: pageW }}>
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
                </div>}
                {statPages.map((pg, i) => (
                  <div key={i} className="flex shrink-0 snap-start snap-always items-center" style={{ width: pageW }}>
                    {pg.map(({ key, w }) => <span key={key} className="shrink-0 px-0.5 text-right" style={{ width: w }}>{stat[key]}</span>)}
                  </div>
                ))}
            </div>
            ),
            }
          })

  return (
    <div className="col-span-2 sm:col-span-3 md:col-span-6 bg-white">
      <div className="sticky top-0 z-20 bg-white">
      {today.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-amber-200 bg-amber-50 px-2 py-1" role="group" aria-label="Today's tasks">
          <span className="shrink-0 text-[11px] font-bold uppercase text-amber-800">Today</span>
          {today.map(t => (
            <button key={t.key} type="button" onClick={() => t.filter && setFilter(t.filter)}
              className={`chip-sm shrink-0 whitespace-nowrap rounded-full border px-2 py-0 text-[11px] font-semibold ${t.done ? 'border-green-600 bg-green-100 text-green-800' : 'border-amber-500 bg-white text-amber-900'}`}>
              {t.done ? '✓ ' : ''}{t.title.length > 46 ? t.title.slice(0, 44) + '…' : t.title}
            </button>
          ))}
          {moreInWaiting > 0 && <span className="shrink-0 whitespace-nowrap text-[12px] text-amber-800">+{moreInWaiting} more in Waiting</span>}
        </div>
      )}
      <div className="border-b border-gray-200 px-2 py-1.5">
        <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Filter items">
          <button type="button" onClick={() => setFilter('all')} className={`chip-sm shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${filter === 'all' ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>All {rows.length}</button>
          {(['flag', 'info'] as const).map(kind => {
            const chips = FILTERS.filter(f => f.kind === kind && (filter === f.key || rows.some(f.test)))
            if (chips.length === 0) return null
            return (
              <div key={kind} className="flex shrink-0 items-center gap-1.5">
                {kind === 'info' && <span className="mx-0.5 h-6 w-px shrink-0 bg-gray-300" aria-hidden="true" />}
                {chips.map(f => {
                  const n = rows.filter(f.test).length, on = filter === f.key
                  const cls = on ? (kind === 'flag' ? 'border-amber-600 bg-amber-600 text-white' : 'border-sky-700 bg-sky-700 text-white')
                    : kind === 'flag' ? 'border-amber-400 bg-amber-50 text-amber-900' : 'border-sky-300 bg-sky-50 text-sky-900'
                  return <button key={f.key} type="button" onClick={() => setFilter(on ? 'all' : f.key)} className={`chip-sm shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{kind === 'flag' && <span className="mr-0.5 text-[11px]" aria-hidden="true">🚩</span>}{f.label} {n}</button>
                })}
          {EXTRAS.some(x => x.n > 0) && (
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="mx-0.5 h-6 w-px shrink-0 bg-gray-300" aria-hidden="true" />
              {EXTRAS.filter(x => x.n > 0).map(x => (
                <button key={x.key} type="button" onClick={x.go} title="Opens the page where this is fixed" className="chip-sm shrink-0 whitespace-nowrap rounded-full border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-900">
                  <span className="mr-0.5 text-[11px]" aria-hidden="true">🚩</span>{x.label} {x.n > 999 ? '999+' : x.n}
                </button>
              ))}
            </div>
          )}
              </div>
            )
          })}
        </div>
      </div>
        <div className="flex items-center justify-between gap-2 bg-slate-800 px-3 py-1 text-white">
          <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-bold">{pageIdx + 1}. {pages[pageIdx]?.title}</span><span className="block truncate text-[11px] text-white/75">{helps[pageIdx]?.line}</span></span>
          <button type="button" onClick={togglePics} aria-label={picsOn ? 'Hide item pictures' : 'Show item pictures'} aria-pressed={picsOn} className={`chip-sm flex h-6 shrink-0 items-center justify-center rounded-full border px-2 text-[11px] font-bold ${picsOn ? 'border-white bg-white text-slate-800' : 'border-white/60 text-white'}`}>🖼 Pics</button>
          <button type="button" onClick={() => setHelpOpen(true)} aria-label="How this page works" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/60 text-[13px] font-bold">i</button>
          <span className="flex shrink-0 gap-1" aria-hidden="true">{pages.map((_, i) => <span key={i} className={`h-1.5 rounded-full ${i === pageIdx ? 'w-4 bg-white' : 'w-1.5 bg-white/40'}`} />)}</span>
        </div>
        <div className="flex border-b border-gray-200 bg-gray-50">
          <div className="flex h-8 shrink-0 items-center pl-2" style={{ width: W_NAME }}>{head('name', 'Item', null)}</div>
          <div className="min-w-0 flex-1 overflow-hidden">
          <div ref={hdrInner} className="flex h-8 items-center will-change-transform" style={{ width: ((sellOn ? 1 : 0) + statPages.length) * pageW }}>
            {sellOn && <div className="flex shrink-0 snap-start snap-always items-center" style={{ width: pageW }}>
              <span className="flex-[0.75] px-0.5 text-[11px] font-bold uppercase text-gray-500">Qty</span>
              <span className="flex-[1.15] px-0.5 text-[11px] font-bold uppercase text-gray-500">Price</span>
              {whoOn && <span className="flex-[0.95] px-0.5 text-[11px] font-bold uppercase text-gray-500">Who</span>}
              <span className="shrink-0" style={{ width: W_TICK }} />
            </div>}
            {statPages.map((pg, i) => (
              <div key={i} className="flex shrink-0 snap-start snap-always items-center" style={{ width: pageW }}>
                {pg.map(({ key, col, w }) => <span key={key} className="shrink-0">{head(key, col.label, w, col.tip)}</span>)}
              </div>
            ))}
          </div>
          </div>
        </div>
      </div>
      {filter === 'due' && (
        <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[12px] text-amber-900">
          <span className="min-w-0 truncate font-semibold">{today.find(t => /count/i.test(t.title))?.title ?? 'Counts this week'}</span>
          <button type="button" onClick={() => setRecordsOpen(true)} className="chip-sm shrink-0 rounded-full border border-amber-500 bg-white px-2.5 py-0.5 text-[11px] font-bold">Count records ▸</button>
        </div>
      )}
      <div className="flex">
        <div className="shrink-0" style={{ width: W_NAME }}>
          {rowsOut.map(x => x.left)}
        </div>
      <div ref={wrapEl} onScroll={e => { const sl = e.currentTarget.scrollLeft; if (hdrInner.current) hdrInner.current.style.transform = `translateX(${-sl}px)`; const i = Math.max(0, Math.min(pages.length - 1, Math.round(sl / pageW))); setPageIdx(p => (p === i ? p : i)) }} className="min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto">
        <div style={{ width: ((sellOn ? 1 : 0) + statPages.length) * pageW }}>
          {rowsOut.map(x => x.right)}
        </div>
      </div>
      </div>
      {visible.length === 0 && <p className="py-6 text-center text-sm text-gray-400">No items match this filter.</p>}
      {shown < visible.length && <button type="button" onClick={() => setShown(n => n + 80)} className="w-full py-3 text-sm font-semibold text-blue-600">Show more ({visible.length - shown} left)</button>}
      {helpOpen && (
        <div className="fixed inset-0 z-[80] flex items-end bg-black/40" onClick={() => setHelpOpen(false)}>
          <div className="max-h-[75vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="mb-2 flex items-start justify-between gap-2">
              <div><p className="text-[15px] font-bold text-gray-900">{pageIdx + 1}. {pages[pageIdx]?.title}</p><p className="text-[13px] text-gray-600">{helps[pageIdx]?.line}</p></div>
              <button type="button" onClick={() => setHelpOpen(false)} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
            </div>
            <dl className="space-y-2">
              {helps[pageIdx]?.how.map(h2 => (
                <div key={h2.what} className="rounded-lg bg-gray-50 px-3 py-2"><dt className="text-[13px] font-bold text-blue-700">{h2.what}</dt><dd className="text-[13px] text-gray-700">{h2.text}</dd></div>
              ))}
            </dl>
          </div>
        </div>
      )}
      {recordsOpen && (
        <div className="fixed inset-0 z-[85] flex flex-col bg-white">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2">
            <p className="text-[15px] font-bold text-gray-900">Count records</p>
            <button type="button" onClick={() => setRecordsOpen(false)} className="rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-24 pt-2">
            <CountsTab items={h.liveCountsItems} groupFilter={h.liveGroupFilter} search={h.liveEmbeddedSearch} violation={null}
              onFixRecords={(view) => { setRecordsOpen(false); if (view === 'sales') h.jumpToLiveSaleTab('sales'); else if (view === 'bills') h.jumpToLiveSaleTab('bills') }}
              jumpToCountId={h.jumpToCountId} onJumpDone={() => h.setJumpToCountId(null)}
              onClearFilters={() => { h.setLiveGroupFilter(null); h.setLiveEmbeddedSearch('') }} />
          </div>
        </div>
      )}
    </div>
  )
}
