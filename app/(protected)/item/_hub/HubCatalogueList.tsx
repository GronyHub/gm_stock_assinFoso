'use client'
import { LAW_TO_CHIP } from '@/lib/flagChipMap'
import { COLS, STORY, ORIGIN } from './liveColumns'
import { COLUMN_FIXES, COLUMN_OF_CHIP, type ColumnFixCfg } from '@/lib/columnFixes'
import EditCell from './EditCell'
import { isExcluded, type FixExclusion } from '@/lib/fixExclusions'
import PageAnalytics from '@/components/PageAnalytics'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import PageGuide from '@/components/PageGuide'
import HubCountRecordsList from './HubCountRecordsList'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage, type SortOption } from './ListEngine'
import { formatACP } from '@/lib/fmtNumber'
import { thumbUrlOf } from '@/lib/itemThumb'
import { CountsTab } from './hubShared'
import { useFeatures } from '@/lib/useFeatures'
import CustomerBox from '../_components/CustomerBox'
import { formatPrice, itemAttentionFlags, shortCountInterval } from './hubShared'
import type { HubCtx } from './useHubState'
import { InlineField, patchRecord, useJson, dropJson } from './HubListKit'
import { liveOrder } from './liveOrder'
import ItemPicture from '../_components/ItemPicture'

// List view of the Live items: one row per item under shared column headers, for reviewing and fixing flags.
// Each row also has the same Qty / Price / Who? boxes and green tick as a tile, so selling works here too.
// Tapping a row opens the item sheet; tapping a flagged cell goes straight to where it is fixed
// (Count tab for a due count, Ledger tab for losses and cost problems).
type SortKey = 'name' | 'photo' | 'soh' | 'days' | 'lastsold' | 'avgmo' | 'daysleft' | 'acp' | 'sp' | 'margin' | 'netc' | 'flcost' | 'vcp' | 'below' | 'missing' | 'review'
  | 'netq' | 'tied' | 'lastcnt' | 'interval' | 'grp' | 'vcplast' | 'belowlast' | 'flagtext' | 'why' | 'sold90' | 'dueorder'
  | 'ptype' | 'pack' | 'vcpval' | 'unit' | 'upp' | 'tunit' | 'gmc' | 'packof' | 'cntin' | 'egrp' | 'esp' | 'eint'
type Row = {
  item: HubCtx['liveSortedCatalogueItems'][number]
  soh: number; acp: number; sp: number; days: number | null; overdue: boolean; due: boolean; loss: number
  netc: number; vcp: number; below: number; lastsold: number | null; avgmo: number
  daysleft: number | null; margin: number | null; flcost: boolean; missing: boolean; review: boolean
  dueorder: number; why?: string; nosp: boolean; nocp: boolean; nogrp: boolean; photo: boolean; sold90: number; netq: number; tied: number; lastcnt: string | null; interval: string; grp: string; vcplast: string | null; belowlast: string | null; flagtext: string
  flags: string[]
}

// The list reads like a story, one swipe page per question. Page 1 is for selling; the rest answer "is it moving?", "are we making money?" and "what's wrong?".
// The Sort button's choices on Live (the owner switches choices off and picks the opening sort in the page's ⓘ settings).
const LIVE_SORTS: SortOption[] = [   // named exactly as the column headings; the hint says what the first tap does
  { id: 'az', label: 'Item', hint: 'A to Z', key: '__left', dir: 1 },
  { id: 'sold90', label: 'Sold 90d', hint: 'most first', key: 'sold90', dir: -1 },
  { id: 'lastsold', label: 'Sold', hint: 'sold most recently first', key: 'lastsold', dir: 1 },
  { id: 'soh', label: 'Stk', hint: 'lowest first', key: 'soh', dir: 1 },
  { id: 'acp', label: 'ACP', hint: 'highest first', key: 'acp', dir: -1 },
  { id: 'margin', label: 'Margin', hint: 'highest first', key: 'margin', dir: -1 },
  { id: 'netc', label: 'Net ₵', hint: 'biggest loss first', key: 'netc', dir: -1 },
  { id: 'group', label: 'Group', hint: 'A to Z', key: 'egrp', dir: 1 },
  { id: 'type', label: 'Type', hint: 'A to Z', key: 'ptype', dir: 1 },
  { id: 'every', label: 'Count every', hint: 'most often first', key: 'eint', dir: 1 },
]
const W_NAME_BASE = 148, W_NAME_PIC = 188   // the name column is wider when item pictures are on
const W_TICK = 32
const W_STK = 40   // Stk, the last box of the selling page, after the green tick

// One line of instruction per page, and the "how" behind each figure (opened with the ⓘ button).
const PAGE_HELP: { line: string; how: { what: string; text: string }[] }[] = [
  { line: 'Type the quantity, check the Selling Price (SP), tap the green ✓.', how: [
    { what: 'Qty', text: 'How many were sold. It starts at 1.' },
    { what: 'SP', text: 'The selling price (SP) is filled in. Change it only if the customer really paid a different price: the box turns amber so you can see it is a one-off price for this sale, not the standing price.' },
    { what: 'Customer', text: 'The customer, if you know them. Leave it empty otherwise.' },
    { what: 'Stk', text: 'How many are in stock now (red when below zero). It is the last box, after the green ✓.' },
    { what: '✓', text: 'Records the sale. It turns dark green for a moment so you know it went through. Undo is in the Sales Log.' },
    { what: 'Hold a row', text: 'Hold an item for half a second to select it, then tap others to add them. A bar appears to sell them together or make a job.' } ] },
  { line: 'How it sells, what is on the shelf and what it earns. Tap a heading to sort, or use Sort (it has Runs out first).', how: [
    { what: 'Sold 90d', text: 'Units sold through Live in the last 90 days.' },
    { what: 'Sold', text: 'Days since the last sale. Amber after 60 days: dead stock, tell Joe.' },
    { what: 'Stk', text: 'Stock the system thinks is on the shelf. Red means it is below zero: count it.' },
    { what: 'ACP', text: 'What the item really costs us, with its share of expenses.' },
    { what: 'Margin', text: 'What is left of each sale after cost, as a percentage. Amber under 15%, red at zero or below: the price is wrong or the cost is.' },
    { what: 'Net ₵', text: 'Cedis lost (red) or gained (green) from counts. Tap it to open the ledger and see which days caused it.' } ] },
  { line: 'Group, type, how often it is counted and the pack. Tap a value to change it.', how: [
    { what: 'Group, Type', text: 'The item\'s group, and good or service.' },
    { what: 'Count every', text: 'How often it is counted, then the date it was last counted. Daily puts it on the morning count. Not counted asks why, and only works when the stock is 0.' },
    { what: 'Pack', text: 'Units per pack, then the unit name. The selling price, cost price (VCP), time per unit, GMC type and the pack an item comes from are in the item\'s own edit form.' } ] },
]
// Option C: tapping a filter chip adds a "Fix it" page right after Sell it, with only the columns that help fix that flag.
type FixDef = { title: string; line: string; keys: Exclude<SortKey, 'name'>[]; how: { what: string; text: string }[] }
const FIX: Record<string, FixDef> = {
  nosp: { title: 'No selling price', line: 'Tap a row, set the selling price in Details, and it drops off the list.', keys: ['sp'], how: [{ what: 'SP', text: 'A red "none" means there is no selling price. Open the item (Details tab) and set it.' }] },
  nocp: { title: 'No cost price', line: 'Tap a row, set the cost price in Details (or add the bill), and it drops off the list.', keys: ['acp'], how: [{ what: 'ACP', text: 'A red "none" means there is no cost price. Open the item (Details tab) and set it.' }] },
  nogrp: { title: 'No group', line: 'Tap a row, pick its group in Details, and it drops off the list.', keys: ['grp'], how: [{ what: 'Group', text: 'A red "none" means the item belongs to no group. Open the item (Details tab) and choose one.' }] },
  due: { title: 'Count these', line: 'Below-zero items first, then the most overdue. Type what is on the shelf and tap ✓.', keys: ['soh', 'cntin', 'days', 'lastcnt', 'interval'], how: [{ what: 'Count', text: 'Type what is on the shelf and tap ✓.' }, { what: 'Cnt', text: 'Days the count is overdue.' }, { what: 'Counted', text: 'The date it was last counted.' }, { what: 'Every', text: 'How often it should be counted.' }] },
  cost: { title: 'ACP above SP', line: 'The cost (ACP) is at or above the selling price. Check the latest bill, then correct whichever is wrong.', keys: ['acp', 'sp', 'margin'], how: [{ what: 'Margin', text: 'Zero or negative here is the fault.' }] },
  gain: { title: 'Gains need a cause', line: 'A net gain means a bill or take was never recorded, a sale was tapped on the wrong item, or a count was wrong. Open the ledger and check the days around each count, then recount. A gain of 1 and a later loss of 1 usually cancel. Help > Counts: Loss or gain on a count.', keys: ['netc', 'netq'], how: [{ what: 'Net ₵', text: 'Green: more counted than the books expected.' }] },
  loss: { title: 'Where the money went', line: 'Tap Net ₵ to open the ledger and see which days caused the loss. Check that a bill or sale after the count time is not the cause, then recount. A real loss needs its true reason (damaged, taken, expired). Help > Counts: Loss or gain on a count.', keys: ['netc', 'netq'], how: [{ what: 'Net ₵', text: 'Red: less counted than the books expected.' }] },
  vcp: { title: 'Check the bill behind each jump', line: 'Open the ledger, check the bill, and confirm the jump if it is real.', keys: ['vcp', 'vcplast', 'acp'], how: [{ what: 'Last jump', text: 'The date of the latest 20%+ cost rise.' }] },
  below: { title: 'Sold under cost', line: 'Open the ledger to see which days sold at or under cost.', keys: ['below', 'belowlast', 'acp', 'sp'], how: [{ what: 'Below', text: 'Number of days sold at or under cost.' }] },
  dead: { title: 'Dead stock', line: 'No sale in 60 days. Tell Joe what to do with it.', keys: ['soh', 'lastsold', 'tied'], how: [{ what: 'Tied ₵', text: 'Money sitting on the shelf.' }] },
  neg: { title: 'Below zero', line: 'The books say less than nothing is on the shelf. Type what is there and tap ✓.', keys: ['soh', 'cntin', 'days', 'lastcnt'], how: [{ what: 'Stk', text: 'Below zero is impossible on a real shelf: a sale, bill or count is wrong or missing.' }] },
  over90: { title: 'Not counted for 90 days', line: 'Type what is on the shelf and tap ✓, or tap a row for its Count tab.', keys: ['soh', 'cntin', 'days', 'lastcnt', 'interval'], how: [{ what: 'Counted', text: 'The date it was last counted.' }] },
  never: { title: 'Never counted', line: 'Type what is on the shelf and tap ✓, or tap a row for its Count tab.', keys: ['soh', 'cntin', 'interval'], how: [{ what: 'Every', text: 'How often it should be counted.' }] },
  grpok: { title: 'Is the group right?', line: 'Look at each item\'s group. Change it if wrong, or tap ✔ if right.', keys: ['egrp', 'ptype'], how: [{ what: 'Group', text: 'Tap to change it.' }] },
  spok: { title: 'Is the price right?', line: 'Check each selling price is today\'s price. Change it if wrong, or tap ✔ if right.', keys: ['esp', 'acp', 'margin'], how: [{ what: 'SP', text: 'Tap to change it.' }] },
  acpeq: { title: 'Cost has no shared expenses', line: 'ACP equals VCP: no transport or other shared cost was added to the latest bill. Add it on the bill, or tap ✔ if there was none.', keys: ['vcpval', 'acp', 'sp'], how: [{ what: 'ACP', text: 'The bill cost plus its share of the bill\'s expenses.' }] },
  unkqty: { title: 'Quantity not recorded', line: 'A sale or bill for this item has no quantity. Open the ledger and enter it.', keys: ['soh', 'netq'], how: [{ what: 'Stk', text: 'Stock is off until the missing quantity is recorded.' }] },
  nophoto: { title: 'Add photos', line: 'Tap the 📷 to add a photo. The best sellers are first.', keys: ['photo', 'sold90', 'soh'], how: [{ what: 'Photo', text: 'Tap 📷 add to take the photo.' }, { what: 'Sold 90d', text: 'Units sold in the last 90 days: photograph the busiest items first.' }] },
  short: { title: 'Running out', line: 'Under 14 days of stock at the average rate. Tell Joe to reorder.', keys: ['soh', 'avgmo', 'daysleft'], how: [{ what: 'Left', text: 'Days the stock will last.' }] },
}
const WHY = (title: string, line: string): FixDef => ({ title, line, keys: ['why'], how: [{ what: 'What is wrong', text: 'The detail of this fix task on each item. Tap the row to open the item and fix it.' }] })
FIX.review = WHY('Items to review', 'Tap the item, check it is a real standalone item, and confirm or merge it.')
FIX.dup = WHY('Possible duplicates', 'Tap the item, check whether it is the same as another, and merge it if so.')
FIX.unlinked = WHY('Unlinked sales', 'Tap the item and link the sale to the right item.')
FIX.svc = WHY('Service violations', 'A service should have no stock counts, GMC use or bills. Tap the item to see which.')
FIX.empty = WHY('Empty data', 'Days with nothing in them. Tap the item and clear them.')
FIX.alias = WHY('Aliases to check', 'Tap the item and confirm the alias points to the right item.')
FIX.notes = WHY('Ledger notes to read', 'Tap the item, read its old-ledger notes, then mark them reviewed.')
FIX.gmcstock = WHY('GMC stock', 'The pack or sheet stock behind this service is low or empty. Tell Joe to restock.')
FIX.tpok = { title: 'Is the type right?', line: 'Look at each item\'s type (Good or Service). Change it if wrong, or tap ✔ if right.', keys: ['ptype', 'egrp'], how: [{ what: 'Type', text: 'Tap to change it.' }] }
FIX.pack = WHY('Pack usage over what was given', 'Count the packs to find a shortage, or a pack that was opened but never tapped in.')
const WHY_PATTERN: Record<string, string> = { review: 'NEEDS REVIEW', dup: 'DUPLICATE', unlinked: 'UNLINKED', svc: 'SERVICE VIOLATION', empty: 'EMPTY DATA', alias: 'ALIAS NEEDS CHECK', notes: 'LEDGER NOTES', gmcstock: 'GMC STOCK', pack: 'USAGE EXCEEDS PACK' }
// A flag law's key to the list's filter chip, so a "Today" chip lands on the right rows.
// A fix task and the check that goes with it: its "to confirm" side in the To do list (No group <-> Group right).
// Fix tasks whose figures are made on another page: their card has a button that opens that page, where the real fix is done.
const SOURCE_OF_CHIP: Record<string, 'bills' | 'log'> = { nocp: 'bills', acpeq: 'bills' }
// The column each fix task is centred on (the first column of the Tasks & Rules list), and the order the list follows. A fix with no column of its own names where its figures come from.
const FIX_COLUMN: Record<string, { label: string; ord: number }> = {
  nosp: { label: 'SP', ord: 1 }, spok: { label: 'SP', ord: 1 }, nogrp: { label: 'Group', ord: 2 }, grpok: { label: 'Group', ord: 2 }, tpok: { label: 'Type', ord: 3 }, svc: { label: 'Type', ord: 3 },
  due: { label: 'Count', ord: 4 }, neg: { label: 'Count', ord: 4 }, over90: { label: 'Count', ord: 4 }, never: { label: 'Count', ord: 4 },
  cost: { label: 'ACP', ord: 5 }, nocp: { label: 'ACP', ord: 5 }, acpeq: { label: 'ACP', ord: 5 }, vcp: { label: 'ACP', ord: 5 },
  loss: { label: 'Net', ord: 6 }, gain: { label: 'Net', ord: 6 }, empty: { label: 'Ledger', ord: 7 }, notes: { label: 'Ledger', ord: 7 },
  dup: { label: 'Item', ord: 8 }, review: { label: 'Item', ord: 8 }, alias: { label: 'Alias', ord: 9 }, nophoto: { label: 'Photo', ord: 10 },
  short: { label: 'Left', ord: 11 }, dead: { label: 'Sold', ord: 12 }, gmcstock: { label: 'GMC', ord: 13 }, pack: { label: 'GMC', ord: 13 },
}
const PAIR: Record<string, string> = { nogrp: 'grpok', nosp: 'spok' }
// A fix-task rule's flag key -> the Live chip whose ⓘ card shows it.
const FLAG_TO_FILTER: Record<string, string> = { needs_review: 'review', cost_gte_sp: 'cost', neg_soh: 'due', vcp_jump: 'vcp', no_sp: 'nosp', no_cp: 'nocp', no_group: 'nogrp', to_count: 'due', net_loss: 'loss', empty_row: 'empty', net_gain: 'gain', service_violation: 'svc', duplicates: 'dup', unlinked_named: 'unlinked', low_confidence_alias: 'alias', prezoho_notes: 'notes', gmc_overage: 'pack' }

// The Live page's second page: the sales analytics, and the stock analytics (what is slow, what it is worth, what is at zero, what sells least).
function LiveSide() {
  const [tab, setTab] = useState<'sales' | 'stock'>('sales')
  return (
    <div>
      <div className="flex gap-1 border-b border-gray-200 bg-white px-2 py-1.5">
        {([['sales', 'Sales'], ['stock', 'Stock']] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`chip-sm rounded-full px-3 py-1 text-[12px] font-bold ${tab === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{l}</button>)}
      </div>
      <PageAnalytics page={tab} />
    </div>
  )
}
// The Count page's second page: the count records, and the count analytics.
function CountSide({ h, back }: { h: HubCtx; back: () => void }) {
  const [tab, setTab] = useState<'records' | 'analytics'>('records')
  return (
    <div>
      <div className="flex gap-1 border-b border-gray-200 bg-white px-2 py-1.5">
        {([['records', 'Count records'], ['analytics', 'Analytics']] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`chip-sm rounded-full px-3 py-1 text-[12px] font-bold ${tab === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{l}</button>)}
      </div>
      {tab === 'records' ? <HubCountRecordsList h={h} onBack={back} /> : <PageAnalytics page="count" />}
    </div>
  )
}
export default function HubCatalogueList({ h }: { h: HubCtx }) {
  const { liveSortedCatalogueItems, liveCountStatus, liveLossByItemId, liveDuplicateItemIds, liveUnlinkedNamedIds, liveServiceViolationIdSet, liveNetGainByItemId, liveEmptyRowCountByItemId,
    liveSoldBelowCostDatesByItemId, liveVcpJumpDatesByItemId, liveGmcTargetStock, liveGmcOpenOverage, liveLowConfidenceAliasIds, livePrezohoNotesIds, openEditGridItem, setLiveGridEditStartTab,
    liveSalesCounts, liveLastCountDateByItemId, liveInlineQtyByItemId, setLiveInlineQtyByItemId, liveInlinePriceByItemId, setLiveInlinePriceByItemId, liveInlineCIDByItemId, setLiveInlineCIDByItemId, liveLabelByKey, setLiveLabelByKey,
    justTappedItemIds, session, custNameRef, miOn, setRegisterFor, liveSaving, recordInlineTap,
    liveSelectedIds, toggleLiveSelect, liveSaleType } = h
  const features = useFeatures()
  const countMode = !!h.countPage   // the Count page: this list with only the items to count, none of Live's selling controls
  const countModeRef = useRef(countMode); countModeRef.current = countMode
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
  // Item pictures in the list: each staff member's choice on this device (on by default).
  const [picsOn, setPicsOn] = useState(true)
  useEffect(() => { try { setPicsOn(localStorage.getItem('liveListPics') !== '0') } catch { /* ignore */ } }, [])
  const togglePics = () => setPicsOn(o => { const n = !o; try { localStorage.setItem('liveListPics', n ? '1' : '0') } catch { /* ignore */ } return n })
  // Last sold date and average monthly sales per item: the same cached bulk list the ledger summary reads (/api/items/sale-history).
  const [saleHist, setSaleHist] = useState<Map<number, { last: string; avg: number }>>(new Map())
  useEffect(() => {
    fetch('/api/items/sale-history').then(r => r.json())
      .then((d: { item_id: number; last_sale_date: string; avg_monthly_qty: number }[]) => setSaleHist(new Map((Array.isArray(d) ? d : []).map(x => [x.item_id, { last: x.last_sale_date, avg: Number(x.avg_monthly_qty) || 0 }]))))
      .catch(() => {})
  }, [])

  // Each item's count interval as the item's own page shows it (its "Count every" setting, or the app's choice when left on automatic).
  const { data: ciRaw } = useJson<Record<string, string>>('/api/items/count-intervals', {})
  const buildRow = (item: (typeof liveSortedCatalogueItems)[number]): Row => {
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
      interval: (item.count_interval ?? ciRaw?.[String(item.id)]) ? shortCountInterval(item.count_interval ?? ciRaw?.[String(item.id)]) : '', grp: String((item as { cf_group?: string | null }).cf_group ?? (item as { group?: string | null }).group ?? ''),
      vcplast: (liveVcpJumpDatesByItemId.get(item.id) ?? []).slice(-1)[0] ?? null, belowlast: (liveSoldBelowCostDatesByItemId.get(item.id) ?? []).slice(-1)[0] ?? null,
      flagtext: flags.map(f => f.replace(/^[^A-Za-z0-9]+/, '').replace(/\(.*$/, '').replace(/:.*$/, '').trim().toLowerCase()).join(' · '),
    }
  }
  const allRows: Row[] = useMemo(() => liveSortedCatalogueItems.map(buildRow), [ciRaw, liveSortedCatalogueItems, liveCountStatus, liveLossByItemId, liveSalesCounts, liveLastCountDateByItemId, saleHist, liveDuplicateItemIds, liveUnlinkedNamedIds, liveServiceViolationIdSet, liveNetGainByItemId, liveEmptyRowCountByItemId, liveSoldBelowCostDatesByItemId, liveVcpJumpDatesByItemId, liveGmcTargetStock, liveGmcOpenOverage, liveLowConfidenceAliasIds, livePrezohoNotesIds])
  // Every item's row, before the Filter and the search: the To do list counts these, so a Filter never hides a fix task.
  const chipRows: Row[] = useMemo(() => (h.liveAllItems.length === liveSortedCatalogueItems.length ? allRows : h.liveAllItems.map(it => buildRow(it as never))), [allRows, h.liveAllItems, liveSortedCatalogueItems.length]) // eslint-disable-line react-hooks/exhaustive-deps
  // The Count page lists only what is to be counted: items due a count, and anything below zero. Never services, never items that are not due.
  const rows: Row[] = useMemo(() => (countMode ? allRows.filter(r => r.item.product_type !== 'service' && (r.due || r.soh < 0 || r.flags.some(f => f.includes('NEGATIVE STOCK')))) : allRows), [allRows, countMode])

  const has = (r: Row, s: string) => r.flags.some(f => f.includes(s))
  // "Looked, it is fine": a check the Manager has confirmed stays off the list until something new happens to that item (its signature changes).
  // The columns' To fix settings (hold a header): existing fix tasks switched off, and the general "empty" cases switched on.
  const [colCfg, setColCfg] = useState<ColumnFixCfg>({ off: [], on: [], confirm: {} })
  useEffect(() => {
    const load = () => { fetch('/api/column-fixes', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const c = (j?.data ?? j)?.cfg; if (c) setColCfg({ off: c.off ?? [], on: c.on ?? [], confirm: c.confirm ?? {} }) }).catch(() => {}) }
    load(); window.addEventListener('column-fixes-saved', load); return () => window.removeEventListener('column-fixes-saved', load)
  }, [])
  const colOff = (k: string) => colCfg.off.includes(k)
  const { data: confRaw, reload: reloadConf } = useJson<{ rows?: { item_id: number; kind: string; signature: string }[]; data?: { rows?: { item_id: number; kind: string; signature: string }[] } }>('/api/item-confirmations', {})
  const { data: howRaw } = useJson<{ checks?: string[]; exclusions?: Record<string, FixExclusion>; data?: { checks?: string[]; exclusions?: Record<string, FixExclusion> } }>('/api/fix-howto', {})
  const exclusions = howRaw?.exclusions ?? howRaw?.data?.exclusions ?? {}   // setting fix_exclusions: rows each fix task leaves out
  const exRow = (r: Row) => { const cd = (r.item as { count_cadence_days?: number | null }).count_cadence_days; return { id: Number(r.item.id), type: String(r.item.product_type ?? 'goods'), gmc: String((r.item as { gmc_type?: string }).gmc_type ?? ''), group: r.grp, soh: r.soh, every: cd === 1 || (!cd && r.interval === 'DL') ? 'daily' : cd ? String(cd) : 'auto' } }
  const leftOut = (chip: string, r: Row) => isExcluded(exclusions[`live|${chip}`], exRow(r))
  const tpokOn = !!colCfg.confirm?.ptype?.on
  const checkKinds = [...(howRaw?.checks ?? howRaw?.data?.checks ?? []).filter(k => k.startsWith('live|')).map(k => k.slice(5)), ...(tpokOn ? ['tpok'] : [])]
  const confRows = (confRaw?.rows ?? confRaw?.data?.rows ?? []) as { item_id: number; kind: string; signature: string; at?: string; by?: string; note?: string }[]
  const confMap = new Map(confRows.map(c => [`${c.item_id}|${c.kind}`, c.signature]))
  const confAt = new Map(confRows.map(c => [`${c.item_id}|${c.kind}`, String(c.at ?? '').slice(0, 10)]))
  const sigOf = (kind: string, r: Row) => kind === 'grpok' ? r.grp : kind === 'tpok' ? String(r.item.product_type ?? 'goods') : kind === 'spok' ? String(r.item.selling_price) : kind === 'acpeq' ? `${r.acp}|${r.item.cost_price}` : kind === 'vcp' ? `${r.vcp}|${r.vcplast ?? ''}` : kind === 'loss' ? String(Math.round(r.loss * 100)) : kind === 'dead' || kind === 'short' ? String(Math.round(r.soh * 100)) : `${r.why ?? ''}|${r.flags.join(',')}`
  // A confirmation can expire and the checks can be limited to so many items a day (the column's settings: hold its header). Deferred items count as done for now.
  const CONF_COL: Record<string, string> = { grpok: 'egrp', spok: 'esp', tpok: 'ptype' }
  const todayKey = new Date().toISOString().slice(0, 10)
  const capRef = useRef(new Map<string, Set<number>>())
  const confirmedRaw = (kind: string, r: Row) => {
    if (confMap.get(`${r.item.id}|${kind}`) !== sigOf(kind, r)) return false
    const cc = colCfg.confirm?.[CONF_COL[kind]], at = confAt.get(`${r.item.id}|${kind}`)
    return !(cc && cc.days > 0 && at && (Date.parse(todayKey) - Date.parse(at)) / 864e5 >= cc.days)
  }
  const confirmed = (kind: string, r: Row) => { const raw = confirmedRaw(kind, r); if (raw) return true; const a = capRef.current.get(kind); return !!a && !a.has(Number(r.item.id)) }
  // The To count task's settings (long press Count every, or Settings > Automatic counting): on or off, and how many days overdue before an item counts.
  const [fixCfg, setFixCfg] = useState({ fixOn: true, fixOverdueDays: 0 })
  useEffect(() => {
    const load = () => { fetch('/api/count-criteria', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const c = (j?.data ?? j)?.criteria; if (c) setFixCfg({ fixOn: c.fixOn !== false, fixOverdueDays: Number(c.fixOverdueDays) || 0 }) }).catch(() => {}) }
    load(); window.addEventListener('count-criteria-saved', load); return () => window.removeEventListener('count-criteria-saved', load)
  }, [])
  const fixAfter = fixCfg.fixOverdueDays
  const FILTERS: { key: string; label: string; kind: 'flag' | 'info'; test: (r: Row) => boolean }[] = [
    { key: 'due', kind: 'flag', label: 'To count', test: r => fixCfg.fixOn && r.item.product_type !== 'service' && ((r.due && (r.days == null || r.days >= fixAfter)) || r.soh < 0 || has(r, 'NEGATIVE STOCK')) },   // to count: due or overdue, plus anything below zero (the Count page only)
    { key: 'neg', kind: 'flag', label: 'Negative', test: r => r.item.product_type !== 'service' && (has(r, 'NEGATIVE STOCK') || r.soh < 0) },
    { key: 'over90', kind: 'flag', label: 'Over 90d', test: r => r.item.product_type !== 'service' && r.days != null && r.days >= 90 },
    { key: 'never', kind: 'flag', label: 'Never counted', test: r => r.item.product_type !== 'service' && r.due && !r.lastcnt },
    { key: 'loss', kind: 'flag', label: 'Loss', test: r => r.loss > 0 },
    { key: 'cost', kind: 'flag', label: 'ACP above SP', test: r => has(r, 'ACP > SP') },
    { key: 'below', kind: 'flag', label: 'Below cost', test: r => has(r, 'SOLD BELOW COST') },
    { key: 'vcp', kind: 'flag', label: 'VCP ↑', test: r => has(r, 'VCP JUMP') },
    { key: 'review', kind: 'flag', label: 'Review', test: r => has(r, 'NEEDS REVIEW') },
    { key: 'nosp', kind: 'flag', label: 'No SP', test: r => !colOff('nosp') && r.nosp },
    { key: 'nocp', kind: 'flag', label: 'No CP', test: r => r.nocp },
    { key: 'nogrp', kind: 'flag', label: 'No group', test: r => !colOff('nogrp') && r.nogrp },
    { key: 'dup', kind: 'flag', label: 'Dupes', test: r => has(r, 'DUPLICATE') },
    { key: 'unlinked', kind: 'flag', label: 'Unlinked', test: r => has(r, 'UNLINKED') },
    { key: 'svc', kind: 'flag', label: 'Service', test: r => has(r, 'SERVICE VIOLATION') },
    { key: 'gain', kind: 'flag', label: 'Gain', test: r => has(r, 'NET GAIN') },
    { key: 'empty', kind: 'flag', label: 'Empty', test: r => has(r, 'EMPTY DATA') },
    { key: 'alias', kind: 'flag', label: 'Alias', test: r => has(r, 'ALIAS NEEDS CHECK') },
    { key: 'notes', kind: 'flag', label: 'Notes', test: r => has(r, 'LEDGER NOTES') },
    { key: 'gmcstock', kind: 'flag', label: 'GMC low', test: r => has(r, 'GMC STOCK') },
    { key: 'pack', kind: 'flag', label: 'Pack', test: r => has(r, 'USAGE EXCEEDS PACK') },
    { key: 'dead', kind: 'flag', label: 'Dead', test: r => r.item.product_type !== 'service' && r.soh > 0 && (r.lastsold == null || r.lastsold > 60) },
    { key: 'grpok', kind: 'flag', label: 'Group right', test: r => !!r.grp },
    { key: 'spok', kind: 'flag', label: 'SP right', test: r => r.sp > 0 },
    { key: 'acpeq', kind: 'flag', label: 'ACP = VCP', test: r => r.item.product_type !== 'service' && r.acp > 0 && Math.abs(r.acp - Number(r.item.cost_price ?? 0)) < 0.005 },
    { key: 'unkqty', kind: 'flag', label: 'Unknown qty', test: r => h.liveUnknownQtyIds.has(r.item.id) },
    { key: 'nophoto', kind: 'flag', label: 'No photo', test: r => !colOff('nophoto') && !r.photo },
    { key: 'short', kind: 'flag', label: 'Low stock', test: r => r.daysleft != null && r.daysleft < 14 },
    ...(tpokOn ? [{ key: 'tpok', kind: 'flag' as const, label: 'Type right', test: (_r: Row) => true }] : []),
    ...((): { key: string; kind: 'flag'; label: string; test: (r: Row) => boolean }[] => {
      const goods = (r: Row) => r.item.product_type !== 'service'
      const it = (r: Row) => r.item as { units_per_pack?: unknown; derived_from_item_id?: unknown }
      const blank = (v: unknown) => v == null || String(v).trim() === ''
      const T: Record<string, (r: Row) => boolean> = {
        empty_unit: r => goods(r) && blank(infoVal('unit', r)), empty_upp: r => goods(r) && blank(it(r).units_per_pack), empty_tunit: r => blank(infoVal('tunit', r)),
        empty_gmc: r => goods(r) && blank(infoVal('gmc', r)), empty_packof: r => blank(it(r).derived_from_item_id), empty_pack: r => goods(r) && blank(it(r).units_per_pack) && blank(infoVal('unit', r)),
      }
      return Object.values(COLUMN_FIXES).filter(f => f.generic && colCfg.on.includes(f.chip) && T[f.chip]).map(f => ({ key: f.chip, kind: 'flag' as const, label: `${f.label} empty`, test: T[f.chip] }))
    })(),
  ]
  {
    const m = new Map<string, Set<number>>()
    for (const kind of Object.keys(CONF_COL)) {
      const cc = colCfg.confirm?.[CONF_COL[kind]], f = FILTERS.find(x => x.key === kind)
      if (!cc || !cc.perDay || !f || !checkKinds.includes(kind)) continue
      const cands = allRows.filter(r => f.test(r) && !confirmedRaw(kind, r)).sort((a, b) => (confAt.get(`${a.item.id}|${kind}`) ?? '').localeCompare(confAt.get(`${b.item.id}|${kind}`) ?? ''))
      const doneToday = confRows.filter(c => c.kind === kind && String(c.at ?? '').slice(0, 10) === todayKey).length
      m.set(kind, new Set(cands.slice(0, Math.max(0, cc.perDay - doneToday)).map(r => Number(r.item.id))))
    }
    capRef.current = m
  }
  // The flags that are not about one item on this list (the old Flags page rows): tapping one opens the page where it is fixed, with the same count the Flags page showed.
  const vc = h.violationCounts as Record<string, number>
  // Only what has no list of its own is signposted here. Bills, Expenses, Customers, Vendors, and the day flags (no cash, dupes, walk-in) show as chips on their own pages;
  // missing days and cash at bank by the week are on the Sales Log and Cash left pages.
  const EXTRAS: { key: string; label: string; n: number; go: () => void }[] = []   // nothing is left "elsewhere": every fix task has its own place in the To do list
  const ctl = useRef<((k: string) => void) | null>(null)   // lets the Today strip set the active chip
  useEffect(() => { const f = (e: Event) => { const k = String((e as CustomEvent).detail ?? ''); ctl.current?.(k) }; window.addEventListener('live-chip', f); return () => window.removeEventListener('live-chip', f) }, [])
  const whoOn = !miOn && !!features.live_who
  const W_NAME = picsOn ? W_NAME_PIC : W_NAME_BASE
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
        return { key: i.key, title: i.title, done: i.state === 'done' || /done, more are welcome/.test(i.title), filter: fk ? (FLAG_TO_FILTER[fk] ?? 'all') : /count/i.test(i.title) ? 'due' : '' }
      }))
      setMoreInWaiting(items.filter(i => i.category !== 'Flag' && i.category !== 'Weekly target' && i.state !== 'done' && i.urgency !== 'later').length)
    }).catch(() => {})
    load()
    const onVis = () => { if (document.visibilityState === 'visible') load() }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  // A photo (17 Dec 2026 owner): tap it to zoom in and out; tap a missing one (📷) to add a photo (take one, upload one or find one on the web).
  const [zoom, setZoom] = useState<{ src: string; name: string; in: boolean } | null>(null)
  const [photoFor, setPhotoFor] = useState<{ id: number; name: string; group: string | null } | null>(null)
  const photoTap = (item: { id: number; name: string }, img: string | null | undefined, group: string | null | undefined) => (e: React.MouseEvent) => { e.stopPropagation(); if (img) setZoom({ src: img, name: item.name, in: false }); else setPhotoFor({ id: item.id, name: item.name, group: group ?? null }) }
  const open = (id: number, tab: 'stock' | 'count' | 'overview' | 'photo') => (e: React.MouseEvent) => { e.stopPropagation(); setLiveGridEditStartTab(tab); openEditGridItem(id) }
  const shortDate = (iso: string) => { const d = new Date(iso.slice(0, 10) + 'T00:00:00Z'); return `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]}` }
  const dash = <span className="text-gray-300">—</span>

  // One cell of the figure pages (the engine asks for it by column key).
  // A missing price or group is typed or chosen in the row itself (the item's other fields are left as they are), and the list reads the item again.
  const saveItem = async (id: number, body: Record<string, unknown>) => { const e = await patchRecord(`/api/items/${id}`, body, [], 'PUT'); if (!e) await h.loadLiveItems(1); return e }
  const groupOptions: [string, string][] = (h.liveGroups as string[]).map(g => [g, g])
  // The item's own details (the Details tab), as columns on the "About the item" page.
  const INFO_KEYS = ['ptype', 'vcpval', 'unit', 'upp', 'tunit', 'gmc', 'packof']
  const infoVal = (key: string, r: Row): string | number | null => {
    const it = r.item as unknown as Record<string, unknown>
    switch (key) {
      case 'ptype': return it.product_type === 'service' ? 'Service' : 'Good'
      case 'vcpval': return it.cost_price == null ? null : Number(it.cost_price)
      case 'unit': return (it.unit_name as string) || null
      case 'upp': { const n = Number(it.units_per_pack); return it.derived_from_item_id || n > 1 ? n : null }
      case 'tunit': return it.unit_time_seconds == null ? null : Number(it.unit_time_seconds)
      case 'gmc': return (it.gmc_type as string) || null
      case 'packof': return (it.derived_from_name as string) || null
    }
    return null
  }
  const GMC_LABEL: Record<string, string> = { '': 'None', gmc: 'GMC only', service_using_gmc: 'Service using a GMC', service_no_gmc: 'Service, no GMC', pack_to_gmc: 'Pack to GMC' }
  const CADENCE: [string, string][] = [['auto', 'Automatic'], ['1', 'Daily'], ['3', 'Every 3 days'], ['7', 'Every 7 days'], ['15', 'Every 15 days'], ['30', 'Every 30 days'], ['45', 'Every 45 days'], ['x', 'Not counted…']]
  const packOptions: [string, string][] = useMemo(() => liveSortedCatalogueItems.filter(i => i.product_type !== 'service').map(i => [String(i.id), i.name] as [string, string]).sort((a, b) => a[1].localeCompare(b[1])), [liveSortedCatalogueItems])
  const statCell = (key: string, r: Row): ReactNode => {
    const item = r.item, goods = item.product_type !== 'service'
    switch (key) {
      case 'photo': return <button type="button" onClick={photoTap(item, (item as { image_url?: string | null }).image_url, r.grp)} aria-label={`Photo of ${item.name}`} className={`chip-sm !min-h-0 rounded-full px-2 text-[11px] font-bold leading-5 ${r.photo ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{r.photo ? '✓ yes' : '📷 add'}</button>
      case 'soh': return <span className={goods && r.soh < 0 ? 'font-bold text-red-600' : 'text-gray-800'}>{goods ? Math.ceil(r.soh) : '—'}</span>
      case 'days': return r.due ? <button type="button" onClick={open(item.id, 'count')} className={`font-extrabold ${r.overdue ? 'text-red-600' : 'text-amber-600'}`}>⏱{r.days != null && r.days > 0 ? `${r.days}d` : 'now'}</button> : dash
      case 'lastsold': return !goods ? '—' : r.lastsold == null ? <span className="text-gray-400">never</span> : <span className={r.lastsold > 60 ? 'font-semibold text-amber-600' : 'text-gray-700'}>{r.lastsold === 0 ? 'today' : `${r.lastsold}d`}</span>
      case 'avgmo': return goods ? (r.avgmo === 0 ? dash : <span className="text-gray-700">{Math.round(r.avgmo * 10) / 10}</span>) : '—'
      case 'daysleft': return r.daysleft == null ? dash : <span className={r.daysleft < 14 ? 'font-bold text-red-600' : 'text-gray-700'}>{r.daysleft > 999 ? '999+' : `${r.daysleft}d`}</span>
      case 'acp': return goods ? (r.acp > 0 ? <span className="text-green-700">{formatACP(item.acp_price ?? item.cost_price)}</span> : <InlineField kind="number" placeholder="cost" save={v => saveItem(item.id, { purchase_rate: Number(v) })} />) : '—'
      case 'sp': return r.sp > 0 ? <span className="text-blue-700">{formatPrice(item.selling_price)}</span> : <InlineField kind="number" placeholder="price" save={v => saveItem(item.id, { selling_rate: Number(v) })} />
      case 'margin': return r.margin == null ? '—' : <span className={r.margin <= 0 ? 'font-bold text-red-600' : r.margin < 15 ? 'font-semibold text-amber-600' : 'text-gray-700'}>{r.margin}%</span>
      case 'netc': return r.netc === 0 ? dash : <button type="button" onClick={open(item.id, 'stock')} className={`font-bold ${r.netc > 0 ? 'text-red-600' : 'text-green-600'}`}>{r.netc > 0 ? '-' : '+'}{Math.round(Math.abs(r.netc)).toLocaleString('en-GH')}</button>
      case 'flcost': return r.flcost ? <button type="button" onClick={open(item.id, 'stock')} className="font-bold text-orange-600">⚠</button> : dash
      case 'vcp': return r.vcp ? <button type="button" onClick={open(item.id, 'stock')} className="font-bold text-orange-600">{r.vcp}</button> : dash
      case 'below': return r.below ? <button type="button" onClick={open(item.id, 'stock')} className="font-bold text-purple-700">{r.below}</button> : dash
      case 'missing': return r.missing ? <button type="button" onClick={open(item.id, 'photo')} className="font-bold text-red-600">⚠</button> : dash
      case 'review': return r.review ? <span className="font-bold text-fuchsia-700">⚠</span> : dash
      case 'netq': return r.netq === 0 ? dash : <span className={r.netq > 0 ? 'font-semibold text-red-600' : 'font-semibold text-green-600'}>{r.netq > 0 ? '-' : '+'}{Math.round(Math.abs(r.netq) * 100) / 100}</span>
      case 'tied': return goods && r.tied > 0 ? <span className="font-semibold text-gray-800">{Math.round(r.tied).toLocaleString('en-GH')}</span> : '—'
      case 'lastcnt': return r.lastcnt ? <span className="text-gray-700">{shortDate(r.lastcnt)}</span> : <span className="text-red-600">never</span>
      case 'interval': return r.interval ? <span className="text-gray-600">{r.interval}</span> : '—'
      case 'grp': return r.grp ? <span className="block truncate text-gray-700">{r.grp}</span> : <InlineField kind="select" placeholder="group?" options={groupOptions} save={v => saveItem(item.id, { cf_group: v })} />
      case 'vcplast': return r.vcplast ? <span className="text-gray-700">{shortDate(r.vcplast)}</span> : '—'
      case 'belowlast': return r.belowlast ? <span className="text-gray-700">{shortDate(r.belowlast)}</span> : '—'
      case 'egrp': return <EditCell kind="select" value={r.grp ?? ''} shown={r.grp || 'none'} options={[['', 'No group'], ...groupOptions]} save={v => saveItem(item.id, { cf_group: v || null })} />
      case 'esp': return <EditCell kind="number" value={String(item.selling_price ?? '')} shown={r.sp > 0 ? formatPrice(item.selling_price) : 'none'} save={v => saveItem(item.id, { selling_rate: Number(v) })} />
      case 'ptype': return <EditCell kind="select" value={goods ? 'goods' : 'service'} shown={goods ? 'Good' : 'Service'} options={[['goods', 'Good'], ['service', 'Service']]} save={v => saveItem(item.id, { product_type: v })} />
      case 'pack': return <span className="flex w-full min-w-0 items-center gap-0.5"><span className="w-9 shrink-0"><EditCell kind="number" value={String((item as { units_per_pack?: unknown }).units_per_pack ?? '')} shown={String(infoVal('upp', r) ?? '—')} save={v => saveItem(item.id, { units_per_pack: v === '' ? null : Number(v) })} /></span><span className="min-w-0 flex-1"><EditCell kind="text" value={String(infoVal('unit', r) ?? '')} shown={String(infoVal('unit', r) ?? '—')} save={v => saveItem(item.id, { unit_name: v || null })} /></span></span>
      case 'unit': return <EditCell kind="text" value={String(infoVal('unit', r) ?? '')} shown={String(infoVal('unit', r) ?? '—')} save={v => saveItem(item.id, { unit_name: v || null })} />
      case 'upp': return <EditCell kind="number" value={String((item as { units_per_pack?: unknown }).units_per_pack ?? '')} shown={String(infoVal('upp', r) ?? '—')} save={v => saveItem(item.id, { units_per_pack: v === '' ? null : Number(v) })} />
      case 'tunit': return <EditCell kind="number" value={String(infoVal('tunit', r) ?? '')} shown={infoVal('tunit', r) == null ? '—' : `${infoVal('tunit', r)}s`} save={v => saveItem(item.id, { unit_time_seconds: v === '' ? null : Number(v) })} />
      case 'gmc': return <EditCell kind="select" value={String(infoVal('gmc', r) ?? '')} shown={GMC_LABEL[String(infoVal('gmc', r) ?? '')] ?? '—'} options={Object.entries(GMC_LABEL) as [string, string][]} save={v => saveItem(item.id, { gmc_type: v })} />
      case 'packof': return <EditCell kind="select" value={String((item as { derived_from_item_id?: unknown }).derived_from_item_id ?? '')} shown={String(infoVal('packof', r) ?? '—')} options={[['', 'Not from a pack'], ...packOptions]} save={v => saveItem(item.id, { derived_from_item_id: v ? Number(v) : null })} />
      case 'eint': {
        if (!goods) return '—'
        // "Count every" (15 Dec 2026): only how often the item is counted, in plain words; when it was last counted is the Counted column. Automatic stays, and
        // shows what the app chose ("Auto · 15 days"); what Automatic means is set in Settings > Automatic counting.
        const it2 = item as { count_cadence_days?: number | null; count_excluded?: boolean }, cd = it2.count_cadence_days
        const cur = it2.count_excluded ? 'x' : cd ? String(cd) : 'auto'
        const chosen = r.interval === 'DL' ? 'Daily' : r.interval === 'DM' ? 'Dormant' : r.interval === 'NC' ? 'Not counted' : /^\d+D$/.test(r.interval) ? `${r.interval.slice(0, -1)} days` : ''
        const options: [string, string][] = CADENCE.some(([k]) => k === cur) ? CADENCE : [...CADENCE, [cur, `Every ${cur} days`]]
        return <EditCell kind="select" value={cur} shown={cur === 'x' ? 'Not counted' : cur === '1' ? 'Daily' : cur === 'auto' ? (chosen ? `Auto · ${chosen}` : 'Auto') : `${cur} days`} options={options} save={v => {
        if (v === 'x') { const why = window.prompt(`Why is "${item.name}" not counted?`, ''); if (!why) return Promise.resolve('A reason is needed.'); return saveItem(item.id, { count_excluded: true, count_excluded_reason: why }) }
        return saveItem(item.id, { count_excluded: false, count_cadence_days: v === 'auto' ? null : Number(v) })
      }} /> }
      case 'cntin': return null
      case 'vcpval': { const v = infoVal(key, r); return v == null || v === '' ? dash : <span className="block truncate text-gray-700" title="From the latest bill">{formatPrice(Math.round(Number(v) * 100) / 100)}</span> }
      case 'sold90': return r.sold90 > 0 ? <span className="font-semibold text-blue-700">{r.sold90 > 999 ? '999+' : r.sold90}</span> : dash
      case 'flagtext': return <span className="block truncate text-left text-[11px] text-orange-800" title={r.flagtext}>{r.flagtext || '—'}</span>
      default:
        if (key.startsWith('why_')) {
          const pat = WHY_PATTERN[key.slice(4)] ?? '\u0000'
          return <span className="line-clamp-2 block text-left text-[11px] leading-tight text-orange-800">{r.flags.filter(f => f.includes(pat)).map(f => f.replace(/^[^A-Za-z0-9]+/, '').trim()).join(' · ') || '—'}</span>
        }
        return null
    }
  }
  const sortVal = (key: string, r: Row): number | string | null => {
    if (INFO_KEYS.includes(key)) return infoVal(key, r)
    if (key === 'egrp') return r.grp ?? ''
    if (key === 'photo') return r.photo ? 1 : 0
    if (key === 'esp') return r.sp
    if (key === 'eint') { const v = r.interval ?? ''; return v === 'DL' ? 1 : v === 'DM' ? 9998 : v === 'NC' ? 9999 : /^\d+D$/.test(v) ? Number(v.slice(0, -1)) : null }
    if (key.startsWith('why_')) return null
    const raw = (r as unknown as Record<string, unknown>)[key]
    return typeof raw === 'boolean' ? Number(raw) : (raw as number | string | null | undefined) ?? null
  }

  // The description the engine draws from.
  const cols: Record<string, EngineCol<Row>> = (() => {   // rebuilt on every draw so the cells always use the latest handlers
    const o: Record<string, EngineCol<Row>> = {}
    for (const [k, c] of Object.entries(COLS)) o[k] = { label: c.label, w: c.w, tip: c.tip, align: ['egrp', 'ptype', 'esp', 'unit', 'upp', 'tunit', 'gmc', 'packof', 'eint', 'pack'].includes(k) ? 'left' as const : undefined, render: r => statCell(k, r), sort: r => sortVal(k, r), ...(k === 'eint' ? { settings: { event: 'open-count-criteria', label: 'Automatic counting' } } : COLUMN_FIXES[k] ? { settings: { event: 'open-column-settings', label: `${COLUMN_FIXES[k].label}: To fix`, detail: { col: k } } } : {}), ...(ORIGIN[k] ? { origin: { made: ORIGIN[k].made, links: ORIGIN[k].links.map(l => ({ label: l.label, go: () => { if (l.go === 'count') h.openCountList(); else (h as never as { jumpToLiveSaleTab: (v: string) => void }).jumpToLiveSaleTab(l.go) } })) } } : {}) }
    for (const k of Object.keys(WHY_PATTERN)) o['why_' + k] = { label: 'What is wrong', w: 200, tip: 'The detail of this fix task on the item', render: r => statCell('why_' + k, r) }
    for (const k of checkKinds) {
      const nm = FILTERS.find(f => f.key === k)?.label ?? k
      o['cf_' + k] = { label: `${nm} ✔`, w: 78, tip: `${nm}: the date the Manager last confirmed it fine. "back" means something new happened after that, so it needs another look.`,
        render: r => { const at = confAt.get(`${r.item.id}|${k}`); if (!at) return <span className="text-gray-300">—</span>; return confirmed(k, r) ? <span className="font-semibold text-green-700">{at.slice(5)}</span> : <span className="font-bold text-red-600">back</span> },
        sort: r => confAt.get(`${r.item.id}|${k}`) ?? '' }
    }
    o.cntin = { label: 'Count', w: 112, fixed: true, tip: 'Type what you counted on the shelf, then tap ✓', render: r => {
      const id = r.item.id
      if (r.item.product_type === 'service') return <span className="text-[11px] text-gray-400">service</span>
      return <span className="flex w-full items-center gap-1" onClick={e => e.stopPropagation()}>
        <label className={`${boxCls} min-w-[58px] flex-1`}><input type="number" inputMode="decimal" min="0" placeholder="Count" disabled={!session || countBusy === id} value={countVals[id] ?? ''}
          onChange={e => setCountVals(prev => ({ ...prev, [id]: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') void saveCount(id) }} className={inpCls} /></label>
        <button type="button" disabled={!session || countBusy === id || (countVals[id] ?? '') === ''} onClick={() => void saveCount(id)} aria-label={`Save the count for ${r.item.name}`}
          className="!min-h-0 !min-w-0 !h-[22px] !w-[22px] flex shrink-0 grow-0 items-center justify-center rounded-full bg-green-600 p-0 text-[12px] font-bold leading-none text-white disabled:opacity-30">✓</button>
      </span>
    } }
    o.ok = { label: 'Looked', w: 96, tip: 'Looked at it and it is fine: it stays off the list until something new happens to this item', render: r => {
      const todo = FILTERS.filter(f => checkKinds.includes(f.key) && f.test(r) && !confirmed(f.key, r))
      if (todo.length === 0) return <span className="text-gray-300">—</span>
      return <span className="flex flex-nowrap gap-0.5 overflow-hidden" onClick={e => e.stopPropagation()}>{todo.map(f => <button key={f.key} type="button" onClick={async () => {
        const note = window.prompt(`${f.label}: ${r.item.name}\nLooked, and it is fine. Add a short note (optional):`, '')
        if (note === null) return
        const res = await fetch('/api/item-confirmations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ item_id: r.item.id, kind: f.key, signature: sigOf(f.key, r), note }) })
        if (!res.ok) { const d = await res.json().catch(() => ({})); window.alert((d as { error?: string }).error ?? 'Could not save.'); return }
        dropJson('/api/item-confirmations'); reloadConf()
      }} className="!min-h-0 !h-[18px] shrink-0 whitespace-nowrap rounded-full bg-green-600 px-1.5 py-0 text-[10px] font-bold leading-none text-white">✔ {f.label}</button>)}</span>
    } }
    return o
  })()
  // The Waiting page needs each fix task's open rows, but only this list can work them out (they come from the rows on screen). So the list reports them, once its figures change: the server keeps them for the Waiting pages.
  const excludeOptions = useMemo(() => ({
    types: Array.from(new Set(allRows.map(r => String(r.item.product_type ?? 'goods')))).sort(),
    gmc: Array.from(new Set(allRows.map(r => String((r.item as { gmc_type?: string }).gmc_type ?? '')).filter(Boolean))).sort(),
    groups: Array.from(new Set(allRows.map(r => r.grp || '(no group)'))).sort(),
    items: allRows.map(r => ({ id: Number(r.item.id), name: String(r.item.name ?? '') })),
  }), [allRows])
  const reportedRef = useRef('')
  useEffect(() => {
    if (countMode || !session || allRows.length === 0) return
    const payload: Record<string, { label: string; ids: number[] }> = {}
    for (const f of FILTERS) {
      if (['neg', 'over90', 'never', 'grpok', 'spok', 'due', 'vcp', 'below', 'unlinked', 'unkqty'].includes(f.key)) continue
      const test = checkKinds.includes(f.key) ? (r: Row) => f.test(r) && !confirmed(f.key, r) && !leftOut(f.key, r) : (r: Row) => f.test(r) && !leftOut(f.key, r)
      payload[f.key] = { label: f.label, ids: allRows.filter(r => test(r)).map(r => Number(r.item.id)).filter(Number.isFinite).sort((a, b) => a - b) }
    }
    const sig = JSON.stringify(Object.entries(payload).map(([k, v]) => [k, v.ids.length, v.ids[0] ?? 0, v.ids[v.ids.length - 1] ?? 0]))
    if (sig === reportedRef.current) return
    const t = setTimeout(() => { reportedRef.current = sig; void fetch('/api/fix-counts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ list: 'live', chips: payload }) }).catch(() => {}) }, 5000)
    return () => clearTimeout(t)
  }, [allRows, session, countMode, confRows.length, JSON.stringify(exclusions)]) // eslint-disable-line react-hooks/exhaustive-deps
  const pages: EnginePage[] = useMemo(() => countMode ? [
    { title: 'Count these', line: 'Below-zero items first, then the most overdue. Type what is on the shelf and tap ✓.', keys: [], custom: true, how: [{ what: 'Stk', text: 'What the books say is on the shelf (red when below zero).' }, { what: 'Count', text: 'Type what you counted, then tap ✓ or press Enter. A loss needs a reason; a pack must be counted too.' }] },
    { title: 'Last counts', line: 'When each was last counted and how often it should be.', keys: ['soh', 'days', 'lastcnt', 'interval'], how: [{ what: 'Cnt', text: 'Days the count is overdue.' }, { what: 'Counted', text: 'The date it was last counted.' }, { what: 'Every', text: 'How often it should be counted.' }] },
  ] : [
    { title: STORY[0].title, line: PAGE_HELP[0].line, keys: [], how: PAGE_HELP[0].how, custom: true },
    ...STORY.slice(1).map((s2, i) => ({ title: s2.title, line: PAGE_HELP[i + 1].line, keys: s2.keys as string[], how: PAGE_HELP[i + 1].how, wide: !!s2.wide })),
  ], [countMode])
  const COUNT_KEYS = ['due', 'neg', 'over90', 'never']
  const liveFilterRef = useRef('all')   // the chip that is on: a row tapped from a count task opens the item on its Count tab
  // What each "Show" filter means (the ⓘ in the list).
  const ABOUT: Record<string, string> = {
    loss: 'Items that were counted short at some time (stock that went missing). Most loss first. The Manager reviews these.',
    dead: 'In stock, but not sold for over 60 days, or never sold. Decide with the Manager: sell it, discount it, or write it off.',
    short: 'Stock will run out in under 14 days at the item\'s average sales rate. Time to order.',
    gmcstock: 'Stock kept for use in the shop (GMC) that is running low.',
  }
  // On Live, Negative / Over 90d / Never counted are not separate tasks: they are rows of To count.
  const chips: EngineChip<Row>[] = FILTERS.filter(f => countMode ? COUNT_KEYS.includes(f.key) : !['due', 'neg', 'over90', 'never', 'vcp', 'below', 'unlinked', 'unkqty'].includes(f.key)).map(f => {
    const fx = countMode ? undefined : FIX[f.key]
    return { key: f.key, label: f.label, level: 'items', kind: f.kind, about: ABOUT[f.key], pair: PAIR[f.key],  tool: f.key === 'due' ? { icon: '📋', label: 'Count records and history', onClick: () => { setRecMode('list'); setRecordsOpen(true) } } : undefined, test: checkKinds.includes(f.key) ? (r: Row) => f.test(r) && !confirmed(f.key, r) && !leftOut(f.key, r) : (r: Row) => f.test(r) && !leftOut(f.key, r), sort: FIX_SORT[f.key] ?? (f.key === 'neg' ? { key: 'soh', dir: 1 } : f.key === 'over90' ? { key: 'dueorder', dir: -1 } : undefined),
      fix: fx ? { title: fx.title, line: fx.line, keys: [...fx.keys.map(k => (k === 'why' ? 'why_' + f.key : k)), ] as string[], how: fx.how } : undefined }
  })

  const boxCls = 'min-w-0 h-5 rounded border border-gray-300 bg-white px-1 py-0 flex items-center gap-0.5 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-200'
  const inpCls = '!min-h-0 h-4 w-full min-w-0 p-0 text-[11px] leading-none font-semibold text-gray-900 outline-none bg-transparent disabled:opacity-50 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none'
  const [countVals, setCountVals] = useState<Record<number, string>>({})
  const [countBusy, setCountBusy] = useState<number | null>(null)
  const saveCount = async (id: number) => {
    const v = countVals[id]; if (v === undefined || v === '') return
    setCountBusy(id)
    const ok = await h.recordCountDirect(id, v)
    setCountBusy(null)
    if (ok) setCountVals(prev => { const n = { ...prev }; delete n[id]; return n })
  }
  const countHeader = (
    <>
      <span className="shrink-0 px-0.5 text-right text-[11px] font-bold uppercase text-gray-500" style={{ width: 46 }}>Stk</span>
      <span className="flex-1 px-1 text-[11px] font-bold uppercase text-gray-500" title="Type what you counted on the shelf">Count</span>
      <span className="shrink-0" style={{ width: W_TICK }} />
    </>
  )
  const countCell = (r: Row): ReactNode => {
    const id = r.item.id, service = r.item.product_type === 'service'
    return (
      <>
        <span className={`shrink-0 px-0.5 text-right font-semibold ${r.soh < 0 ? 'text-red-600' : 'text-gray-800'}`} style={{ width: 46 }}>{service ? '—' : r.soh}</span>
        <span className="flex-1 px-1" onClick={e => e.stopPropagation()}>
          {service ? <span className="text-[11px] text-gray-400">service</span> : (
            <label className={boxCls}>
              <input type="number" inputMode="decimal" min="0" placeholder="Count" disabled={!session || countBusy === id} value={countVals[id] ?? ''}
                onChange={e => setCountVals(prev => ({ ...prev, [id]: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter') void saveCount(id) }}
                className={inpCls} />
            </label>)}
        </span>
        <span className="flex shrink-0 items-center justify-center" style={{ width: W_TICK }} onClick={e => e.stopPropagation()}>
          {!service && <button type="button" disabled={!session || countBusy === id || (countVals[id] ?? '') === ''} onClick={() => void saveCount(id)} aria-label={`Save the count for ${r.item.name}`}
            className="!min-h-0 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-green-600 p-0 text-[11px] font-bold leading-none text-white disabled:opacity-30">✓</button>}
        </span>
      </>
    )
  }
  const customHeader = countMode ? countHeader : (
    <>
      <span className="flex-[0.6] px-0.5 text-[11px] font-bold uppercase text-gray-500">Qty</span>
      <span className="flex-[0.85] px-0.5 text-[11px] font-bold uppercase leading-tight text-gray-500" title="The Selling Price (SP) is filled in. Amber means a different price was typed for this sale.">SP</span>
      {whoOn && <span className="flex-[1] px-0.5 text-[11px] font-bold uppercase text-gray-500">Customer</span>}
      <span className="shrink-0" style={{ width: W_TICK }} />
      <span className="shrink-0 px-0.5 text-center text-[11px] font-bold uppercase text-gray-500" style={{ width: W_STK }} title="Stock on hand">Stk</span>
    </>
  )
  const customCell = (r: Row): ReactNode => {
    if (countMode) return countCell(r)
    const item = r.item, canSell = item.product_type === 'service' || r.soh > 0, goods = item.product_type !== 'service'
    return (
      <>
        {canSell ? (<>
          <span className="flex-[0.6] px-0.5" onClick={e => e.stopPropagation()}>
            <label className={boxCls}>
              <input type="number" inputMode="decimal" placeholder="Qty" disabled={!session}
                value={liveInlineQtyByItemId[item.id] ?? '1'}
                onChange={e => setLiveInlineQtyByItemId(prev => ({ ...prev, [item.id]: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter') recordInlineTap(item) }}
                onFocus={e => { const el = e.currentTarget; setTimeout(() => el.select(), 0) }}
                className={inpCls} />
            </label>
          </span>
          <span className="flex-[0.85] px-0.5" onClick={e => e.stopPropagation()}>
            <label className={`${boxCls} ${liveInlinePriceByItemId[item.id] !== undefined && liveInlinePriceByItemId[item.id] !== '' && Number(liveInlinePriceByItemId[item.id]) !== Number(item.selling_price) ? '!border-amber-500 !bg-amber-100' : ''}`} title={`The selling price is ${formatPrice(item.selling_price)}. Amber means a different price was typed for this sale.`}>
              <span className="text-[12px] text-gray-400">₵</span>
              <input type="number" inputMode="decimal" disabled={!session}
                value={liveInlinePriceByItemId[item.id] ?? formatPrice(item.selling_price)}
                onChange={e => setLiveInlinePriceByItemId(prev => ({ ...prev, [item.id]: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter') recordInlineTap(item) }}
                onFocus={e => { const el = e.currentTarget; setTimeout(() => el.select(), 0) }}
                className={inpCls} />
            </label>
          </span>
          {whoOn && (
            <span className="flex-[1] px-0.5" onClick={e => e.stopPropagation()}>
              <label className={boxCls}>
                <CustomerBox disabled={!session} value={liveInlineCIDByItemId[item.id] ?? ''}
                  onChange={v => setLiveInlineCIDByItemId(prev => ({ ...prev, [item.id]: v }))}
                  onName={n => { custNameRef.current = n }}
                  label={liveLabelByKey[String(item.id)] ?? ''}
                  onLabel={l => setLiveLabelByKey(prev => ({ ...prev, [String(item.id)]: l ?? '' }))}
                  onRegister={(phone, done) => setRegisterFor({ phone, done })}
                  onEnter={() => recordInlineTap(item)} placeholder="Customer"
                  className="!min-h-0 h-4 w-full min-w-0 p-0 text-[11px] leading-none font-semibold text-gray-900 outline-none bg-transparent disabled:opacity-50" />
              </label>
            </span>
          )}
        </>) : <span className="flex-1 px-1 text-[11px] text-gray-400">no stock</span>}
        <span className="flex shrink-0 items-center justify-center" style={{ width: W_TICK }} onClick={e => e.stopPropagation()}>
          {canSell && <button type="button" disabled={liveSaving || !session} onClick={() => recordInlineTap(item)} aria-label={`Record sale for ${item.name}`}
            className={`!min-h-0 flex h-[18px] w-[18px] items-center justify-center rounded-full p-0 text-[11px] font-bold leading-none text-white disabled:opacity-50 ${justTappedItemIds.has(item.id) ? 'bg-green-900 ring-2 ring-green-300' : 'bg-green-600 hover:bg-green-700'}`}>✓</button>}
        </span>
        <span className={`shrink-0 px-0.5 text-center text-[12px] ${goods ? (r.soh < 0 ? 'font-bold text-red-600' : 'text-gray-800') : 'text-gray-300'}`} style={{ width: W_STK }}>{goods ? r.soh : '—'}</span>
      </>
    )
  }
  const leftCell = (r: Row): ReactNode => {
    const item = r.item, goods = item.product_type !== 'service', selected = liveSelectedIds.includes(item.id)
    const img = (item as { image_url?: string | null }).image_url
    return (
      <>
        {selected && <span className="ml-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-600 text-[12px] font-bold text-white" aria-label="Selected">✓</span>}
        {picsOn && (
          <span className="relative ml-1 shrink-0">
            <button type="button" onClick={photoTap(item, img, r.grp)} aria-label={`Photo of ${item.name}`} className="chip-sm !min-h-0 flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded bg-gray-100">
              {img
                ? <img src={thumbUrlOf(img)} alt="" loading="lazy" onError={e => { const el = e.currentTarget; if (!el.dataset.fb) { el.dataset.fb = '1'; el.src = img } }} className="h-full w-full object-cover" />
                : <span className="text-[13px] text-gray-400" aria-hidden="true">📷</span>}
            </button>
          </span>
        )}
        <span className={`flex min-w-0 items-center pl-1.5 pr-1.5 font-semibold ${goods && r.soh === 0 ? 'text-gray-400 line-through' : 'text-blue-700'}`} style={{ width: W_NAME - (picsOn ? 36 : 4) - (selected ? 24 : 0) }}>
          <span className="min-w-0 truncate">{item.name}</span>
          {r.flags.length > 0 && <span className="ml-1 shrink-0 text-orange-600 no-underline" title={r.flags.join(', ')}>⚠{r.flags.length > 1 ? r.flags.length : ''}</span>}
        </span>
      </>
    )
  }

  const [recMode, setRecMode] = useState<'list' | 'manual' | 'stats'>('list')   // the records sheet: the compact list, or the full tool with the Manual Count form
  // A check is answered once for the whole list, not item by item (16 Dec 2026): "Have you checked that all 450 items are in the right group?" Yes confirms every item listed.
  const [activeChip, setActiveChip] = useState('all')
  const [notYet, setNotYet] = useState<string[]>([])
  const checkF = !countMode && checkKinds.includes(activeChip) ? FILTERS.find(f => f.key === activeChip) : undefined
  const listedCheck = checkF ? allRows.filter(r => checkF.test(r) && !confirmed(activeChip, r) && !leftOut(activeChip, r)) : []
  const CHECK_WORDS: Record<string, string> = { grpok: 'are in the right group', spok: 'have the right selling price', tpok: 'have the right type (Good or Service)' }
  const confirmAll = async () => {
    const n = listedCheck.length
    if (!window.confirm(`Confirm that all ${n} items ${CHECK_WORDS[activeChip] ?? 'look fine'}?`)) return
    const res = await fetch('/api/item-confirmations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: activeChip, note: `All ${n} confirmed together`, items: listedCheck.map(r => ({ item_id: r.item.id, signature: sigOf(activeChip, r) })) }) }).catch(() => null)
    if (!res || !res.ok) { const d = await res?.json().catch(() => ({})); window.alert((d as { error?: string })?.error ?? 'Could not save.'); return }
    dropJson('/api/item-confirmations'); reloadConf()
  }
  const checkBar = checkF && h.isOwnerOrJoe && listedCheck.length > 0 && !notYet.includes(activeChip) ? (
    <div className="flex items-center gap-1.5 border-b border-sky-200 bg-sky-50 px-1.5 py-1" role="group" aria-label="Confirm the whole list">
      <span className="min-w-0 flex-1 text-[11px] font-semibold leading-snug text-sky-900">Have you checked that all {listedCheck.length} items {CHECK_WORDS[activeChip] ?? 'look fine'}? Change any wrong one first (tap it).</span>
      <button type="button" onClick={() => void confirmAll()} className="chip-xs !min-h-0 shrink-0 rounded-full bg-green-600 px-2.5 text-[11px] font-bold leading-5 text-white">Yes, all {listedCheck.length}</button>
      <button type="button" onClick={() => setNotYet(v => [...v, activeChip])} className="chip-xs !min-h-0 shrink-0 rounded-full border border-gray-300 bg-white px-2 text-[11px] font-bold leading-5 text-gray-700">Not yet</button>
    </div>
  ) : null
  const [todayOn, setTodayOn] = useState(false)   // the Today strip: off unless the owner switches it on (Settings > Today strip on Live)
  useEffect(() => {
    const load = () => { fetch('/api/shop-settings', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setTodayOn(!!(j?.data ?? j)?.liveTodayStrip)).catch(() => {}) }
    load(); window.addEventListener('live-today-strip-changed', load); return () => window.removeEventListener('live-today-strip-changed', load)
  }, [])
  const topSlot = checkBar ?? (!countMode && todayOn && today.length > 0 ? (
    <div className="flex items-center gap-1 overflow-x-auto border-b border-amber-200 bg-amber-50 px-1.5 py-0.5" role="group" aria-label="Today's tasks">
      <span className="shrink-0 text-[11px] font-bold uppercase text-amber-800">Today</span>
      {today.map(t => (
        <button key={t.key} type="button" onClick={() => { if (t.filter) ctl.current?.(t.filter) }}
          className={`chip-xs shrink-0 whitespace-nowrap rounded-full border px-2 py-0 text-[10px] font-semibold leading-[18px] ${t.done ? 'border-green-600 bg-green-100 text-green-800' : 'border-amber-500 bg-white text-amber-900'}`}>
          {t.done ? '✓ ' : ''}{t.title.length > 46 ? t.title.slice(0, 44) + '…' : t.title}
        </button>
      ))}
      {moreInWaiting > 0 && <span className="shrink-0 whitespace-nowrap text-[12px] text-amber-800">+{moreInWaiting} more in Me</span>}
    </div>
  ) : null)
  const titleExtra = <span className="flex shrink-0 items-center gap-1">{h.renderLiveModeIcons()}</span>   // WIC/GMC, MI, Job and Analytics as small icons on the title bar; Pictures on/off is menuItems

  return (
    <div className="col-span-2 sm:col-span-3 md:col-span-6">
      <ListEngine<Row> searching={!!String(h.liveItemPickerQuery ?? '').trim()} noFlagsColumn rowStrike={r => r.item.product_type !== 'service' && r.soh === 0} chipRows={countMode ? undefined : chipRows} sortOptions={countMode ? undefined : LIVE_SORTS} excludeOptions={excludeOptions} lawsArea={countMode ? "counts" : "items,counts"} pageNames={countMode ? ['Count'] : ['Live']} sidePage={countMode ? { label: 'Count records and analytics', render: back => <CountSide h={h} back={back} /> } : { label: 'Analytics', render: () => <LiveSide /> }} rows={rows} persistKey="live" rowKey={r => String(r.item.id)} leftHeader={picsOn ? <span className="flex items-center"><span className="w-7 shrink-0 text-[8px] leading-none">Photo</span><span>Item</span></span> : "Item"} leftWidth={W_NAME} leftSort={r => r.item.name.toLowerCase()}
        noLawsPage={!countMode} fixColumn={k => FIX_COLUMN[k] ?? (Object.values(COLUMN_FIXES).find(f => f.chip === k) ? { label: Object.values(COLUMN_FIXES).find(f => f.chip === k)!.label.split(' ')[0], ord: 14 } : null)} chipOfCol={c => (c === 'eint' ? 'due' : COLUMN_FIXES[c]?.chip || null)} colInfo={c => (COLUMN_FIXES[c] ? { chip: COLUMN_FIXES[c].generic ? COLUMN_FIXES[c].chip : '', label: COLUMN_FIXES[c].label, what: COLUMN_FIXES[c].what } : null)} sourceOf={k => { const to = SOURCE_OF_CHIP[k]; if (!to) return null; return { label: to === 'bills' ? 'Bills' : 'Sales Log', open: () => (h as never as { jumpToLiveSaleTab: (v: string) => void }).jumpToLiveSaleTab(to) } }} columnOf={k => { const c = COLUMN_OF_CHIP[k]; if (!c) return null; return { col: c, label: c === 'eint' ? 'Count every' : COLUMN_FIXES[c]?.label ?? c, open: () => window.dispatchEvent(new CustomEvent(c === 'eint' ? 'open-count-criteria' : 'open-column-settings', { detail: { col: c }, cancelable: true })) } }} flagKeyMap={LAW_TO_CHIP} chipsSlotId={countMode ? undefined : 'live-chip-slot'} menuItems={[{ label: picsOn ? 'Hide item pictures' : 'Show item pictures', icon: '🖼', on: picsOn, onClick: togglePics }]} leftCell={leftCell} cols={cols} pages={pages} chips={chips} levelLabels={{ items: 'ITEMS' }} extrasLabel="ELSEWHERE" extras={EXTRAS} chipsOneLine
        customHeader={customHeader} customCell={customCell}
        rowProps={r => pressProps(r.item.id)} rowFill={r => (liveSelectedIds.includes(r.item.id) ? 'bg-green-100' : undefined)}
        chipGroups={undefined} onShownRows={rs => { liveOrder.ids = rs.map(r => r.item.id) }} onFilterChange={k => { liveFilterRef.current = k; setActiveChip(k) }} onRowClick={r => { setLiveGridEditStartTab('overview'); openEditGridItem(r.item.id) }}
        edgeClass={r => (r.overdue ? 'border-l-red-500' : r.due ? 'border-l-amber-400' : r.flags.length ? 'border-l-orange-400' : 'border-l-transparent')}
        topSlot={topSlot} titleExtra={countMode ? (<><PageGuide page="counts" /><button type="button" onClick={() => { setRecMode('manual'); setRecordsOpen(true); setTimeout(() => window.dispatchEvent(new CustomEvent('open-manual-count')), 500) }} className="chip-sm shrink-0 rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white">＋ Manual count</button></>) : titleExtra} controlRef={ctl} startFilter={countMode ? 'due' : undefined} hideAllChip={countMode}
        emptyText="No items match this filter." />
      {recordsOpen && (
        <div className="fixed inset-0 z-[85] flex flex-col bg-white">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2">
            <p className="text-[15px] font-bold text-gray-900">{recMode === 'manual' ? 'Manual count' : recMode === 'stats' ? 'Count analytics' : 'Count records'}</p>
            <div className="flex items-center gap-2">
              {recMode !== 'stats' && <button type="button" onClick={() => setRecMode('stats')} className="rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">📊 Analytics</button>}
              {recMode === 'list' ? <button type="button" onClick={() => { setRecMode('manual'); setTimeout(() => window.dispatchEvent(new CustomEvent('open-manual-count')), 500) }} className="rounded-full bg-blue-600 px-3 py-1 text-[13px] font-bold text-white">＋ Manual count</button>
                : <button type="button" onClick={() => setRecMode('list')} className="rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">← Records</button>}
              <button type="button" onClick={() => setRecordsOpen(false)} className="rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
            </div>
          </div>
          {recMode === 'list' && <div className="min-h-0 flex-1 overflow-y-auto pb-24"><HubCountRecordsList h={h} /></div>}
          {recMode === 'stats' && <div className="min-h-0 flex-1 overflow-y-auto pb-24"><PageAnalytics page="count" /></div>}
          {recMode === 'manual' && <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-24 pt-2">
            <CountsTab items={h.liveCountsItems} groupFilter={h.liveGroupFilter} search={h.liveEmbeddedSearch} violation={null}
              onFixRecords={(view) => { setRecordsOpen(false); if (view === 'sales') h.jumpToLiveSaleTab('sales'); else if (view === 'bills') h.jumpToLiveSaleTab('bills') }}
              jumpToCountId={h.jumpToCountId} onJumpDone={() => h.setJumpToCountId(null)}
              onClearFilters={() => { h.setLiveGroupFilter(null); h.setLiveEmbeddedSearch('') }} />
          </div>}
        </div>
      )}
      {zoom && (
        <div className="fixed inset-0 z-[120] flex flex-col bg-black/90" onClick={() => setZoom(null)}>
          <div className="flex items-center gap-2 px-3 py-2 text-white"><span className="min-w-0 flex-1 truncate text-[13px] font-bold">{zoom.name}</span><span className="shrink-0 text-[11px] opacity-80">Tap the photo to zoom in or out</span><button type="button" className="shrink-0 rounded-full border border-white/60 px-3 py-0.5 text-[12px] font-bold">Close</button></div>
          <div className="flex min-h-0 flex-1 overflow-auto p-2" onClick={e => e.stopPropagation()}>
            <img src={zoom.src} alt={zoom.name} onClick={() => setZoom(z => (z ? { ...z, in: !z.in } : z))} className={zoom.in ? 'm-auto w-[250%] max-w-none cursor-zoom-out' : 'm-auto max-h-full max-w-full cursor-zoom-in object-contain'} />
          </div>
        </div>
      )}
      {photoFor && (
        <div className="fixed inset-0 z-[120] flex items-end bg-black/40" onClick={() => setPhotoFor(null)}>
          <div className="mx-auto max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white" onClick={e => e.stopPropagation()}>
            <p className="border-b border-gray-200 px-3 py-2 text-[13px] font-bold">Add a photo: {photoFor.name}</p>
            <ItemPicture itemId={photoFor.id} name={photoFor.name} group={photoFor.group} onChanged={() => { setPhotoFor(null); h.loadItems() }} />
            <button type="button" onClick={() => setPhotoFor(null)} className="m-2 rounded-xl bg-gray-100 px-4 py-1.5 text-[12px] font-bold text-gray-700">Close</button>
          </div>
        </div>
      )}
    </div>
  )
}
const FIX_SORT: Record<string, { key: string; dir: 1 | -1 }> = { nophoto: { key: 'sold90', dir: -1 }, due: { key: 'dueorder', dir: -1 }, cost: { key: 'margin', dir: 1 }, gain: { key: 'netc', dir: 1 }, loss: { key: 'netc', dir: -1 }, vcp: { key: 'vcp', dir: -1 }, below: { key: 'below', dir: -1 }, dead: { key: 'tied', dir: -1 }, short: { key: 'daysleft', dir: 1 } }

// A value in a list cell that changes in place: tap it, change it, and it saves (a list choice saves at once; typed text saves on ✓ or Enter).
