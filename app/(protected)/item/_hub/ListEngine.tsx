'use client'
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ColumnPanel } from '@/components/ColumnSettings'
import { CountPanel } from '@/components/CountCriteriaSettings'
import EditCell from './EditCell'
import { COLUMN_FIXES } from '@/lib/columnFixes'
import { LAW_CATEGORIES, DAY_CODES } from '@/lib/lawCategories'
import { ASSIGNMENTS, assignmentLabel } from '@/lib/assignment'
import { setSlotEl } from '@/lib/engineSlots'
import { peekPendingLaw, clearPendingLaw } from '@/lib/pendingLaw'
import { LAW_AREAS, lawInArea } from '@/lib/lawAreas'
import { parseViolations } from '@/lib/lawViolations'
import { scheduleText } from '@/lib/lawCategories'
import { setPendingLaw } from '@/lib/pendingLaw'
import { takeChip } from '@/lib/pendingChip'
import { EVERY_OPTIONS, rulesExclude, NUM_OPS, TEXT_OPS, type ColRule, type FixExclusion } from '@/lib/fixExclusions'
export type ExcludeOptions = { types: string[]; gmc: string[]; groups: string[]; items: { id: number; name: string }[] }
import type { FullLaw } from '../../laws/LawsClient'
import HubLawsList from './HubLawsList'
import { hasTraining } from '../../laws/CategoryTraining'
const AreaMedia = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.AreaMedia })), { ssr: false, loading: () => <p className="p-6 text-center text-sm text-gray-400">Loading…</p> })
import { useSession } from 'next-auth/react'
import TaskRuleCard from './TaskRuleCard'
import dynamic from 'next/dynamic'
const LawEditor = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.LawEditor })), { ssr: false, loading: () => <p className="p-6 text-center text-sm text-gray-400">Loading…</p> })
import { isOwnerLevel } from '@/lib/roles'
import { dropJson, useJson } from './HubListKit'
import { TARGET_MEASURES, measureOf } from '@/lib/targetMeasures'
import { pageOfLaw, pageOfArea, ALL_PAGES } from '@/lib/taskPage'
import { ITEM_FIXES, fixReadable, FLAGS as FLAG_REGISTRY } from '@/lib/flagRegistry'
import { LAW_TO_CHIP } from '@/lib/flagChipMap'
import { propTaskFields, propTaskLate, sendPropTask, REMIND as PT_REMIND, AFTER as PT_AFTER, type PropTask, type PropTaskData } from '@/lib/propertyTaskForm'
type Layout = { order?: string[]; hiddenPages?: string[]; hiddenCols?: string[]; sortHidden?: string[]; sortDefault?: string; todoAll?: boolean; colOrder?: Record<string, string[]>; flat?: boolean; flatOrder?: string[] }
export type SortOption = { id: string; label: string; hint?: string; key: string; dir: 1 | -1 }

// The shared list engine: one machine that draws any list the same way, so every page behaves alike and a fix is made once.
//   Rows under fixed column headers (the first column stays put; the rest swipe page by page), a title strip that says what each page is,
//   flag and information chips with counters, a "Fix it" page per chip (only that flag's columns, worst first), sorting by header,
//   a how-this-page-works sheet. Each list only supplies a description: its rows, its pages, its chips, and what a tap does.
const LawLogViolation = dynamic(() => import('../../laws/LawsClient').then(m => ({ default: m.LawLogViolation })), { ssr: false, loading: () => null })
export type EngineCol<T> = { label: string; title?: string; w: number; fixed?: boolean;   // fixed: always exactly w wide (an entry box has no text to measure)
  tip?: string; names?: [string, string]; align?: 'left';   // align: a text column reads from the left, header and cells alike
    // names: a column with two meanings: the day name on a white band, the sale name on a pale blue band
  render: (r: T) => ReactNode; sort?: (r: T) => number | string | null
  from?: { page: string; go: (r: T) => void }
  settings?: { event: string; label: string; detail?: unknown }
  origin?: { made: string; links: { label: string; go: () => void }[] } }   // origin: a calculated column: read-only here; the owner holds the header to see where it is made and open that page   // settings: the owner long-presses the header to open this column's settings (the window event names the dialog)   // from: this figure is made on another page; the header shows ↗ and a tap on a figure opens that page
export type EnginePage = { title: string; line: string; keys: string[]; how: { what: string; text: string }[]; custom?: boolean; wide?: boolean }   // custom: the list draws this page itself (e.g. Live's sale boxes)
export type EngineChip<T> = { key: string; label: string; level?: string; kind: 'flag' | 'info'; test: (r: T) => boolean; fix?: EnginePage; sort?: { key: string; dir: 1 | -1 }; about?: string ; pair?: string; hideRow?: boolean; tool?: { icon: string; label: string; onClick: () => void }}   // about: what the filter means (the ⓘ beside it in the Show list)

// Text of a rendered cell, to measure how wide a column's content really is.
function textOf(n: ReactNode): string {
  if (n == null || typeof n === 'boolean') return ''
  if (typeof n === 'string' || typeof n === 'number') return String(n)
  if (Array.isArray(n)) return n.map(textOf).join('')
  const props = (n as { props?: { children?: ReactNode } }).props
  return props ? textOf(props.children) : ''
}
// A long header is shortened when its column's content is short, so the column can close up.
const SHORT: Record<string, string> = { 'ACP above SP': 'ACP>SP', 'VCP jumps': 'VCP ↑', 'Needs review': 'Review', 'Missing info': 'Missing', 'Under cost': 'Below', Expected: 'Exp', Counted: 'Cnt', Received: 'Rcvd', Ordered: 'Ord', Quantity: 'Qty', Customer: 'Cust', 'Last price': 'Last ₵', Lowest: 'Min', Highest: 'Max', Receipts: 'Rcpts', Receipt: 'Rcpt', WhatsApp: 'WA', 'Gain/loss': '±', Practice: 'Prac', Missing: 'Miss', Expenses: 'Exp', Visits: 'Vis', Status: 'Stat', Location: 'Loc', 'Not done': 'Undone', 'Last done': 'Last', Lines: 'Ln', 'Unit price': 'Unit ₵', Margin: 'Mrg', Stock: 'Stk', Entered: 'By', 'Entered by': 'By' }

export type EngineExtra = { key: string; label: string; n: number; go: () => void }

export type EngineProps<T> = {
  rows: T[]
  rowKey: (r: T) => string
  leftHeader: ReactNode
  leftCell: (r: T, idx: number, ctx: { depth: number; hasChildren: boolean; expanded: boolean; toggle: () => void }) => ReactNode
  leftWidth?: number
  cols: Record<string, EngineCol<T>>
  pages: EnginePage[]
  chips: EngineChip<T>[]
  extras?: EngineExtra[]
  onRowClick?: (r: T) => void
  rowStrike?: (r: T) => boolean   // rows drawn crossed out across the whole record (the frozen cell does its own)
  chipRows?: T[]   // every row of the list before the Filter and the search: the To do list counts these, so a Filter never hides a fix task (the owner can switch this off in the page's settings)
  sortOptions?: SortOption[]   // the Sort ▾ list on the filter line (the owner chooses which show, and the default, in the page's ⓘ settings)
  fixDays?: (chipKey: string) => { value: number; def: number } | undefined   // a fix task that counts days (Not checked in N days): its number and the default; the owner changes it in the To do table's Days column
  excludeOptions?: ExcludeOptions   // what a fix task's Exclusions setting can pick from (types, pack kinds, groups, items)
  chipGroups?: { title: string; keys: string[] }[]   // fix tasks shown under their own red header in the To do list, above the other fix tasks
  noLawsPage?: boolean                    // no swipe-right tasks-and-rules page: a link to one of its rules opens that rule's card instead
  flagKeyMap?: Record<string, string>     // a fix-task rule's flag key -> this list's chip key, so the chip's ⓘ card shows its rule
  sourceOf?: (chipKey: string) => { label: string; open: () => void } | null   // a fix task made on another page: its card has a button that opens that page
  fixColumn?: (chipKey: string) => { label: string; ord: number } | null   // the column a fix task is centred on: it is the first column of the Tasks & Rules list, and the list follows its order
  colInfo?: (col: string) => { chip: string; label: string; what: string } | null   // a column with settings: its fix task key, name and what is wrong, for the settings sheet when it has no task yet
  chipOfCol?: (col: string) => string | null   // the fix task behind a column: holding the header opens its task card with the column's settings inside
  columnOf?: (chipKey: string) => { label: string; open: () => void; col?: string } | null   // a fix task that belongs to a column: its settings are on the column, so its card shows a button instead of the controls
  chipsSlotId?: string                   // draw the All / To do chips inside this element (e.g. on the page's filter line) instead of their own band
  onShownRows?: (rows: T[]) => void       // told the rows as shown (filter, search and sort applied), e.g. so a card can step to the next row
  onFilterChange?: (key: string) => void   // told which chip is on (for example, so a row tap can open the right tab)
  edgeClass?: (r: T) => string        // a Tailwind border-l colour for the row's left edge
  totalOf?: (rows: T[]) => T | null   // a pinned summary row at the top, built from the rows that are showing (after the chip and any sort)
  leftNames?: [string, string]        // with two-name columns: the two names for the first column's header (for example Day, Sale)
  slots?: boolean                     // leave a place at the front of the chip line ('lead') and at the right of the title strip ('title') for the page's own controls (see lib/engineSlots)
  chipsOneLine?: boolean              // all chips on one scrolling line, each level after a divider and its small label (instead of stacked bands)
  pageNames?: string[]                // the app page(s) this list is: a task moved to another page leaves this list's To do table, a task moved here joins it (default: from lawsArea)
  frozen?: string[]                   // columns kept in view beside the first column on every page (for example the item)
  tight?: boolean                     // natural column widths, packed to the left, so more columns show at once (columns only shrink when a page is too wide)
  views?: { key: string; label: string; rows: T[] }[]   // other row sets reached by their own chips (for example weekly and monthly summaries); one at a time
  viewsLabel?: string
  startOpen?: boolean                 // every parent row starts open (the master button then folds them all); a tap on one parent folds or unfolds just that one
  toggleOnRowClick?: boolean          // tapping a parent row that has children folds or unfolds it (instead of calling onRowClick)
  hideChildren?: boolean              // with alwaysOpen: show only the parent rows (for example, days without their sales); a chip about the children still shows the matching ones
  openAlways?: (r: T) => boolean      // parents that always show their children (the others fold)
  alwaysOpen?: boolean                // parent rows are always open (a day heading with its sales under it): no expand or collapse
  expandLabels?: [string, string]     // names for the expand / collapse button, for example ['Sales', 'Days']
  topSlot?: ReactNode                 // e.g. the Today strip
  searching?: boolean                 // a search is narrowing the rows before the list gets them: matches hidden by the chosen Filter are then pointed out
  belowChips?: (activeChip: string) => ReactNode
  emptyText?: string
  customHeader?: ReactNode                       // header cells of a custom page
  customCell?: (r: T) => ReactNode               // a row's cells on a custom page
  rowProps?: (r: T) => Record<string, unknown>   // spread on both halves of a row (e.g. hold-to-select handlers)
  rowFill?: (r: T, idx: number) => string | undefined   // overrides the alternating fill (e.g. green when selected)
  bandFill?: (r: T) => string | undefined             // the fill of a band (group heading) row: when set, the band keeps no red styling (e.g. blue, green or yellow by kind)
  titleExtra?: ReactNode                         // extra buttons on the title strip
  stickyBelow?: ReactNode                        // kept in view under the bars, above the column headings (e.g. a legend)
  searchToggle?: boolean                         // the search box stays hidden until the 🔍 on the title strip is tapped (saves a line)
  menuItems?: { label: string; icon?: string; onClick: () => void; on?: boolean }[]   // extra small icon buttons on the title strip (for example Pictures on/off)
  controlRef?: MutableRefObject<((chipKey: string) => void) | null>   // lets the list set the active chip from outside (the Today strip)
  pageFilter?: (r: T, pageIdx: number) => boolean   // a page that only makes sense for some rows (e.g. orders) shows only those rows
  lawsTitle?: string                               // the name for several areas at once (lawsArea may be a comma list of area keys)
  noTraining?: boolean                             // no 🎬 training video button on the title strip (the page does not use it)
  lawsArea?: string                                // the law area of this page (lib/lawAreas): a drag to the left page, or the 📜 dot, opens its laws
  sidePage?: { label: string; render: (back: () => void) => ReactNode }   // a page to the right of the list, reached by a swipe left on the frozen columns (or its blue dot); a swipe right on its own frozen columns comes back
  onFrozenSwipe?: (dir: 1 | -1) => void                       // a swipe on the frozen columns calls this (+1 right, -1 left) when it is not already a swipe to the laws or the side page
  rejectFilters?: string[]                         // chips that must not be on here (a chip left on by another view of the same list is switched off)
  rowHeight?: (r: T, pageKeys: string[], pageW: number) => number                     // rows taller than one line, the same in the frozen and the scrolling columns (the laws list shows a whole law)
  chipTools?: ReactNode                            // small tools at the end of the chip row (icon buttons)
  noFlagsColumn?: boolean                          // no Flags page at the end (a list whose flags are not about its rows)
  hideAllChip?: boolean                            // no All chip: the list is only ever the rows it was given, narrowed by the other chips
  startFilter?: string                             // the chip that is on when the list opens (the chips stay)
  lockFilter?: string                              // the list is one fixed view (a chip forced on, the chips hidden): a page of its own
  showAll?: boolean                              // every row loads at once (no Show more)
  initialQuery?: string                           // (2 Jan 2027) starts with the search box filled (the Rules table opened from a page)
  searchText?: (r: T) => string                    // gives the list a search: a 🔍 button on the title strip opens a box that keeps the rows (and, under a parent, the children) whose text contains what was typed
  leftSort?: (r: T) => string | number           // makes the first column's header sort
  groupKey?: (r: T) => string                    // rows in a run with the same key get one thin band above them (only while no sort is chosen)
  groupRow?: (first: T, n: number) => T | null   // null: no band for this run (the row stands alone)
  // the band's row, made from the first row of the run and how many rows it holds
  levelLabels?: Record<string, string>           // names for the chip levels (for example day / sale): shown once per group, in small capitals
  extrasLabel?: string                           // the label before the "elsewhere" chips
  persistKey?: string                            // keeps the chip, the sort, the swipe page and Days/Sales across a refresh of the page (this tab only)
  childrenOf?: (r: T) => T[]                     // parent and child rows: a row can expand to show its children (a day and its sales)
}

const CHIP = 'chip-xs shrink-0 whitespace-nowrap rounded-full border px-2 text-[11px] font-semibold leading-[20px]'   // the one slim filter chip of every list (16 Dec 2026)

export default function ListEngine<T>(props00: EngineProps<T>) {
  // The rules a fix leaves out by any column of this list (21 Dec 2026): each flag chip's test also drops the rows those rules leave out, so every page counts, lists and shows its fix tasks the same way.
  const { data: exRaw0 } = useJson<{ exclusions?: Record<string, FixExclusion>; data?: { exclusions?: Record<string, FixExclusion> } }>('/api/fix-howto', {})
  const exAll0 = exRaw0?.exclusions ?? exRaw0?.data?.exclusions ?? {}
  const props0 = useMemo(() => {
    if (!props00.persistKey) return props00
    const keyed = props00.chips.filter(c => c.kind === 'flag' && exAll0[`${props00.persistKey}|${c.key}`]?.rules?.length)
    if (!keyed.length) return props00
    const cols = props00.cols as Record<string, EngineCol<T>>
    return { ...props00, chips: props00.chips.map(c => { const ex = c.kind === 'flag' ? exAll0[`${props00.persistKey}|${c.key}`] : undefined; return ex?.rules?.length ? { ...c, test: (r: T) => c.test(r) && !rulesExclude(ex, col => { try { return cols[col]?.sort?.(r) } catch { return null } }) } : c }) }
  }, [props00, exAll0])
  // Every flag of a row, together: the last page of every list that has flags is a Flags column with a small chip for each flag the row has. A tap on one shows only those rows.
  const flagSetter = useRef<(k: string) => void>(() => {})
  const p = useMemo(() => {
    const flagChips = props0.chips.filter(c => c.kind === 'flag')
    if (!flagChips.length || props0.lockFilter || props0.noFlagsColumn) return props0
    const flagsOf = (r: T) => flagChips.filter(c => { try { return c.test(r) } catch { return false } })
    const col: EngineCol<T> = { align: 'left', label: 'Fix tasks', w: 300, tip: 'Every fix task this row has. Tap one to see only the rows with that fix task', sort: r => flagsOf(r).length,
      render: r => { const on = flagsOf(r); return on.length === 0 ? <span className="text-gray-300">—</span> : <span className="flex flex-nowrap items-center gap-1">{on.map(c => <button key={c.key} type="button" onClick={e => { e.stopPropagation(); flagSetter.current(c.key) }} className="chip-xs shrink-0 whitespace-nowrap rounded-full border border-amber-400 bg-amber-50 px-1.5 text-[10px] font-semibold leading-[18px] text-amber-900">🚩 {c.label}</button>)}</span> } }
    return { ...props0, cols: { ...props0.cols, __flags: col }, pages: [...props0.pages, { title: 'Fix tasks', line: 'Every fix task each row has. Tap one to see only those rows.', keys: ['__flags'], how: [], wide: true }] }
  }, [props0])
  const W_LEFT = p.leftWidth ?? 150
  const phone = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches   // the slots are for the phone; a wide screen keeps its own toolbar
  const [howKey, setHowKey] = useState<string | null>(null)   // the fix task whose how-to-fix panel is open
  const [aboutKey, setAboutKey] = useState<string | null>(null)   // the filter whose meaning is open in the Show list
  const [menu, setMenu] = useState<{ key: 'flag' | 'info' | 'views' | 'extras' | 'rules'; top: number } | null>(null)   // the open filter dropdown and where it hangs
  const leadRef = useCallback((el: HTMLDivElement | null) => setSlotEl('lead', el && phone() ? el : null), [])
  const titleRef = useCallback((el: HTMLDivElement | null) => setSlotEl('title', el && phone() ? el : null), [])
  const frozenCols = (p.frozen ?? []).map(k => ({ key: k, col: p.cols[k] })).filter(x => x.col)
  const FW = frozenCols.reduce((s, x) => s + x.col.w, 0)
  const W_ALL = W_LEFT + FW
  const [filter, setFilter] = useState('all')
  const chipAsked = useRef<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(!!p.initialQuery)
  // A fix task opened from elsewhere (a Waiting tile, the checklist): show its rows. The key may be the chip's own or the flag law's (mapped by flagKeyMap).
  useEffect(() => {
    const match = (k: string): string | null => p.chips.some(c => c.key === k) ? k : p.flagKeyMap?.[k] && p.chips.some(c => c.key === p.flagKeyMap![k]) ? p.flagKeyMap[k] : null
    const first = takeChip(match); if (first) { chipAsked.current = first; setFilter(first) }   // a fix asked for from elsewhere wins over the filter this list remembers
    const on = (e: Event) => { const c = takeChip(match); if (c) { chipAsked.current = c; setFilter(c) }; void e }
    window.addEventListener('engine-chip', on)
    return () => window.removeEventListener('engine-chip', on)
  }, [p.chips, p.flagKeyMap]) // eslint-disable-line react-hooks/exhaustive-deps
  const [chipSlot, setChipSlot] = useState<HTMLElement | null>(null)
  useEffect(() => { const id = props0.chipsSlotId; if (!id) return; const find = () => setChipSlot(document.getElementById(id)); find(); const t = setInterval(find, 1000); return () => clearInterval(t) }, [props0.chipsSlotId])
  const onFilterRef = useRef(props0.onFilterChange); onFilterRef.current = props0.onFilterChange
  useEffect(() => { onFilterRef.current?.(filter) }, [filter])
  useEffect(() => { if (p.startFilter) setFilter(p.startFilter) }, [p.startFilter]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (p.lockFilter) setFilter(p.lockFilter) }, [p.lockFilter]) // eslint-disable-line react-hooks/exhaustive-deps
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null)
  const [shown0, setShown] = useState(80)
  const shown = p.showAll ? Number.MAX_SAFE_INTEGER : shown0   // showAll: every row loads at once, no Show more
  const [helpOpen, setHelpOpen] = useState(false)
  const [pageIdx, setPageIdx] = useState(0)
  const [openKeys, setOpenKeys] = useState<Set<string>>(new Set())
  const [allOpen, setAllOpen] = useState(!!p.startOpen)
  const [q, setQ] = useState(p.initialQuery ?? '')
  const [lawsPage, setLawsPageState] = useState(false)   // the laws of this page: a page of its own to the left of the first page, reached by the normal swipe
  // While the laws are open the page's own toolbar (filters, search, buttons) is hidden: html[data-laws-open] hides every [data-page-toolbar] (globals.css).
  useEffect(() => { if (!lawsPage) return; document.documentElement.dataset.lawsOpen = '1'; return () => { delete document.documentElement.dataset.lawsOpen } }, [lawsPage])
  // A link to one of this page's laws: open the laws page as soon as the list is here.
  useEffect(() => {
    const check = () => { const pl = peekPendingLaw(); if (pl && p.lawsArea && p.lawsArea.split(',').includes(pl.area) && p.noLawsPage) { clearPendingLaw(); if (pl.lawId) void fetch(`/api/page-laws?id=${pl.lawId}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then((d: unknown) => { const arr = Array.isArray(d) ? d : (d as { data?: unknown })?.data; const l = Array.isArray(arr) ? arr[0] : null; if (l) setDetailLaw(l as FullLaw) }).catch(() => {}); return } if (pl && p.lawsArea && p.lawsArea.split(',').includes(pl.area)) { setLawsPageState(true); try { window.scrollTo({ left: 0, top: window.scrollY }) } catch { /* ignore */ } } }
    check(); window.addEventListener('pending-law', check); return () => window.removeEventListener('pending-law', check)
  }, [p.lawsArea])
  const [sideOn, setSideOn] = useState(false)   // the page to the right of the list (p.sidePage) is showing, in the place of the laws
  const openSide = () => { setSideOn(true); setLawsPageState(true); try { window.scrollTo({ left: 0, top: window.scrollY }) } catch { /* ignore */ } }
  useEffect(() => { if (!p.sidePage) return; const f = () => openSide(); window.addEventListener('open-side-page', f); return () => window.removeEventListener('open-side-page', f) }) // eslint-disable-line react-hooks/exhaustive-deps
  const setLawsPage = (on: boolean) => { setLawsPageState(on); if (!on) { setSideOn(false); setPageIdx(0) }; try { window.scrollTo({ left: 0, top: window.scrollY }); document.documentElement.scrollLeft = 0; document.body.scrollLeft = 0 } catch { /* ignore */ } }
  const lawsLabel = p.lawsArea ? p.lawsTitle ?? LAW_AREAS.find(a => a.key === p.lawsArea)?.label ?? 'Page' : ''
  const drag = useRef<{ x: number; y: number; done: boolean; left?: number } | null>(null)   // left: how far the columns were scrolled when the finger went down
  const [pinned, setPinned] = useState<Set<string>>(new Set()) // with a chip on, only the days the user taps open show their full sales
  const [view, setView] = useState<string | null>(null)
  const baseRows = useMemo(() => (view ? p.views?.find(v => v.key === view)?.rows ?? p.rows : p.rows), [view, p.views, p.rows])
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
  const pageW = Math.max(150, wrapW || 360 - W_ALL)

  const [mineOn, setMineOn] = useState(false)   // show only my share of the open flag
  const mineRef = useRef<Set<string> | null>(null)
  // "!key" is the inverse of a fix task: the rows WITHOUT that fault (a guide, from the ✓ box on the task's row).
  const negOf = filter.startsWith('!') ? p.chips.find(c => c.key === filter.slice(1)) ?? null : null
  const activeBase: EngineChip<T> | null = p.chips.find(c => c.key === filter) ?? (negOf ? { key: filter, label: `Without ${negOf.label}`, kind: negOf.kind, level: negOf.level, test: (r: T) => !negOf.test(r) } : null)
  const active = activeBase && mineOn ? { ...activeBase, test: (r: T) => activeBase.test(r) && (mineRef.current ? mineRef.current.has(p.rowKey(r)) : true) } : activeBase
  const fixPage = active?.fix ?? null
  const keepMine = useRef(false)
  useEffect(() => { setPinned(new Set()); if (keepMine.current) keepMine.current = false; else setMineOn(false) }, [filter])
  // Customise this page: the owner's choice of which swipe pages and columns show, and in what order (shop-wide, /api/list-layouts).
  const { data: session } = useSession()
  const owner = isOwnerLevel(session?.user as never)
  const { data: cuRaw, reload: reloadCu } = useJson<{ laws?: number[]; lockLaws?: number[]; gateModes?: Record<string, string>; deadlines?: Record<string, { date: string; after: string }>; data?: { laws?: number[]; lockLaws?: number[]; gateModes?: Record<string, string>; deadlines?: Record<string, { date: string; after: string }> } }>(owner ? '/api/catchup?all=1' : '/api/catchup?none=1', {})
  const catchupLaws = (cuRaw?.laws ?? cuRaw?.data?.laws) ?? []
  const lockLaws = (cuRaw?.lockLaws ?? cuRaw?.data?.lockLaws) ?? [], gateModes = cuRaw?.gateModes ?? cuRaw?.data?.gateModes ?? {}, deadlinesAll = cuRaw?.deadlines ?? cuRaw?.data?.deadlines ?? {}
  const { data: layRaw } = useJson<{ layouts?: Record<string, Layout>; data?: { layouts?: Record<string, Layout> } }>('/api/list-layouts', {})
  const layout: Layout | undefined = p.persistKey ? (layRaw?.layouts ?? layRaw?.data?.layouts)?.[p.persistKey] : undefined
  const [sortOpen, setSortOpen] = useState(false)
  const sortList = (p.sortOptions ?? []).filter(o => !(layout?.sortHidden ?? []).includes(o.id))
  const defaultSorted = useRef(false)
  useEffect(() => {   // the owner's default sort, applied once when the list opens (never over a sort already chosen or remembered)
    if (defaultSorted.current || !layout?.sortDefault) return
    defaultSorted.current = true
    const o = (p.sortOptions ?? []).find(x => x.id === layout.sortDefault)
    if (o) setSort(s0 => s0 ?? { key: o.key, dir: o.dir })
  }, [layout?.sortDefault]) // eslint-disable-line react-hooks/exhaustive-deps
  const [custom, setCustom] = useState(false)
  // The page's laws, inside its Flags dropdown: each flag has its law (⚖), and the laws that are tasks or rules, not columns, are listed there too.
  const lawAreaList = (p.lawsArea ?? '').split(',').map(k => LAW_AREAS.find(a => a.key === k)).filter((a): a is NonNullable<typeof a> => !!a)
  const mediaAreas = lawAreaList.filter(x => x.guide || (x.training && hasTraining(x.training)))   // the page's training video(s), from 🎬 on the title bar
  const [videoOn, setVideoOn] = useState('')
  const lawCats = Array.from(new Set(lawAreaList.flatMap(a => a.match.map(m => m.cat)))).join('|')
  const { data: pageLawsRaw, reload: reloadLaws } = useJson<FullLaw[]>(lawCats ? `/api/page-laws?cats=${encodeURIComponent(lawCats)}` : '/api/page-laws?cats=none', [])
  const { data: linkRaw, reload: reloadLinks } = useJson<{ links?: Record<string, number>; data?: { links?: Record<string, number> } }>('/api/flag-law-links', {})
  const links = linkRaw?.links ?? linkRaw?.data?.links ?? {}
  // A task moved to another page (Page cell in the To do table, saved in law_page_override) leaves this list completely, and one moved here joins it.
  const herePages = useMemo(() => new Set(p.pageNames ?? lawAreaList.map(a => pageOfArea(a.key)).filter((x): x is string => !!x)), [p.pageNames, p.lawsArea]) // eslint-disable-line react-hooks/exhaustive-deps
  const { data: ovData, reload: reloadOv } = useJson<{ pages?: Record<number, string> }>(lawCats ? '/api/rule-links?pages=1' : '/api/page-laws?cats=none', {})
  const ovPages: Record<number, string> = (lawCats ? ovData?.pages : undefined) ?? {}
  const needAll = !!lawCats && Object.entries(ovPages).some(([id, pg]) => herePages.has(pg) && !(Array.isArray(pageLawsRaw) && pageLawsRaw.some(l => l.id === Number(id))))
  const { data: allLawsRaw } = useJson<FullLaw[]>(needAll ? '/api/page-laws' : '/api/page-laws?cats=none', [])
  const pageLaws = useMemo(() => {
    const base = Array.isArray(pageLawsRaw) && lawCats ? pageLawsRaw : []
    const extra = needAll && Array.isArray(allLawsRaw) ? allLawsRaw.filter(l => !base.some(b => b.id === l.id) && herePages.has(ovPages[l.id] ?? '')) : []
    const linkedHere = new Set(Object.entries(links).filter(([k]) => k.startsWith(`${p.persistKey ?? ''}|`)).map(([, id]) => id))
    const isFixHere = (l: FullLaw) => linkedHere.has(l.id) || (l.law_type === 'flag' && !!l.flag_key && p.chips.some(c => c.key === l.flag_key || p.flagKeyMap?.[l.flag_key as string] === c.key))   // a fix task's own law always shows on its list, whatever its topic
    return [...base, ...extra].filter(l => l.status === 'live' && (isFixHere(l) || (ovPages[l.id] ? herePages.has(ovPages[l.id]) : lawAreaList.some(a => lawInArea(a, l)))))
  }, [pageLawsRaw, allLawsRaw, lawCats, ovData, herePages, needAll, linkRaw]) // eslint-disable-line react-hooks/exhaustive-deps
  // What staff should know at a glance, under a fix task's name: the penalty if it is not done, and the timeline (a daily or weekly number, or its schedule).
  const staffLine = (l?: FullLaw): string => {
    if (!l) return ''
    const vs = parseViolations(l.violations), pts = vs.reduce((m, v) => Math.max(m, v.points || 0), 0), dis = vs.some(v => v.dismissal)
    const when = l.law_type === 'target' ? (l.target_n != null && l.target_measure !== 'ticks' ? `${Number(l.target_n)} a week (Mon to Sun)` : 'every week') : l.flag_per_day != null && Number(l.flag_per_day) > 0 ? `at least ${Number(l.flag_per_day)} a day` : (l.law_type === 'recurring' ? scheduleText(l as never) : '')
    const pen = dis ? 'dismissal if not done' : pts > 0 ? `${pts} pt${pts === 1 ? '' : 's'} if not done` : ''
    const gm = gateModes[String(l.id)], lock = lockLaws.includes(l.id) ? '🔒 no clock-in until it is done' : gm === 'missed' ? '🔒 no clock-in if missed until it is done' : gm === 'before' ? '🔒 must be done before clocking in' : ''
    const dl = deadlinesAll[String(l.id)], dlTxt = dl?.date ? `📅 due ${new Date(dl.date + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}${dl.after === 'lock' ? ' · 🔒 no clock-in after it' : ''}${new Date().toISOString().slice(0, 10) > dl.date && dl.after !== 'none' ? ' · LATE' : ''}` : ''
    return [pen && `⚖ ${pen}`, lock, when && `⏱ ${when}`, dlTxt].filter(Boolean).join(' · ')
  }
  const lawForChip = (chipKey: string): FullLaw | undefined => { const id = links[`${p.persistKey ?? ''}|${chipKey}`]; return (id ? pageLaws.find(l => l.id === id) : undefined) ?? pageLaws.find(l => l.law_type === 'flag' && (l.flag_key === chipKey || (!!l.flag_key && p.flagKeyMap?.[l.flag_key] === chipKey))) }
  // Who is responsible: flags and tasks belong to a POSITION (CEO, Manager, Opener, Closer); the name beside it is whoever holds the position (the Opener and the Closer come from today's rota).
  type OwnData = { owners?: Record<string, string>; shares?: Record<string, string[]>; holders?: { ceo: string[]; manager: string[] }; onDuty?: { opener: string | null; closer: string | null }; me?: string[]; managers?: string[]; staff?: string[] }
  const { data: hidRaw, reload: reloadHidden } = useJson<{ hidden?: string[]; data?: { hidden?: string[] } }>('/api/hidden-fixes', {})
  const hiddenFixes: string[] = hidRaw?.hidden ?? hidRaw?.data?.hidden ?? []
  const hideFix = async (chipKey: string, hidden: boolean) => { await fetch('/api/hidden-fixes', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: `${p.persistKey ?? ''}|${chipKey}`, hidden }) }).catch(() => null); dropJson('/api/hidden-fixes'); reloadHidden() }
  const { data: ownRaw, reload: reloadOwners } = useJson<OwnData & { data?: OwnData }>('/api/flag-owners', {})
  const own: OwnData | undefined = ownRaw?.owners ? ownRaw : ownRaw?.data
  const nameCap = (n: string) => n.charAt(0).toUpperCase() + n.slice(1)
  const POS_LABEL: Record<string, string> = { ceo: 'CEO', manager: 'Manager', opener: 'Opener', closer: 'Closer', staff: 'All staff' }
  const holderOf = (pos: string): string => { const h = pos === 'opener' ? own?.onDuty?.opener : pos === 'closer' ? own?.onDuty?.closer : (own?.holders?.[pos as 'ceo' | 'manager'] ?? []).join(' / '); return h ? h.split(' / ').map(nameCap).join(' / ') : '' }
  const posText = (pos: string) => `${POS_LABEL[pos] ?? pos}${holderOf(pos) ? ' ' + holderOf(pos) : ''}`
  const namesOf = (pos: string): string[] => pos === 'staff' ? (own?.staff ?? []).map(nameCap) : [holderOf(pos)].filter(Boolean).flatMap(x => x.split(' / '))
  const ownerOfChip = (chipKey: string): string | null => { const nk = `${p.persistKey ?? ''}|${chipKey}`; if (namesOn.includes(nk)) { const ps = own?.shares?.[nk] && (own.shares[nk].length > 1 || own.shares[nk][0] === 'staff') ? own.shares[nk] : own?.owners?.[nk] ? [own.owners[nk]] : []; const ns = Array.from(new Set(ps.flatMap(namesOf))); if (ns.length) return ns.join(' · ') } const sh = own?.shares?.[`${p.persistKey ?? ''}|${chipKey}`]; if (sh && (sh.length > 1 || sh[0] === 'staff')) return sh.map(x => POS_LABEL[x] ?? x).join(' · '); const o = own?.owners?.[`${p.persistKey ?? ''}|${chipKey}`]; return o ? posText(o) : null }
  const whoOfLaw = (l: FullLaw): string => { const a = l.assignment; if (a === 'opener' || a === 'closer') return posText(a); if (a === 'managers') return posText('manager'); if (a === 'ceo') return posText('ceo'); if (a === 'staff') return 'Staff on shift'; if (a === 'everyone') return 'Everyone'; if (a && a.startsWith('person:')) return nameCap(a.slice(7)); if (!a || a === 'all') return 'All'; return nameCap(a) }
  // The "share each" target: a flag's open rows are split between positions; "mine" is the share of the position(s) I hold today.
  const sharePos = (chipKey: string): string[] => own?.shares?.[`${p.persistKey ?? ''}|${chipKey}`] ?? []
  // Each weekly target's progress: my own figure ("3 of 5"), and for the owner and managers how many people are behind.
  type Prog = { lawId: number; who: string; mine: number; target: number; unit: string; started: boolean }
  const { data: progRaw } = useJson<{ mine?: Prog[]; all?: Prog[]; data?: { mine?: Prog[]; all?: Prog[] } }>('/api/target-progress', {})
  const prog = (progRaw?.mine ? progRaw : progRaw?.data) ?? {}
  const progBadge = (l: FullLaw): { text: string; bad: boolean } | null => {
    if (l.law_type !== 'target') return null
    const mineRow = (prog.mine ?? []).find(x => x.lawId === l.id)
    const fmt = (n: number) => String(Math.round(n * 10) / 10)
    if (mineRow) return { text: mineRow.started ? `${fmt(mineRow.mine)} of ${fmt(mineRow.target)}` : 'starts soon', bad: mineRow.started && mineRow.mine < mineRow.target }
    const rows = (prog.all ?? []).filter(x => x.lawId === l.id && x.started)
    if (!rows.length) return null
    const behind = rows.filter(x => x.mine < x.target).length
    return { text: behind ? `${behind} of ${rows.length} behind` : 'all on track', bad: behind > 0 }
  }
  const pageRules = pageLaws.filter(l => l.law_type === 'standing' || l.law_type === 'app')   // the Rules dropdown beside To do
  const chipLinkedIds = new Set(Object.entries(links).filter(([k]) => k.startsWith(`${p.persistKey ?? ''}|`)).map(([, id]) => id))   // a target tied to a fix task is shown ON that task, not again below
  const taskLaws = pageLaws.filter(l => (l.law_type === 'recurring' || l.law_type === 'target') && !chipLinkedIds.has(l.id))   // what there is to do; the rules are in the 📖 window
  const [lawCard, setLawCard] = useState<{ law: FullLaw | null; chip?: EngineChip<T> } | null>(null)
  const lc = lawCard   // the same card, read without the narrowing a conditional gives
  const [lawKind, setLawKind] = useState<'task' | 'rule' | undefined>(undefined)   // which kind the new-item form offers (the Tasks list: tasks; the Rules list: rules)
  const [lawDraft, setLawDraft] = useState<ReturnType<typeof import('../../laws/LawsClient').lawToDraft> | null>(null)
  const [inlineDraft, setInlineDraft] = useState<ReturnType<typeof import('../../laws/LawsClient').lawToDraft> | null>(null)   // the new task form shown inside a fix task's card when it has none yet
  // The old new-task form is retired (16 Dec 2026): the To do table's Actions page has "Make task" for a fix with no task; the card only says so.
  // "Make it a task" (the To do table, Actions page): the task row of a fix task that has none yet, made in one tap with the same defaults the old form started from (flag key, staff, short name, one app line).
  const makeTask = async (chipKey: string): Promise<string | null> => {
    const chip = p.chips.find(c => c.key === chipKey); if (!chip) return 'Could not find that fix task.'
    // It already has its task (a second tap or Make all must never make a copy), but only if that task still exists: a link left behind by a deleted task made Make all report success and make nothing (21 Dec 2026).
    const had = links[`${p.persistKey ?? ''}|${chip.key}`]
    if (had) {
      const j = await fetch(`/api/page-laws?id=${had}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null) as unknown
      const arr = Array.isArray(j) ? j : (j as { data?: unknown } | null)?.data
      if (Array.isArray(arr) && arr.length > 0) return null
    }
    const m = await import('../../laws/LawsClient'), a0 = lawAreaList[0], k = `${p.persistKey ?? ''}|${chip.key}`, sh = own?.shares?.[k], o = own?.owners?.[k]
    const assignment = sh && sh[0] === 'staff' ? 'staff' : o === 'manager' ? 'managers' : o === 'ceo' || o === 'opener' || o === 'closer' ? o : o ? 'managers' : 'everyone'
    const regKey = Object.entries(LAW_TO_CHIP).find(([, chipKey]) => chipKey === chip.key)?.[0]   // a fix the registry knows is saved under its own key, so the server can read its rows
    const m0 = a0?.match[0], sub = m0?.subs?.includes('Flags') ? 'Flags' : m0?.subs?.[0] ?? ''   // a topic with no sub-topic is outside every page
    const d = { ...m.lawBlank(m0?.cat ?? ''), subcategory: sub, law_type: 'flag', flag_key: FLAG_REGISTRY.some(f => f.key === regKey) ? regKey : chip.key, assignment, title: chip.label, text: (chip.about ?? chip.fix?.line ?? '') || `Fix the "${chip.label}" rows.` }
    const hd = { 'Content-Type': 'application/json' }
    const r = await fetch('/api/page-laws', { method: 'POST', headers: hd, body: JSON.stringify({ ...d, minutes: null, violations: [{ text: 'Rows are left open on this fix task', points: 1, by: 'app' }] }) }).catch(() => null)
    const j = await r?.json().catch(() => ({})) as { id?: number; data?: { id?: number }; error?: string } | undefined
    if (!r || !r.ok) return j?.error ?? 'Could not make the task.'
    const lawId = j?.id ?? j?.data?.id, link = fixEditFor(chip)?.link
    if (link && lawId) await fetch('/api/flag-law-links', { method: 'PATCH', headers: hd, body: JSON.stringify({ listKey: link.listKey, chipKey: link.chipKey, lawId }) }).catch(() => {})
    dropJson(`/api/page-laws?cats=${encodeURIComponent(lawCats)}`); reloadLaws(); dropJson('/api/flag-law-links'); reloadLinks()
    return null
  }
  // A rule added by hand from the To do table (19 Dec 2026): it belongs to this page's first topic, with the one violation line the server asks for.
  const makeRule = async (v: { title: string; text: string; breaks: string; points: number }): Promise<string | null> => {
    const m = await import('../../laws/LawsClient'), m0 = lawAreaList[0]?.match[0]
    if (!m0) return 'This page has no topic to keep a rule under.'
    const sub = m0.subs?.[0] ?? ''
    const d = { ...m.lawBlank(m0.cat), subcategory: sub, law_type: 'standing', title: v.title, text: v.text }
    const r = await fetch('/api/page-laws', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...d, minutes: null, violations: [{ text: v.breaks, points: v.points, by: 'staff' }] }) }).catch(() => null)
    const j = await r?.json().catch(() => ({})) as { error?: string } | undefined
    if (!r || !r.ok) return j?.error ?? 'Could not add the rule.'
    dropJson(`/api/page-laws?cats=${encodeURIComponent(lawCats)}`); reloadLaws()
    return null
  }
  // A task added by hand from the To do table (19 Dec 2026): a recurring task under this page's first topic, with the one violation line the server asks for.
  const makeNewTask = async (v: { title: string; text: string; assignment: string; frequency: string; days: string[]; time: string; minutes: number | null; breaks: string; points: number }): Promise<string | null> => {
    const m = await import('../../laws/LawsClient'), m0 = lawAreaList[0]?.match[0]
    if (!m0) return 'This page has no topic to keep a task under.'
    const d = { ...m.lawBlank(m0.cat), subcategory: m0.subs?.[0] ?? '', law_type: 'recurring', title: v.title, text: v.text, assignment: v.assignment, frequency: v.frequency, days: v.days, law_time: v.time, minutes: v.minutes }
    const r = await fetch('/api/page-laws', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...d, violations: [{ text: v.breaks, points: v.points, by: 'staff' }] }) }).catch(() => null)
    const j = await r?.json().catch(() => ({})) as { error?: string } | undefined
    if (!r || !r.ok) return j?.error ?? 'Could not add the task.'
    dropJson(`/api/page-laws?cats=${encodeURIComponent(lawCats)}`); reloadLaws()
    return null
  }
  const [rulesOpen, setRulesOpen] = useState(false)
  const [detailLaw, setDetailLaw] = useState<FullLaw | null>(null)   // the shared details card (ⓘ)
  // The owner's pages quietly note which flag laws a flag already shows by itself, so the Law book can list the ones still unlinked.
  const seenSent = useRef(false)
  useEffect(() => {
    if (!owner || seenSent.current || pageLaws.length === 0) return
    const ids = p.chips.filter(c => c.kind === 'flag').map(c => lawForChip(c.key)?.id).filter((x): x is number => !!x)
    if (ids.length) { seenSent.current = true; void fetch('/api/flag-law-links', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seen: ids }) }).catch(() => {}) }
  }, [owner, pageLaws, links]) // eslint-disable-line react-hooks/exhaustive-deps
  // The owner's voice instructions for this page (recorded in Customise this page): a Play button for everyone.
  const { data: voiceRaw } = useJson<{ notes?: Record<string, { url: string }>; data?: { notes?: Record<string, { url: string }> } }>('/api/list-voice', {})
  const { data: howRaw, reload: reloadHow } = useJson<{ howto?: Record<string, string>; checks?: string[]; managersOnly?: string[]; cols?: Record<string, string[]>; showNames?: string[]; exclusions?: Record<string, FixExclusion>; data?: { howto?: Record<string, string>; checks?: string[]; managersOnly?: string[]; cols?: Record<string, string[]>; showNames?: string[]; exclusions?: Record<string, FixExclusion> } }>('/api/fix-howto', {})
  const howto = howRaw?.howto ?? howRaw?.data?.howto ?? {}
  const checkSet = howRaw?.checks ?? howRaw?.data?.checks ?? []
  const mgrOnly = howRaw?.managersOnly ?? howRaw?.data?.managersOnly ?? []
  const namesOn = howRaw?.showNames ?? howRaw?.data?.showNames ?? []   // setting fix_label_names: fix tasks whose label names the people, not the position
  const fixColsMap = howRaw?.cols ?? howRaw?.data?.cols ?? {}   // setting fix_cols: the columns each fix task's rows show
  const fixCols = fixPage && active ? fixColsMap[`${p.persistKey ?? ''}|${active.key}`] : undefined
  const fixEditFor = (c: EngineChip<T>) => ({ link: p.persistKey ? { listKey: p.persistKey, chipKey: c.key } : undefined, days: p.fixDays?.(c.key), textKey: `${p.persistKey ?? ''}|${c.key}`, howText: howto[`${p.persistKey ?? ''}|${c.key}`], fallback: c.fix?.line ?? '', isCheck: isCheck(c.key), showCheck: true, managersOnly: isMgrOnly(c.key), showNames: namesOn.includes(`${p.persistKey ?? ''}|${c.key}`), exclude: { value: (howRaw?.exclusions ?? howRaw?.data?.exclusions ?? {})[`${p.persistKey ?? ''}|${c.key}`] ?? {}, options: p.excludeOptions ?? { types: [], gmc: [], groups: [], items: [] } }, colsNone: (fixColsMap[`${p.persistKey ?? ''}|${c.key}`] ?? []).includes('__none__'), cols: Object.entries(p.cols as Record<string, EngineCol<unknown>>).filter(([k, v]) => v?.label && !(k.startsWith('why_') && k !== 'why_' + c.key) && !(k.startsWith('cf_') && k !== 'cf_' + c.key) && !(['sp', 'grp'].includes(k) && (p.cols as Record<string, unknown>)['e' + k])).map(([k, v]) => ({ key: k, label: v.label, on: (fixColsMap[`${p.persistKey ?? ''}|${c.key}`] ?? c.fix?.keys ?? []).includes(k) })), onSaved: reloadHow })
  const colOf = (k: string) => (owner ? p.columnOf?.(k) ?? null : null)
  const colBtn = (c?: EngineChip<T> | null) => { const o = c ? colOf(c.key) : null; if (o?.col === 'eint') return <div className="mt-2"><CountPanel /></div>; if (o?.col) return <div className="mt-2"><ColumnPanel col={o.col} hidePoints tasks={p.chips.filter(x => x.kind === 'flag' && p.columnOf?.(x.key)?.col === o.col).map(x => ({ label: x.label, check: isCheck(x.key), n: everyRow.filter(x.test).length, go: () => { setLawCard(null); setMenu(null); setFilter(x.key) } }))} /></div>; return o ? <button type="button" onClick={() => { setLawCard(null); setMenu(null); o.open() }} className="mt-2 w-full rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-left text-[13px] font-bold text-slate-800">⚙ Who, points and when: change in the {o.label} column settings</button> : null }
  // Holding a column's header (owner and Joe) opens the task card of the fix task behind it, with the column's own settings inside: the one place for the column.
  const [colSheet, setColSheet] = useState<string | null>(null)
  const [todoOpen, setTodoOpen] = useState(false)   // the To do page: a table like Rules and tasks (16 Dec 2026)
  // The page's 📜 button (PageGuide) asks for this list's To do table; a list that holds that area answers it (19 Dec 2026). A page with no list falls back to the old sheet.
  useEffect(() => { const f = (e: Event) => { const d = (e as CustomEvent).detail as { area?: string; handled?: boolean } | undefined; if (d?.area && p.lawsArea && p.lawsArea.split(',').includes(d.area)) { d.handled = true; setTodoOpen(true) } }; window.addEventListener('open-todo', f); return () => window.removeEventListener('open-todo', f) }, [p.lawsArea])
  const colEvt = useRef<(e: Event, forceCol?: string) => void>(() => {})
  colEvt.current = (e: Event, forceCol?: string) => {
    if (!owner) return
    const col = forceCol ?? String((e as CustomEvent).detail?.col ?? ''), key = col ? p.chipOfCol?.(col) : null, chip = key ? p.chips.find(c => c.key === key) : null
    if (chip) { e.preventDefault(); setMenu(null); setLawCard({ law: lawForChip(chip.key) ?? null, chip }); return }
    if (col && p.colInfo?.(col)) { e.preventDefault(); setMenu(null); setColSheet(col) }   // no task card yet (the case is off, or the column is never empty): the settings sheet, with a button to make its task
  }
  useEffect(() => { const f = (e: Event) => colEvt.current(e), g = (e: Event) => colEvt.current(e, 'eint'); window.addEventListener('open-column-settings', f); window.addEventListener('open-count-criteria', g); return () => { window.removeEventListener('open-column-settings', f); window.removeEventListener('open-count-criteria', g) } }, [])
  const srcBtn = (c?: EngineChip<T> | null) => { const o = c && owner ? p.sourceOf?.(c.key) ?? null : null; return o ? <button type="button" onClick={() => { setLawCard(null); setMenu(null); o.open() }} className="mt-2 w-full rounded-xl border border-sky-400 bg-sky-50 px-3 py-2 text-left text-[13px] font-bold text-sky-900">↗ Fix it in {o.label}: that is where this figure is made</button> : null }
  const isMgrOnly = (k: string) => mgrOnly.includes(`${p.persistKey ?? ''}|${k}`)
  const grouped = new Set((p.chipGroups ?? []).flatMap(g => g.keys))
  const isCheck = (k: string) => !grouped.has(k) && checkSet.includes(`${p.persistKey ?? ''}|${k}`)
  // The owner's tools for a fix task (how-to text, check or fault, voice note), shown at the top of its ⓘ card.
  const howPanel = (c?: EngineChip<T> | null, noEdit?: boolean) => (c && owner ? <FixHowPanel noEdit={noEdit} k={`fix:${p.persistKey ?? ''}|${c.key}`} textKey={`${p.persistKey ?? ''}|${c.key}`} fallback={c.fix?.line ?? ''} text={howto[`${p.persistKey ?? ''}|${c.key}`]} note={voiceNotes[`fix:${p.persistKey ?? ''}|${c.key}`]?.url} owner={owner} isCheck={isCheck(c.key)} managersOnly={isMgrOnly(c.key)} onChanged={() => { reloadHow(); dropJson('/api/list-voice'); window.location.reload() }} onSaved={reloadHow} /> : null)
  const ownerTools = (c?: EngineChip<T> | null, noEdit?: boolean) => (c && owner ? <>{howPanel(c, noEdit)}{c.key === 'below' && <BelowDays />}</> : null)
  const voiceNotes = voiceRaw?.notes ?? voiceRaw?.data?.notes ?? {}
  const voice = p.persistKey ? (voiceRaw?.notes ?? voiceRaw?.data?.notes)?.[p.persistKey] : undefined
  const audioEl = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const togglePlay = () => { const a = audioEl.current; if (!a) return; if (playing) { a.pause(); a.currentTime = 0; setPlaying(false) } else { void a.play().then(() => setPlaying(true)).catch(() => setPlaying(false)) } }
  const pages = useMemo(() => {
    if (fixPage) return [fixCols ? { ...fixPage, keys: fixCols.filter(k => (p.cols as Record<string, unknown>)[k]) } : fixPage]
    if (!layout) return p.pages
    const hp = new Set(layout.hiddenPages ?? []), hc = new Set(layout.hiddenCols ?? []), ord = layout.order ?? []
    const rank = (t: string) => { const i = ord.indexOf(t); return i < 0 ? 999 : i }
    // The owner's order of the columns inside a page (Customise this page): the columns named in it first, in that order; any others after, as before.
    const inOrder = (title: string, keys: string[]) => { const co = layout.colOrder?.[title]; if (!co?.length) return keys; const r = (k: string) => { const i = co.indexOf(k); return i < 0 ? 999 : i }; return [...keys].sort((a, b) => r(a) - r(b)) }
    const out = p.pages.filter(pg => !hp.has(pg.title)).map(pg => ({ ...pg, keys: inOrder(pg.title, pg.keys.filter(k => !hc.has(k))) })).filter(pg => pg.keys.length > 0 || pg.custom)
    const sorted = out.length ? [...out].sort((a, b) => rank(a.title) - rank(b.title)) : p.pages
    // Arranged by the columns (Customise this page): every column in the owner's one order, and the swipe pages are made by packing them left to right to the width of the screen.
    // (216, 2 Jan 2027) Columns stand on their own: the flat view is the default; a list shows its pages only when the owner turns Arrange by the columns off.
    if (layout.flat !== false && !sorted.some(pg => pg.custom)) {
      const fz = new Set(p.frozen ?? []), seen = new Set<string>(), keys: string[] = []
      for (const pg of sorted) for (const k of pg.keys) if (!fz.has(k) && !seen.has(k) && (p.cols as Record<string, EngineCol<T> | undefined>)[k]) { seen.add(k); keys.push(k) }
      const fo = layout.flatOrder ?? [], r = (k: string) => { const i = fo.indexOf(k); return i < 0 ? 999 : i }
      keys.sort((a, b) => r(a) - r(b))
      const budget = Math.max(200, (typeof window !== 'undefined' ? window.innerWidth : 400) - (p.leftWidth ?? 150) - 24 - (p.frozen ?? []).reduce((a, k) => a + ((p.cols as Record<string, EngineCol<T> | undefined>)[k]?.w ?? 0), 0))
      const packed: EnginePage[] = [], cl = (k: string) => { const c = (p.cols as Record<string, EngineCol<T>>)[k]; return c.title ?? c.label }
      const name = (ks: string[]) => { const t = ks.length > 1 ? `${cl(ks[0])} to ${cl(ks[ks.length - 1])}` : cl(ks[0]); return packed.some(x => x.title === t) ? `${t} (${packed.length + 1})` : t }   // a page is named by its first and last column
      let cur: string[] = [], w = 0
      for (const k of keys) { const cw = (p.cols as Record<string, EngineCol<T>>)[k].w; if (cur.length && w + cw > budget) { packed.push({ title: name(cur), line: 'The columns in your order.', keys: cur, how: [] }); cur = []; w = 0 } cur.push(k); w += cw }
      if (cur.length) packed.push({ title: name(cur), line: 'The columns in your order.', keys: cur, how: [] })
      if (packed.length) return packed
    }
    return sorted
  }, [fixPage, fixCols, p.pages, layout, p.cols, p.frozen, p.leftWidth])
  // Each column is as wide as its longest figure needs (and its header, shortened when that helps), never wider than its designed width.
  const fit = useMemo(() => {
    const sample: T[] = []
    const take = (list: T[]) => { for (const r of list.slice(0, 120)) { sample.push(r); for (const k of (p.childrenOf?.(r) ?? []).slice(0, 4)) sample.push(k) } }
    take(p.rows); for (const v of p.views ?? []) take(v.rows)
    const out: Record<string, { w: number; label: string }> = {}
    for (const [k, col] of Object.entries(p.cols)) {
      let maxLen = 0
      try { for (const r of sample) { const t = textOf(col.render(r)).length; if (t > maxLen) maxLen = t } } catch { maxLen = 99 }
      const names = col.names ? [col.names[0], col.names[1]] : null
      const longestWord = (s: string) => s.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0)
      const contentPx = maxLen * 7 + 10   // bold figures and the cedi sign are wider than plain text, so a number never touches its neighbour
      let label = col.label
      const hdrPx = (s: string) => (names ? Math.max(longestWord(names[0]), longestWord(names[1])) : longestWord(s)) * 5.9 + (col.sort ? 9 : 4)
      if (!names && SHORT[col.label] && hdrPx(col.label) > contentPx) label = SHORT[col.label]
      const w = col.align === 'left' || col.fixed ? col.w : Math.min(col.w, Math.max(26, contentPx, hdrPx(label)))
      out[k] = { w, label }
    }
    return out
  }, [p.rows, p.views, p.cols, p.childrenOf]) // eslint-disable-line react-hooks/exhaustive-deps
  const laid = useMemo(() => pages.map(pg => {
    const keys = pg.keys.filter(k => !(p.frozen ?? []).includes(k))
    // Compact: every list packs its columns to their natural width (a little tighter than designed) instead of spreading them across the screen, so the gaps between columns are small and more columns show at once.
    const NAT = 1
    const wOf = (k: string) => fit[k]?.w ?? p.cols[k]?.w ?? 50
    const sum = (keys.reduce((a, k) => a + wOf(k), 0) || 1) * NAT
    const sc = pg.wide ? 1 : Math.min(1, pageW / sum) * NAT   // a wide page keeps every column at its natural width and scrolls on past the screen
    return keys.map(k => ({ key: k, col: p.cols[k] ? { ...p.cols[k], label: fit[k]?.label ?? p.cols[k].label } : p.cols[k], w: wOf(k) * sc })).filter(x => x.col)
  }), [pages, pageW, p.cols, p.frozen, p.tight, fit])
  const pageWs = pages.map((pg, i) => (pg.wide ? Math.max(pageW, Math.ceil(laid[i]?.reduce((a, x) => a + x.w, 0) ?? 0) + 8) : pageW))   // each page's width: the screen, or more for a wide page
  const pageXs = pageWs.map((_, i) => pageWs.slice(0, i).reduce((a, b) => a + b, 0))
  const totalW = pageWs.reduce((a, b) => a + b, 0)
  if (p.controlRef) p.controlRef.current = setFilter
  flagSetter.current = setFilter
  useEffect(() => { if (p.rejectFilters?.includes(filter)) setFilter('all') }) // eslint-disable-line react-hooks/exhaustive-deps

  const kids = (r: T): T[] => p.childrenOf?.(r) ?? []
  // Open = the master setting, flipped for the parents that were tapped on their own.
  const isOpen = (r: T) => !!p.alwaysOpen || !!p.openAlways?.(r) || (active ? pinned.has(p.rowKey(r)) : (allOpen ? !openKeys.has(p.rowKey(r)) : openKeys.has(p.rowKey(r))))
  const rowTap = (r: T) => { if (p.toggleOnRowClick && kids(r).length > 0) toggleKey(p.rowKey(r)); else p.onRowClick?.(r) }
  const toggleKey = (k: string) => active ? setPinned(prev => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n }) : setOpenKeys(prev => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n })
  // Every row the chips can count: the parents and their children.
  const everyRow = useMemo(() => baseRows.flatMap(r => [r, ...kids(r)]), [baseRows, p.childrenOf]) // eslint-disable-line react-hooks/exhaustive-deps
  // My share of an open flag that is split between positions: the rows, in a fixed order, go to each position in turn.
  mineRef.current = (() => {
    if (!mineOn || !activeBase) return null
    const P = sharePos(activeBase.key), me = own?.me ?? []
    if ((P.length < 2 && P[0] !== 'staff') || me.length === 0) return null
    const num = (k: string) => { const m = k.match(/(\d+)(?!.*\d)/); return m ? Number(m[1]) : NaN }
    const ids = everyRow.filter(activeBase.test).map(r => p.rowKey(r)).sort((x, y) => { const a = num(x), b = num(y); return Number.isNaN(a) || Number.isNaN(b) ? x.localeCompare(y) : a - b }), mine = new Set<string>()
    const slots = P.flatMap(x => (x === 'staff' ? (own?.staff ?? []).map(n => `staff:${n}`) : [x]))
    if (!slots.length) return null
    ids.forEach((id, i) => { if (me.includes(slots[i % slots.length])) mine.add(id) })
    return mine
  })()
  // The search is applied before the rows reach the list: say how many of its matches the chosen Filter is hiding (one tap shows them).
  const hiddenByChip = p.searching && active ? baseRows.filter(r => !(active.test(r) || kids(r).some(active.test))).length : 0
  const visible = useMemo(() => {
    let tops = baseRows
    if (p.pageFilter && !fixPage) tops = tops.filter(r => p.pageFilter!(r, pageIdx))
    if (active) tops = tops.filter(r => active.test(r) || kids(r).some(active.test))
    const qq = p.searchText ? q.trim().toLowerCase() : ''
    const hit = (r: T) => p.searchText!(r).toLowerCase().includes(qq)
    if (qq) tops = tops.filter(r => hit(r) || kids(r).some(hit))
    if (sort) {
      const col = sort.key === '__left' ? (p.leftSort ? { sort: p.leftSort } : undefined) : p.cols[sort.key]
      if (col?.sort) {
        const f = col.sort
        tops = [...tops].sort((a, b) => { const x = f(a), y = f(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (x < y ? -1 : x > y ? 1 : 0) * sort.dir })
      }
    }
    const out: { row: T; depth: number; band?: boolean }[] = []
    const tot = p.totalOf && tops.length > 0 ? p.totalOf(tops) : null
    if (tot) out.push({ row: tot, depth: 0 })
    // Bands: a thin name row above each run of rows that share a key (the person, on the Everyone task list). Not while sorted: a sort mixes the runs.
    const gk = !sort && p.groupKey && p.groupRow ? p.groupKey : null
    const runN = new Map<string, number>()
    if (gk) for (const r of tops) runN.set(gk(r), (runN.get(gk(r)) ?? 0) + 1)
    let lastG: string | null = null
    for (const r of tops) {
      if (gk) { const g = gk(r); if (g !== lastG) { const br = p.groupRow!(r, runN.get(g) ?? 0); if (br) out.push({ row: br, depth: 0, band: true }); lastG = g } }
      out.push({ row: r, depth: 0 })
      const ks = kids(r)
      if (ks.length === 0) continue
      // Always open: every sale shows, unless a chip is on: a chip that matches the day keeps all its sales, a chip about sales keeps only the matching ones.
      const shownKids = p.alwaysOpen && p.hideChildren ? (active ? ks.filter(active.test) : []) : p.alwaysOpen ? (!active || active.test(r) ? ks : ks.filter(active.test)) : isOpen(r) ? ks : active && !active.test(r) ? ks.filter(active.test) : []
      const searched = qq && !hit(r) ? ks.filter(hit) : shownKids   // a search that matches only some sales shows just those
      for (const k of searched) out.push({ row: k, depth: 1 })
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseRows, active, q, pageIdx, fixPage, sort, p.cols, openKeys, pinned, allOpen, p.childrenOf, p.hideChildren, mineOn, own])
  const onShownRef = useRef(props0.onShownRows); onShownRef.current = props0.onShownRows
  useEffect(() => { onShownRef.current?.(visible.filter(v => v.depth === 0).map(v => v.row)) }, [visible])

  // Refresh: put the list back as it was (see persistKey).
  const skipReset = useRef(false)
  const pendingPage = useRef<number | null>(null)
  const saveReady = useRef(false)
  useEffect(() => {
    if (skipReset.current) { skipReset.current = false; return }
    wrapEl.current?.scrollTo({ left: 0 })
    setSort(active?.sort ?? null)
    setShown(80)
    setPageIdx(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter])
  useEffect(() => {
    if (!p.persistKey) return
    try {
      const raw = sessionStorage.getItem('gm:list:' + p.persistKey)
      if (raw) {
        const s = JSON.parse(raw) as { f?: string; s?: { key: string; dir: 1 | -1 } | null; o?: boolean; p?: number; v?: string | null }
        if (s.f && s.f !== 'all' && !chipAsked.current) { skipReset.current = true; setFilter(s.f) }   // not when a fix was just asked for (a Tasks page tap): that one stays
        if (s.s !== undefined) setSort(s.s)
        if (s.o !== undefined) { setAllOpen(!!s.o); setOpenKeys(new Set()) }
        if (s.v) setView(s.v)
        if (s.p) { pendingPage.current = s.p; setPageIdx(s.p) }
      }
    } catch { /* private window */ }
    saveReady.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (pendingPage.current == null || !wrapW || laid.length === 0) return
    wrapEl.current?.scrollTo({ left: pageXs[pendingPage.current] ?? pageW * pendingPage.current })
    pendingPage.current = null
  }, [wrapW, laid.length, pageW])
  useEffect(() => {
    if (!p.persistKey || !saveReady.current) return
    try { sessionStorage.setItem('gm:list:' + p.persistKey, JSON.stringify({ f: filter, s: sort, o: allOpen, p: pageIdx, v: view })) } catch { /* private window */ }
  }, [p.persistKey, filter, sort, allOpen, pageIdx, view])

  const dualHdr = Object.values(p.cols).some(c => c.names)
  const hh = dualHdr ? 'h-10' : 'h-8'
  const ind = (key: string) => (sort?.key === key ? (sort.dir === -1 ? '▼' : '▲') : '')
  // Long press on a header (owner and Joe) opens that column's settings, when the column has some (15 Dec 2026). A faint gear marks such a header.
  const hdrPress = useRef<{ t: ReturnType<typeof setTimeout> | null; fired: boolean }>({ t: null, fired: false })
  const [originCol, setOriginCol] = useState<EngineCol<T> | null>(null)
  const [tipCol, setTipCol] = useState<{ key: string; label: string; tip: string; sortable: boolean } | null>(null)
  const openColSettings = (col: EngineCol<T>) => { hdrPress.current.fired = true; try { navigator.vibrate?.(30) } catch {} ; if (col.settings) window.dispatchEvent(new CustomEvent(col.settings.event, { detail: col.settings.detail, cancelable: true })); else if (col.origin) setOriginCol(col) }
  const stopPress = () => { if (hdrPress.current.t) { clearTimeout(hdrPress.current.t); hdrPress.current.t = null } }
  // A thin line between every two columns (22 Dec 2026), drawn as background lines so the cells keep their layout.
  const colLines = (ws: number[], start = 0): React.CSSProperties | undefined => (ws.length ? { backgroundImage: ws.map(() => 'linear-gradient(#cbd5e1,#cbd5e1)').join(','), backgroundSize: ws.map(() => '1px 100%').join(','), backgroundPosition: ws.map((_, i) => `${start + ws.slice(0, i).reduce((a, b) => a + b, 0)}px 0`).join(','), backgroundRepeat: 'no-repeat' } : undefined)
  const head = (key: string, col: EngineCol<T>, w: number) => (
    <button key={key} type="button" disabled={!col.sort && !col.tip} title={col.from ? `${col.tip ?? ''} (From the ${col.from.page} page: tap a figure to open it.)` : col.settings && owner ? `${col.tip ?? ''} Hold to change its settings: ${col.settings.label}.` : col.origin ? `${col.tip ?? ''} (Calculated: ${col.origin.made}${owner ? ' Hold to open where it is made.' : ''})` : col.tip}
      {...((col.settings || col.origin) && owner ? { onPointerDown: () => { hdrPress.current.fired = false; stopPress(); hdrPress.current.t = setTimeout(() => openColSettings(col), 550) }, onPointerUp: stopPress, onPointerLeave: stopPress, onPointerCancel: stopPress, onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); stopPress(); openColSettings(col) } } : {})}
      onClick={() => { if (hdrPress.current.fired) { hdrPress.current.fired = false; return } if (col.tip) { setTipCol({ key, label: col.title ?? (col.names ? col.names.join(' / ') : col.label), tip: col.tip, sortable: !!col.sort }); return } setSort(s => s?.key === key ? (s.dir === -1 ? { key, dir: 1 } : null) : { key, dir: -1 }) }}
      style={{ width: w }}
      className={`relative flex shrink-0 select-none flex-col overflow-hidden whitespace-nowrap border-l border-slate-300 ${col.align === 'left' ? 'text-left' : 'text-right'} font-bold uppercase tracking-tight ${dualHdr ? 'h-10' : 'h-8'} ${sort?.key === key ? 'text-blue-700' : 'text-gray-500'} ${fixPage && !p.lockFilter && fixPage.keys.find(k => !(p.frozen ?? []).includes(k)) === key ? 'rounded bg-amber-100 !text-amber-900' : ''}`}>
      {col.names
        ? <>
            <span className={`flex h-5 items-center ${col.align === 'left' ? 'justify-start' : 'justify-end'} border-b border-white px-0.5 text-[9px] leading-none ${sort?.key === key ? 'bg-white' : 'bg-white text-slate-700'}`}>{col.names[0]}{ind(key)}</span>
            <span className={`flex h-5 items-center ${col.align === 'left' ? 'justify-start' : 'justify-end'} bg-sky-100 px-0.5 text-[9px] leading-none text-sky-800`}>{col.names[1]}</span>
          </>
        : <span className={`flex flex-1 items-center ${col.align === 'left' ? 'justify-start' : 'justify-end'} px-0.5 text-[10px] leading-[1.05] ${dualHdr ? 'bg-gray-100' : ''}`}>{col.settings && owner ? <span aria-hidden="true" className="mr-0.5 text-[9px] font-extrabold text-slate-500">⚙</span> : col.origin ? <span aria-hidden="true" className="mr-0.5 text-[9px] font-extrabold text-sky-600">↗</span> : null}{(() => { const ws = col.label.split(' '); return ws.length > 1 && col.label.length > 6 ? <span className="flex flex-col" style={{ textAlign: col.align === 'left' ? 'left' : 'right' }}><span>{ws[0]}</span><span>{ws.slice(1).join(' ')}</span></span> : col.label })()}{col.from && <span aria-hidden="true" className="ml-0.5 text-[10px] font-extrabold text-indigo-500">↗</span>}{ind(key)}</span>}
    </button>
  )
  // A figure made on another page is a link to that page.
  const cell = (col: EngineCol<T>, r: T): ReactNode => {
    const v = col.render(r)
    const rr = r as unknown as { isTotal?: boolean; isPeriod?: boolean }
    if (!col.from || v == null || rr.isTotal || rr.isPeriod) return v
    return <button type="button" onClick={ev => { ev.stopPropagation(); col.from!.go(r) }} aria-label={`Open the ${col.from.page} page`} className="chip-sm !min-h-0 inline-flex max-w-full items-center justify-end underline decoration-indigo-400 decoration-dotted underline-offset-2">{v}</button>
  }
  const todoAll = layout?.todoAll !== false && !!p.chipRows
  const chipSrc = todoAll ? p.chipRows! : everyRow
  const chipsOf = (kind: 'flag' | 'info') => (view ? [] : p.chips.filter(c => c.kind === kind && (filter === c.key || (todoAll && kind === 'flag' ? true : chipSrc.some(c.test)))))
  const help = pages[pageIdx]
  // The page band that is above the column headers stays under them (15 Dec 2026), until the next page's band reaches the top and takes its place.
  const rootEl = useRef<HTMLDivElement | null>(null), stickyEl = useRef<HTMLDivElement | null>(null), stripEl = useRef<HTMLDivElement | null>(null)
  const [stickKey, setStickKey] = useState<string | null>(null)
  useEffect(() => {
    if (!p.groupKey || !rootEl.current || !stickyEl.current) return
    const root = rootEl.current, sticky = stickyEl.current
    let sc: HTMLElement | Window = window
    for (let n: HTMLElement | null = sticky.parentElement; n; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if (o === 'auto' || o === 'scroll') { sc = n; break } }
    let raf = 0
    const update = () => {
      raf = 0
      const base = sticky.getBoundingClientRect().bottom   // the strip overlays below the headers and takes no room, so it never moves the rows
      let key: string | null = null
      root.querySelectorAll<HTMLElement>('[data-gband]').forEach(el => { if (el.getBoundingClientRect().top <= base + 1) key = el.getAttribute('data-gband') })
      setStickKey(k => (k === key ? k : key))
    }
    const on = () => { if (!raf) raf = requestAnimationFrame(update) }
    sc.addEventListener('scroll', on, { passive: true }); window.addEventListener('resize', on); update()
    return () => { sc.removeEventListener('scroll', on); window.removeEventListener('resize', on); if (raf) cancelAnimationFrame(raf) }
  }, [p.groupKey, visible.length])   // eslint-disable-line react-hooks/exhaustive-deps
  const stickBand = stickKey ? visible.find(v => v.band && p.rowKey(v.row) === stickKey) : undefined

  return (
    <div ref={rootEl} className="bg-white" style={{ paddingBottom: 'var(--live-search-h, 0px)' }}>
      <div ref={stickyEl} className="sticky top-0 z-20 bg-white">
        {p.topSlot}
        {hiddenByChip > 0 && active && <button type="button" onClick={() => { setView(null); setFilter('all') }} className="flex w-full items-center justify-between gap-2 border-b border-amber-300 bg-amber-100 px-3 py-1.5 text-left text-[12px] font-bold text-amber-900"><span>{hiddenByChip} more {hiddenByChip === 1 ? 'match' : 'matches'} your search but {hiddenByChip === 1 ? 'is' : 'are'} hidden by {active.label}</span><span className="shrink-0 underline">Show all</span></button>}
        {!p.lockFilter && !lawsPage && <div className={chipSlot ? 'hidden' : 'border-b border-gray-200 px-1.5 py-0.5'}>
          {(() => {
            // The chips are four dropdowns: Flags, Info, Views (switch the whole list) and Elsewhere (open another page). The biggest flag stays beside them as a chip.
            const seesMgr = owner || (own?.me ?? []).some(x => x === 'manager' || x === 'ceo')   // managers and owners also see the tasks marked 🔒
            const flags = chipsOf('flag').filter(c => (seesMgr || !isMgrOnly(c.key)) && !hiddenFixes.includes(`${p.persistKey ?? ''}|${c.key}`)), infos = chipsOf('info')
            const shownExtras = (p.extras ?? []).filter(x => x.n > 0)
            const count = (c: EngineChip<T>) => chipSrc.filter(c.test).length
            const flagTotal = flags.filter(c => !c.hideRow).reduce((a, c) => a + count(c), 0)
            const todoRows: TodoRow[] = [
              ...flags.filter(c => !c.hideRow).map(c => { const tl = lawForChip(c.key), nk = `${p.persistKey ?? ''}|${c.key}`, w = ownerOfChip(c.key) ?? (tl?.law_type === 'target' ? whoOfLaw(tl) : null), fc = p.fixColumn?.(c.key); return { key: 'f:' + c.key, kind: isCheck(c.key) ? 'check' as const : 'fix' as const, col: fc?.label ?? '', ord: fc?.ord ?? 99, title: c.label, who: w ? w.replace(/^(manager|ceo|opener|closer)\s+/i, '') : '', pts: tl ? parseViolations(tl.violations).reduce((m, v) => Math.max(m, v.points), 0) : null, n: count(c), how: howto[nk] ?? c.fix?.line ?? '', facts: staffLine(tl), when: '', mgr: isMgrOnly(c.key), chipKey: c.key, law: tl ?? null, colId: p.columnOf?.(c.key)?.col, pos: own?.shares?.[nk]?.length ? own.shares[nk] : own?.owners?.[nk] ? [own.owners[nk]] : [], viol: tl ? parseViolations(tl.violations) : [], fe: owner ? (fixEditFor(c) as unknown as FixFe) : undefined } }),
              ...taskLaws.map(l => { const kept = l.kept; return { key: 't:' + l.id, kind: 'task' as const, col: 'Task', ord: 200, title: l.title || l.text, who: whoOfLaw(l).replace(/^(manager|ceo|opener|closer)\s+/i, ''), pts: parseViolations(l.violations).reduce((m, v) => Math.max(m, v.points), 0) || null, n: null, how: '', facts: staffLine(l), when: kept ? (kept.of > 0 ? `${kept.done}/${kept.of}` : kept.last ? 'done' : 'not yet') : l.law_type === 'target' ? 'weekly' : '', mgr: false, law: l, pos: [], viol: parseViolations(l.violations) } }),
              ...(lawCats ? pageRules : []).map(l => ({ key: 'r:' + l.id, kind: 'rule' as const, col: 'Rule', ord: 300, title: l.title || l.text, who: '', pts: parseViolations(l.violations).reduce((m, v) => Math.max(m, v.points), 0) || null, n: null, how: '', facts: '', when: '', mgr: false, law: l, pos: [], viol: parseViolations(l.violations) })),
            ].sort((a, b) => { const rk = (r: TodoRow) => ((r.kind === 'fix' || r.kind === 'check') && r.n === 0 ? 9 : ['fix', 'check', 'task', 'rule'].indexOf(r.kind)); return (rk(a) - rk(b)) || a.ord - b.ord })   // grouped by kind: Fix, Check, Task, Rule, then everything with nothing open
            const activeFlag = flags.find(c => c.key === filter) ?? (negOf && activeBase ? activeBase : undefined), activeInfo = infos.find(c => c.key === filter)
            const allBtn = p.hideAllChip ? null : <button type="button" onClick={() => { setView(null); setFilter('all') }} className={`${chipSlot ? 'chip-xs shrink-0 whitespace-nowrap rounded-full border px-2 text-[11px] font-bold leading-[20px]' : CHIP} ${filter === 'all' && !view ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>All {p.rows.length}</button>
            const chipBtn = (c: EngineChip<T>) => {
              const n = count(c), on = filter === c.key
              return <button key={c.key} type="button" onClick={() => setFilter(on ? 'all' : c.key)} className={`${CHIP} ${on ? 'border-amber-600 bg-amber-600 text-white' : 'border-amber-400 bg-amber-50 text-amber-900'}`}><span className="mr-px text-[9px]" aria-hidden="true">🚩</span>{c.label} {n}</button>
            }
            const CH = chipSlot ? 'chip-xs shrink-0 whitespace-nowrap rounded-full border px-2 text-[11px] font-bold leading-[20px]' : CHIP
            const openBtn = (key: 'flag' | 'info' | 'views' | 'extras' | 'rules', label: ReactNode, active: boolean, tone: 'amber' | 'sky' | 'slate' | 'red', title: string) => (
              <button type="button" aria-haspopup="listbox" aria-expanded={menu?.key === key} title={title} onClick={ev => { if (key === 'flag') { setMenu(null); setTodoOpen(true); return } const r = ev.currentTarget.getBoundingClientRect(); setMenu(m => (m?.key === key ? null : { key, top: r.bottom + 4 })) }}
                className={`${CH} ${active ? (tone === 'amber' ? 'border-amber-600 bg-amber-600 text-white' : tone === 'sky' ? 'border-sky-700 bg-sky-700 text-white' : tone === 'red' ? 'border-red-600 bg-red-600 text-white' : 'border-slate-700 bg-slate-700 text-white') : tone === 'amber' ? 'border-amber-400 bg-amber-50 text-amber-900' : tone === 'sky' ? 'border-sky-300 bg-sky-50 text-sky-900' : tone === 'red' ? 'border-red-300 bg-red-50 text-red-900' : 'border-slate-300 bg-white text-slate-700'}`}>{label} ▾</button>
            )
            const levels = Array.from(new Set(p.chips.map(c => c.level ?? '_')))
            const row = (key: string, text: ReactNode, n: number | null, on: boolean, go: () => void, red?: boolean) => (
              <button key={key} type="button" role="option" aria-selected={on} onClick={() => { go(); setMenu(null) }} className={`flex min-h-[24px] w-full items-center justify-between gap-2 border-b border-gray-100 px-3 py-0 text-left text-[11px] ${on ? 'bg-blue-50 font-bold text-blue-800' : 'text-gray-900'}`}>
                <span className="min-w-0 truncate">{text}</span>{n != null && <span className={`shrink-0 rounded-full px-2 text-[12px] font-bold ${red ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-700'}`}>{n > 999 ? '999+' : n}</span>}
              </button>
            )
            const chipRows = (list: EngineChip<T>[]) => levels.map(lv => {
              const inLv = list.filter(c => (c.level ?? '_') === lv)
              if (!inLv.length) return null
              return <div key={lv}>{levels.length > 1 && p.levelLabels?.[lv] && <p className="bg-gray-50 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">{p.levelLabels[lv]}</p>}{[...(todoAll ? [...inLv].sort((x, y) => (count(x) === 0 ? 1 : 0) - (count(y) === 0 ? 1 : 0)) : inLv)].sort((x, y) => (p.fixColumn ? (p.fixColumn(x.key)?.ord ?? 99) - (p.fixColumn(y.key)?.ord ?? 99) : 0) || ((todoAll ? (count(x) === 0 ? 1 : 0) - (count(y) === 0 ? 1 : 0) : 0))).map(c => c.kind === 'info' && (c.about || c.fix?.line) ? <div key={c.key} className="border-b border-gray-100"><div className="flex items-stretch"><button type="button" role="option" aria-selected={filter === c.key} onClick={() => { setFilter(filter === c.key ? 'all' : c.key); setMenu(null) }} className={`flex min-h-[34px] min-w-0 flex-1 items-center justify-between gap-2 px-3 py-1 text-left text-[13px] ${filter === c.key ? 'bg-blue-50 font-bold text-blue-800' : 'text-gray-900'}`}><span className="min-w-0 truncate">{c.label}</span><span className="shrink-0 rounded-full bg-gray-100 px-2 text-[12px] font-bold text-gray-700">{count(c) > 999 ? '999+' : count(c)}</span></button><button type="button" aria-label={`What ${c.label} means`} aria-expanded={aboutKey === c.key} onClick={() => setAboutKey(k => (k === c.key ? null : c.key))} className="shrink-0 border-l border-gray-100 px-3 text-[15px]">ⓘ</button></div>{aboutKey === c.key && <p className="bg-sky-50 px-3 py-1.5 text-[12px] leading-snug text-gray-700">{c.about ?? c.fix?.line}</p>}</div> : c.kind === 'flag' && lawCats ? (() => {
                const n = count(c), nk = `${p.persistKey ?? ''}|${c.key}`, tl = lawForChip(c.key), who = ownerOfChip(c.key) ?? (tl?.law_type === 'target' ? whoOfLaw(tl) : null), badge = tl?.law_type === 'target' ? progBadge(tl) : null
                const how = howto[nk] ?? c.fix?.line, facts = staffLine(tl), on = filter === c.key
                const pick = () => { setFilter(on ? 'all' : c.key); setMenu(null) }
                // One line a task (15 Dec 2026): name, who, points, how many to fix, how many to check, and ⓘ. The how-to, the facts and the clock-in rule are on its ⓘ card.
                const pts = tl ? parseViolations(tl.violations).reduce((m, v) => Math.max(m, v.points), 0) : null, whoShort = who ? who.replace(/^(manager|ceo|opener|closer)\s+/i, '') : ''
                return <div key={c.key} className={`flex min-h-[22px] items-center border-b border-gray-100 pl-3 ${todoAll && n === 0 && !on ? 'opacity-50' : ''} ${on ? 'bg-blue-50' : ''}`}>
                  <span className="w-12 shrink-0 truncate text-[8px] font-extrabold uppercase tracking-tight text-slate-500" title="The column this fix is centred on">{p.fixColumn?.(c.key)?.label ?? ''}</span>
                  <button type="button" role="option" aria-selected={on} onClick={pick} className="flex min-w-0 flex-1 items-center gap-1 py-0 text-left"><span className="min-w-0 truncate text-[11px] font-semibold text-gray-900">{isMgrOnly(c.key) && <span title="Managers and owners only: staff do not see this task">🔒 </span>}{c.label}</span>{isCheck(c.key) && <span className="shrink-0 rounded bg-sky-100 px-0.5 text-[8px] font-bold uppercase text-sky-800">chk</span>}{badge && <span className={`shrink-0 rounded-full px-1.5 text-[10px] font-bold ${badge.bad ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>{badge.text}</span>}</button>
                  <span className="w-10 shrink-0 truncate text-[10px] font-semibold text-indigo-700" title={who ?? ''}>{whoShort}</span>
                  <span className="w-4 shrink-0 text-center text-[10px] font-bold text-red-700">{pts ?? ''}</span>
                  <button type="button" tabIndex={-1} aria-hidden="true" onClick={pick} className={`chip-xs !min-h-0 h-4 w-9 shrink-0 rounded-full text-center text-[10px] font-bold leading-4 ${isCheck(c.key) ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{n > 999 ? '999+' : n}</button>
                  <span className="flex w-7 shrink-0 items-center justify-center">
                    {c.tool && <button type="button" aria-label={c.tool.label} title={c.tool.label} onClick={() => { setMenu(null); c.tool!.onClick() }} className="px-0.5 text-[11px]">{c.tool.icon}</button>}
                    <button type="button" aria-label={`About ${c.label}`} title="About this fix task: how to fix it, who, points" onClick={() => setLawCard({ law: tl ?? null, chip: c })} className={`px-0.5 text-[12px] ${tl ? '' : 'opacity-40'}`}>ⓘ</button>
                  </span>
                  {voiceNotes[`fix:${nk}`] && <RowPlay url={voiceNotes[`fix:${nk}`]!.url} label={c.label} />}
                </div>
              })() : row(c.key, c.label, count(c), filter === c.key, () => setFilter(filter === c.key ? 'all' : c.key), c.kind === 'flag'))}</div>
            })
            const panel = menu && typeof document !== 'undefined' ? createPortal(
              <div className="fixed inset-0 z-[80]" onClick={() => setMenu(null)}>
                <div className="absolute inset-x-2 max-h-[78vh] overflow-y-auto rounded-xl border border-gray-300 bg-white shadow-xl sm:inset-x-auto sm:left-4 sm:w-80" style={{ top: menu.top }} onClick={ev => ev.stopPropagation()} role="listbox">
                  {menu.key === 'flag' && <>{todoAll && chipSrc.length !== everyRow.length && <p className="bg-amber-50 px-3 py-1 text-[11px] leading-snug text-amber-900">Counts are for all {chipSrc.length} items. A Filter or search is on, so the list shows {everyRow.length}. Clear it to see every row.</p>}{(activeFlag) && row('clear', 'Clear: show all', null, false, () => setFilter('all'))}{(p.chipGroups ?? []).map(g => { const inG = flags.filter(c => g.keys.includes(c.key)); return inG.length > 0 ? <div key={g.title}><p className="bg-gray-100 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-700">{g.title}</p>{chipRows(inG)}</div> : null })}{flags.some(c => !c.hideRow && !isCheck(c.key) && !grouped.has(c.key)) && <p className="sticky top-0 z-10 flex items-center bg-gray-100 pl-3 text-[8px] font-extrabold uppercase tracking-wide text-slate-700"><span className="w-12 shrink-0 py-0.5" title="The column the fix is centred on">Column</span><span className="min-w-0 flex-1">To fix</span><span className="w-10 shrink-0">Who</span><span className="w-4 shrink-0 text-center" title="Points if not fixed">Pts</span><span className="w-9 shrink-0 text-center" title="Open items (red) or items to look at again (green)">Open</span><span className="w-7 shrink-0" /></p>}{chipRows(flags.filter(c => !c.hideRow && !grouped.has(c.key)))}{taskLaws.length > 0 && <div><p className="flex items-center bg-gray-100 pl-3 text-[8px] font-extrabold uppercase tracking-wide text-slate-700"><span className="min-w-0 flex-1 py-0.5">Tasks: scheduled</span><span className="w-10 shrink-0">Who</span><span className="w-12 shrink-0 text-center">Done</span><span className="w-7 shrink-0" /></p>{taskLaws.map(l => { const bad = l.kept?.missed_last || (l.kept && l.kept.of > 0 && l.kept.done < l.kept.of), pill = l.law_type === 'recurring' ? (l.kept ? (l.kept.of > 0 ? `${l.kept.done}/${l.kept.of}` : l.kept.last ? 'done' : 'not yet') : 'task') : l.law_type === 'target' ? (progBadge(l)?.text ?? 'weekly') : 'rule', tone = l.law_type === 'recurring' ? (bad ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700') : l.law_type === 'target' && progBadge(l) ? (progBadge(l)!.bad ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700') : 'bg-gray-100 text-gray-600'
                    return <button key={'law' + l.id} type="button" onClick={() => setDetailLaw(l)} className="flex min-h-[22px] w-full items-center gap-1 border-b border-gray-100 pl-3 pr-1 text-left"><span className="shrink-0 rounded bg-green-100 px-1 text-[10px] font-extrabold text-green-800">T</span><span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-gray-900">{l.title || l.text}</span><span className="w-14 shrink-0 truncate text-[11px] font-semibold text-indigo-700">{whoOfLaw(l).replace(/^(manager|ceo|opener|closer)\s+/i, '')}</span><span className={`shrink-0 rounded-full px-2 py-0 text-[11px] font-bold ${tone}`}>{pill}</span><span className="w-8 shrink-0 text-center text-[15px]" aria-hidden="true">ⓘ</span></button> })}</div>}{owner && lawAreaList.length > 0 && row('new-law', <span className="font-bold text-green-700">🔒 ＋ New task</span>, null, false, () => { setMenu(null); void import('../../laws/LawsClient').then(m => { const a0 = lawAreaList[0]; setLawKind('task'); setLawDraft({ ...m.lawBlank(a0.match[0]?.cat ?? ''), law_type: 'recurring', subcategory: a0.addSub ?? a0.match[0]?.subs?.[0] ?? '' }) }) })}{lawCats && pageRules.length > 0 && <><p className="bg-gray-100 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-700">Rules for this page: always apply</p>{pageRules.map(l => row('rule' + l.id, <><span className="mr-1 rounded bg-blue-100 px-1 text-[10px] font-extrabold text-blue-800">R</span>{l.title || l.text}</>, null, false, () => { setMenu(null); setDetailLaw(l) }))}{owner && lawAreaList.length > 0 && row('new-rule', <span className="font-bold text-green-700">🔒 ＋ New rule</span>, null, false, () => { setMenu(null); void import('../../laws/LawsClient').then(m => { const a0 = lawAreaList[0]; setLawKind('rule'); setLawDraft({ ...m.lawBlank(a0.match[0]?.cat ?? ''), law_type: 'standing', subcategory: a0.addSub ?? a0.match[0]?.subs?.[0] ?? '' }) }) })}{row('rules-all', <span className="font-semibold text-blue-700">📖 Record of who broke them{owner ? ', and 🔒 the check list' : ''}</span>, null, false, () => { setMenu(null); setRulesOpen(true) })}</>}</>}
                  {menu.key === 'info' && <>{(activeInfo) && row('clear', 'Clear: show all', null, false, () => setFilter('all'))}{chipRows(infos)}</>}
                  {menu.key === 'views' && <>{view && row('clear', 'Back to the list', null, false, () => setView(null))}{(p.views ?? []).map(v => row(v.key, v.label, null, view === v.key, () => { setFilter('all'); setView(view === v.key ? null : v.key) }))}</>}
                  {menu.key === 'extras' && shownExtras.map(x => row(x.key, <><span className="mr-1 text-[10px]" aria-hidden="true">🚩</span>{x.label}</>, x.n, false, x.go, true))}
                </div>
              </div>, document.body) : null
            const rowEl = (
              <div className="flex items-center gap-1 overflow-x-auto" role="group" aria-label="Filter rows">
                {p.slots && <div ref={leadRef} className="flex shrink-0 items-center gap-1" />}
                {allBtn}
                {(flags.length > 0 || taskLaws.length > 0 || (!!lawCats && pageRules.length > 0)) && openBtn('flag', activeFlag ? <>🚩 {activeFlag.label} {count(activeFlag)}</> : <>✅ To do {flagTotal > 999 ? '999+' : flagTotal}</>, !!activeFlag, 'amber', 'Every fix task on this page, with how many rows each has')}
                {activeBase && (sharePos(activeBase.key).length > 1 || sharePos(activeBase.key)[0] === 'staff') && (own?.me?.length ?? 0) > 0 && <button type="button" onClick={() => setMineOn(v => !v)} aria-pressed={mineOn} className={`${CHIP} ${mineOn ? 'border-green-700 bg-green-700 text-white' : 'border-green-500 bg-green-50 text-green-900'}`}>{mineOn ? '✓ ' : ''}Mine</button>}
                {infos.length > 0 && openBtn('info', activeInfo ? <>{activeInfo.label} {count(activeInfo)}</> : <>Show</>, !!activeInfo, 'sky', 'Show only: filters that slice the list. Tap the ⓘ beside one to see what it means')}
                {(p.views ?? []).length > 0 && !view && openBtn('views', <>{p.viewsLabel ?? 'Views'}</>, false, 'slate', 'Switch the whole list to another view')}
                {(p.views ?? []).length > 0 && view && openBtn('views', <>{(p.views ?? []).find(v => v.key === view)?.label ?? 'View'}</>, true, 'slate', 'Switch or leave this view')}
                {shownExtras.length > 0 && openBtn('extras', <>{p.extrasLabel ? p.extrasLabel.charAt(0) + p.extrasLabel.slice(1).toLowerCase() : 'Elsewhere'} {shownExtras.length}</>, false, 'red', 'Fix tasks that are fixed on other pages: tap one to open that page')}
                {p.chipTools}
                {panel}
                {todoOpen && typeof document !== 'undefined' && createPortal(<TodoTable pageName={Array.from(herePages)[0]} onMake={makeTask} exOptions={p.excludeOptions} ruleCols={Object.entries(p.cols as Record<string, EngineCol<T>>).filter(([k, c]) => c.sort && c.label && k !== '__flags' && !k.startsWith('why_') && !k.startsWith('cf_')).map(([k, c]) => ({ key: k, label: c.title ?? c.label }))} onHideFix={k => void hideFix(k, true)} hiddenFixes={hiddenFixes.filter(k => k.startsWith(`${p.persistKey ?? ''}|`)).map(k => { const ck = k.slice(k.indexOf('|') + 1); return { chipKey: ck, title: p.chips.find(c => c.key === ck)?.label ?? ck } })} onShowFix={k => void hideFix(k, false)} onAddRule={lawAreaList.length ? makeRule : undefined} onAddTask={lawAreaList.length ? makeNewTask : undefined} renderVoice={k => { const c = p.chips.find(x => x.key === k); return c ? howPanel(c) : null }} canEdit={owner} onChanged={() => { window.dispatchEvent(new Event('my-day-changed')); reloadHow(); dropJson('/api/flag-owners'); reloadOwners(); dropJson(`/api/page-laws?cats=${encodeURIComponent(lawCats)}`); reloadLaws(); dropJson('/api/rule-links?pages=1'); reloadOv() }} rows={todoRows} onClose={() => setTodoOpen(false)} onPick={k => { setFilter(k); setTodoOpen(false) }} onInfo={r => { const chip = r.chipKey ? p.chips.find(c => c.key === r.chipKey) : undefined; if (r.law || chip) setLawCard({ law: r.law ?? null, chip }) }} />, document.body)}
                {sortList.length > 0 && <button type="button" onClick={() => setSortOpen(o => !o)} aria-haspopup="listbox" aria-expanded={sortOpen} className={`chip-xs max-w-[7rem] shrink-0 truncate whitespace-nowrap rounded-full border px-2 text-[11px] font-bold leading-[20px] ${sort ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-gray-300 bg-white text-gray-700'}`}>↕ {(() => { const o = sortList.find(x => x.key === sort?.key); return o ? `${o.label} ${sort!.dir === -1 ? '▼' : '▲'}` : sort ? 'Sorted' : 'Sort' })()} ▾</button>}
              </div>
            )
            return chipSlot ? createPortal(rowEl, chipSlot) : rowEl
          })()}
        </div>}
        {!lawsPage && <div className="flex items-center justify-between gap-2 bg-slate-800 px-3 py-1 text-white">
          <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-bold">{lawsPage ? `📜 ${lawsLabel} tasks and rules` : `${pageIdx + 1}. ${help?.title}`}</span><span className="hidden truncate text-[11px] text-white/75 sm:block">{help?.line}</span></span>
          {p.slots && <div ref={titleRef} className="flex shrink-0 items-center gap-1" />}
                    {p.titleExtra}
          {p.searchToggle && p.searchText && <button type="button" onClick={() => setSearchOpen(o => !o)} aria-label="Search this list" aria-pressed={searchOpen} className="chip-xs flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/50 p-0 text-[10px] leading-none">🔍</button>}
          {p.childrenOf && !p.alwaysOpen && <button type="button" onClick={() => { setAllOpen(o => !o); setOpenKeys(new Set()) }} aria-pressed={allOpen} className="chip-sm flex h-6 shrink-0 items-center justify-center rounded-full border border-white/60 px-2 text-[11px] font-bold text-white">{allOpen ? `▾ ${p.expandLabels?.[1] ?? 'Collapse'}` : `▸ ${p.expandLabels?.[0] ?? 'Expand'}`}</button>}
{voice && <><audio ref={audioEl} src={voice.url} preload="none" onEnded={() => setPlaying(false)} /><button type="button" onClick={togglePlay} aria-label={playing ? 'Stop the instructions' : 'Play the instructions'} aria-pressed={playing} className={`flex h-6 shrink-0 items-center justify-center rounded-full border border-white/60 px-2 text-[11px] font-bold ${playing ? 'bg-white text-slate-800' : 'text-white'}`}>{playing ? '■ Stop' : '▶ Play'}</button></>}
          <span className="flex shrink-0 items-center gap-1">
            {mediaAreas.length > 0 && !p.noTraining && <button type="button" onClick={() => setVideoOn(mediaAreas[0].key)} aria-label="Training video for this page" title="Training video for this page" className="chip-xs flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/50 p-0 text-[10px] leading-none">🎬</button>}
            {(p.menuItems ?? []).map(m => <button key={m.label} type="button" onClick={m.onClick} aria-label={m.label} title={m.label} aria-pressed={m.on} className={`chip-xs flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/50 p-0 text-[10px] leading-none ${m.on ? 'bg-white text-slate-800' : ''}`}>{m.icon ?? m.label.slice(0, 2)}</button>)}
            <button type="button" onClick={() => setHelpOpen(true)} aria-label="How this page works" title="How this page works" className="chip-xs flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/50 p-0 text-[10px] leading-none font-bold">i</button>
          </span>
          {pages.length > 1 && <span className="flex shrink-0 items-center gap-0.5" aria-label={`Page ${pageIdx + 1} of ${pages.length}`}>{p.lawsArea && !p.noLawsPage && <span aria-hidden="true" className={`h-1 rounded-full ${lawsPage ? 'w-3 bg-amber-300' : 'w-1 bg-amber-300/60'}`} />}{pages.map((_, i) => <span key={i} aria-hidden="true" className={`h-1 rounded-full ${!lawsPage && i === pageIdx ? 'w-3 bg-white' : 'w-1 bg-white/40'}`} />)}{p.sidePage && <span aria-hidden="true" className="h-1 w-1 rounded-full bg-sky-300/70" />}</span>}
        </div>}
        {p.searchText && !lawsPage && (!p.searchToggle || searchOpen || q) && <div className="relative border-b border-gray-200 bg-white px-2 py-0.5"><input value={q} onChange={ev => setQ(ev.target.value)} placeholder="Search this list…" aria-label="Search this list" className="!min-h-0 h-6 w-full rounded-md border border-gray-300 bg-gray-50 px-2 pr-6 text-[12px] focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-400" />{q && <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-gray-400">✕</button>}</div>}
        {p.stickyBelow}
        {!lawsPage && <div className="flex border-b border-gray-200 bg-gray-50">
          <div className="flex shrink-0" style={{ width: W_ALL }}>
          <div className={`flex shrink-0 text-[11px] font-bold uppercase text-gray-500 ${p.leftNames ? 'flex-col' : `${hh} items-center pl-2`}`} style={{ width: W_LEFT }}>
            {p.leftNames ? <><span className="flex h-5 items-center bg-white pl-2 text-[9px] leading-none text-slate-700">{p.leftNames[0]}</span><span className="flex h-5 items-center bg-sky-100 pl-2 text-[9px] leading-none text-sky-800">{p.leftNames[1]}</span></> : p.leftSort
              ? <button type="button" onClick={() => setSort(s => s?.key === '__left' ? (s.dir === 1 ? { key: '__left', dir: -1 } : null) : { key: '__left', dir: 1 })} className={sort?.key === '__left' ? 'text-blue-700' : ''}>{p.leftHeader}{sort?.key === '__left' ? (sort.dir === 1 ? '▲' : '▼') : ''}</button>
              : p.leftHeader}
          </div>
          {frozenCols.map(({ key, col }) => head(key, col, col.w))}
          </div>
          <div className="min-w-0 flex-1 overflow-hidden">
            <div ref={hdrInner} className={`flex ${hh} items-stretch will-change-transform`} style={{ width: totalW }}>
              {laid.map((pg, i) => (
                <div key={i} className="flex shrink-0 snap-start snap-always items-center" style={{ width: pageWs[i] }}>
                  {pages[i]?.custom ? p.customHeader : pg.map(({ key, col, w }) => head(key, col, w))}
                </div>
              ))}
            </div>
          </div>
        </div>}
        {stickBand && !lawsPage && <div ref={stripEl} className="absolute inset-x-0 top-full z-20 border-y-2 border-red-500 bg-slate-100 [&_*]:!text-red-600">{p.leftCell(stickBand.row, 0, { depth: 0, hasChildren: false, expanded: false, toggle: () => {} })}</div>}
      </div>
      {!lawsPage && p.belowChips?.(filter)}
      {lawsPage && (p.lawsArea || (sideOn && p.sidePage)) && (
        <div>
          {/* The laws are drawn in the page, so a swipe anywhere on them goes back; this bar does it too, by a tap. */}
          <button type="button" onClick={() => setLawsPage(false)} onTouchStart={ev => { drag.current = { x: ev.touches[0].clientX, y: ev.touches[0].clientY, done: false } }} onTouchMove={ev => { const d = drag.current; if (!d || d.done) return; if (Math.abs(ev.touches[0].clientX - d.x) > 30) { d.done = true; setLawsPage(false) } }} className="flex h-7 w-full items-center justify-between bg-amber-50 px-3 text-[12px] font-bold text-amber-900">
            <span>‹ {pages[0]?.title ?? 'Back to the page'}</span><span className="text-[11px] font-semibold text-amber-700">swipe or tap to go back</span>
          </button>
          <div className="w-full max-w-full overflow-x-clip pb-24">
            {sideOn && p.sidePage ? p.sidePage.render(() => setLawsPage(false)) : <HubLawsList area={p.lawsArea!} title={p.lawsTitle} onBack={() => setLawsPage(false)} />}
          </div>
        </div>
      )}
      {!lawsPage && <div className="flex">
        {/* The frozen columns never scroll, so a swipe to the right on them is what opens the laws; the scrolling columns only ever scroll. */}
        <div className="shrink-0" style={{ width: W_ALL }} onTouchStart={ev => { drag.current = { x: ev.touches[0].clientX, y: ev.touches[0].clientY, done: false } }} onTouchMove={ev => { const d = drag.current; if (!d || d.done || !(p.lawsArea || p.onFrozenSwipe || p.sidePage)) return; const dx = ev.touches[0].clientX - d.x, dy = Math.abs(ev.touches[0].clientY - d.y); if (dy >= 30) return; if (dx > 60) { d.done = true; if (p.lawsArea && !p.noLawsPage) setLawsPage(true); else p.onFrozenSwipe?.(1) } else if (dx < -60) { d.done = true; if (p.sidePage) openSide(); else p.onFrozenSwipe?.(-1) } }} onTouchEnd={() => { drag.current = null }}>
          {visible.slice(0, shown).map(({ row: r, depth, band }, i) => (
            <div key={p.rowKey(r)} {...(band ? { 'data-gband': p.rowKey(r) } : {})} onClick={() => rowTap(r)} {...(p.rowProps?.(r) ?? {})} style={{ ...(p.rowHeight ? { height: p.rowHeight(r, pages[pageIdx]?.keys ?? [], pageW) } : {}), ...(band || frozenCols.length === 0 ? {} : colLines(frozenCols.map(f => f.col.w), W_LEFT - 4)) }} className={`flex ${p.rowHeight ? '' : 'h-6'} cursor-pointer select-none items-center ${band ? (p.bandFill?.(r) ? 'border-y-2 border-slate-800' : 'border-y-2 border-red-500 bg-slate-100 [&>:first-child]:!text-red-600 [&>:first-child_*]:!text-red-600') : 'border-b border-slate-200'} text-[11px] [-webkit-touch-callout:none] active:bg-blue-100 ${p.rowFill?.(r, i) ?? (i % 2 === 0 ? 'bg-white' : 'bg-slate-100')}`}>
              {frozenCols.length === 0
                ? p.leftCell(r, i, { depth, hasChildren: kids(r).length > 0, expanded: isOpen(r), toggle: () => toggleKey(p.rowKey(r)) })
                : <>
                    <div className="flex min-w-0 shrink-0 items-center" style={{ width: W_LEFT - 4 }}>{p.leftCell(r, i, { depth, hasChildren: kids(r).length > 0, expanded: isOpen(r), toggle: () => toggleKey(p.rowKey(r)) })}</div>
                    {frozenCols.map(({ key, col }) => <span key={key} className={`shrink-0 px-0.5 ${col.align === 'left' ? 'text-left' : 'text-right'}`} style={{ width: col.w }}>{cell(col, r)}</span>)}
                  </>}
            </div>
          ))}
        </div>
        <div ref={wrapEl} onScroll={e => { const sl = e.currentTarget.scrollLeft; if (hdrInner.current) hdrInner.current.style.transform = `translateX(${-sl}px)`; const i = Math.max(0, Math.min(pages.length - 1, Math.max(0, pageXs.reduce((acc, x, k) => (sl + pageW / 3 >= x ? k : acc), 0)))); setPageIdx(q => (q === i ? q : i)) }} className="min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto">
          <div style={{ width: totalW }}>
            {visible.slice(0, shown).map(({ row: r, band }, i) => (
              <div key={p.rowKey(r)} onClick={() => rowTap(r)} {...(p.rowProps?.(r) ?? {})} style={p.rowHeight ? { height: p.rowHeight(r, pages[pageIdx]?.keys ?? [], pageW) } : undefined} className={`flex ${p.rowHeight ? '' : 'h-6'} cursor-pointer select-none items-center ${band ? 'border-y-2 border-red-500 bg-slate-100' : 'border-b border-slate-200'} text-[11px] tabular-nums [-webkit-touch-callout:none] [&_input]:select-text ${p.rowStrike?.(r) ? '[&_*]:line-through [&_*]:decoration-gray-400 text-gray-400' : ''} ${p.rowFill?.(r, i) ?? (i % 2 === 0 ? 'bg-white' : 'bg-slate-100')}`}>
                {laid.map((pg, pi) => (
                  <div key={pi} className="flex shrink-0 snap-start snap-always items-center" style={{ width: pageWs[pi], ...(band || pages[pi]?.custom ? {} : colLines(pg.map(x => x.w))) }}>
                    {pages[pi]?.custom ? p.customCell?.(r) : pg.map(({ key, col, w }) => <span key={key} className={`shrink-0 px-0.5 ${col.align === 'left' ? 'text-left' : 'text-right'}`} style={{ width: w }}>{cell(col, r)}</span>)}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>}
      {!lawsPage && visible.length === 0 && <p className="py-6 text-center text-sm text-gray-400">{p.emptyText ?? 'Nothing matches this filter.'}</p>}
      {!lawsPage && !p.showAll && shown < visible.length && <button type="button" onClick={() => setShown(n => n + 80)} className="w-full py-3 text-sm font-semibold text-blue-600">Show more ({visible.length - shown} left)</button>}
{lawCard && (lawCard.law
        ? <TaskRuleCard law={lawCard.law} fix={owner && lawCard.chip ? fixEditFor(lawCard.chip) : undefined} onClose={() => setLawCard(null)} onChanged={() => { dropJson(`/api/page-laws?cats=${encodeURIComponent(lawCats)}`); reloadLaws() }} extra={<>{ownerTools(lawCard.chip, true)}{colBtn(lawCard.chip)}{srcBtn(lawCard.chip)}<FlagLawCard embedded catchupOn={!!lawCard.law && catchupLaws.includes(lawCard.law.id)} onCatchup={undefined} posNow={lawCard.chip ? (own?.owners?.[`${p.persistKey ?? ''}|${lawCard.chip.key}`] ?? '') : ''} shareNow={lawCard.chip ? sharePos(lawCard.chip.key) : []} posText={posText} onPos={lawCard.chip && p.persistKey && !colOf(lawCard.chip.key) ? async (pos: string | null) => { await fetch('/api/flag-owners', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ listKey: p.persistKey, chipKey: lawCard.chip!.key, position: pos }) }); dropJson('/api/flag-owners'); reloadOwners() } : undefined} onShare={lawCard.chip && p.persistKey && !colOf(lawCard.chip.key) ? async (list: string[]) => { await fetch('/api/flag-owners', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ listKey: p.persistKey, chipKey: lawCard.chip!.key, share: list }) }); dropJson('/api/flag-owners'); reloadOwners() } : undefined} historyKey={lawCard.law?.flag_key || lawCard.chip?.key || ''} onNewLaw={owner && lawCard.chip ? async () => { const m = await import('../../laws/LawsClient'); const a0 = lawAreaList[0]; setLawDraft({ ...m.lawBlank(a0?.match[0]?.cat ?? ''), law_type: 'flag', flag_key: lawCard.chip!.key, assignment: 'managers', title: lawCard.chip!.label, text: `Fix the "${lawCard.chip!.label}" fix task.` }); setLawCard(null) } : undefined} onEditLaw={undefined} onMine={lawCard.chip && (sharePos(lawCard.chip.key).length > 1 || sharePos(lawCard.chip.key)[0] === 'staff') && (own?.me?.length ?? 0) > 0 ? () => { keepMine.current = true; setFilter(lawCard.chip!.key); setMineOn(true); setMenu(null); setLawCard(null) } : undefined} law={lawCard.law} chipLabel={lawCard.chip?.label} openCount={lawCard.chip ? everyRow.filter(lawCard.chip.test).length : null} owner={owner} choices={pageLaws} onClose={() => setLawCard(null)}
        onShow={lawCard.chip ? () => { setFilter(lawCard.chip!.key); setMenu(null); setLawCard(null) } : undefined}
        onFull={undefined}
        onLink={lawCard.chip && p.persistKey && !colOf(lawCard.chip.key) ? async (id: number | null) => { await fetch('/api/flag-law-links', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ listKey: p.persistKey, chipKey: lawCard.chip!.key, lawId: id }) }); dropJson('/api/flag-law-links'); reloadLinks(); setLawCard({ law: id ? pageLaws.find(l => l.id === id) ?? null : null, chip: lawCard.chip }) } : undefined} /></>} />
        : <FlagShell fix={owner && lc!.chip ? fixEditFor(lc!.chip) : undefined} title={lc!.chip ? `About: ${lc!.chip.label}` : 'About'} onClose={() => setLawCard(null)} draft={inlineDraft} onSaved={() => { setLawCard(null); setInlineDraft(null); dropJson(`/api/page-laws?cats=${encodeURIComponent(lawCats)}`); reloadLaws(); dropJson('/api/flag-law-links'); reloadLinks() }} card={<>{ownerTools(lc!.chip, true)}{colBtn(lc!.chip)}{srcBtn(lc!.chip)}<FlagLawCard embedded catchupOn={!!lc!.law && catchupLaws.includes(lc!.law.id)} onCatchup={owner && lc!.law?.law_type === 'target' ? async (on: boolean) => { await fetch('/api/catchup', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lawId: lc!.law!.id, on }) }); dropJson('/api/catchup?all=1'); reloadCu() } : undefined} posNow={lc!.chip ? (own?.owners?.[`${p.persistKey ?? ''}|${lc!.chip.key}`] ?? '') : ''} shareNow={lc!.chip ? sharePos(lc!.chip.key) : []} posText={posText} onPos={lc!.chip && p.persistKey && !colOf(lc!.chip.key) ? async (pos: string | null) => { await fetch('/api/flag-owners', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ listKey: p.persistKey, chipKey: lc!.chip!.key, position: pos }) }); dropJson('/api/flag-owners'); reloadOwners() } : undefined} onShare={lc!.chip && p.persistKey && !colOf(lc!.chip.key) ? async (list: string[]) => { await fetch('/api/flag-owners', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ listKey: p.persistKey, chipKey: lc!.chip!.key, share: list }) }); dropJson('/api/flag-owners'); reloadOwners() } : undefined} historyKey={lc!.law?.flag_key || lc!.chip?.key || ''} onNewLaw={undefined} onEditLaw={owner && lc!.law ? async () => { const m = await import('../../laws/LawsClient'); setLawDraft(m.lawToDraft(lc!.law!)); setLawCard(null) } : undefined} onMine={lc!.chip && sharePos(lc!.chip.key).length > 1 && (own?.me?.length ?? 0) > 0 ? () => { keepMine.current = true; setFilter(lc!.chip!.key); setMineOn(true); setMenu(null); setLawCard(null) } : undefined} law={lc!.law} chipLabel={lc!.chip?.label} openCount={lc!.chip ? everyRow.filter(lc!.chip.test).length : null} owner={owner} choices={pageLaws} onClose={() => setLawCard(null)}
        onShow={lc!.chip ? () => { setFilter(lc!.chip!.key); setMenu(null); setLawCard(null) } : undefined}
        onFull={lc!.law ? () => { setDetailLaw(lc!.law); setLawCard(null) } : undefined}
        onLink={lc!.chip && p.persistKey && !colOf(lc!.chip.key) ? async (id: number | null) => { await fetch('/api/flag-law-links', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ listKey: p.persistKey, chipKey: lc!.chip!.key, lawId: id }) }); dropJson('/api/flag-law-links'); reloadLinks(); setLawCard({ law: id ? pageLaws.find(l => l.id === id) ?? null : null, chip: lc!.chip }) } : undefined} /></>} />)}
      {videoOn && (
        <div className="fixed inset-0 z-[90] flex flex-col bg-white">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2"><p className="text-[15px] font-bold text-[#14213D]">🎬 {mediaAreas.find(x => x.key === videoOn)?.label}</p><button type="button" onClick={() => setVideoOn('')} className="rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-bold text-gray-700">Close</button></div>
          <div className="min-h-0 flex-1 overflow-y-auto">{mediaAreas.length > 1 && <div className="flex flex-wrap gap-1 px-2 pt-2">{mediaAreas.map(x => <button key={x.key} type="button" onClick={() => setVideoOn(x.key)} className={`rounded-full px-3 py-1 text-[12px] font-bold ${videoOn === x.key ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{x.icon} {x.label}</button>)}</div>}<AreaMedia key={videoOn} areaKey={videoOn} /></div>
        </div>
      )}
      {tipCol && <div className="fixed inset-0 z-[97] flex items-end bg-black/30" onClick={() => setTipCol(null)}><div className="mx-auto w-full max-w-md rounded-t-2xl bg-white p-3 shadow-xl" onClick={e => e.stopPropagation()}><p className="text-[13px] font-extrabold text-slate-800">{tipCol.label}</p><p className="mt-1 whitespace-pre-line text-[12px] leading-snug text-gray-700">{tipCol.tip}</p><div className="mt-2 flex flex-wrap gap-1.5">{tipCol.sortable && <><button type="button" onClick={() => { setSort({ key: tipCol.key, dir: -1 }); setTipCol(null) }} className="rounded-full bg-blue-50 px-3 py-1 text-[12px] font-bold text-blue-800">Sort high to low ▼</button><button type="button" onClick={() => { setSort({ key: tipCol.key, dir: 1 }); setTipCol(null) }} className="rounded-full bg-blue-50 px-3 py-1 text-[12px] font-bold text-blue-800">Low to high ▲</button>{sort?.key === tipCol.key && <button type="button" onClick={() => { setSort(null); setTipCol(null) }} className="rounded-full bg-amber-50 px-3 py-1 text-[12px] font-bold text-amber-900">No sort</button>}</>}<button type="button" onClick={() => setTipCol(null)} className="rounded-full bg-gray-100 px-3 py-1 text-[12px] font-bold text-gray-700">Close</button></div></div></div>}
      {colSheet && owner && typeof document !== 'undefined' && (() => { const ci = p.colInfo?.(colSheet); return createPortal(
        <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={() => setColSheet(null)}>
          <div role="dialog" aria-label="Column settings" className="mx-auto max-h-[88vh] w-full max-w-md space-y-2 overflow-y-auto rounded-t-2xl bg-white p-3 text-gray-900" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between"><p className="text-[15px] font-bold">{ci?.label ?? 'Column'}</p><button type="button" onClick={() => setColSheet(null)} className="rounded-full bg-gray-100 px-3 py-1 text-[13px] font-bold text-gray-700">Close</button></div>
            <ColumnPanel col={colSheet} />
            {ci?.chip && <button type="button" onClick={async () => { const m = await import('../../laws/LawsClient'); const a0 = lawAreaList[0]; setLawDraft({ ...m.lawBlank(a0?.match[0]?.cat ?? ''), law_type: 'flag', flag_key: ci.chip, assignment: 'managers', title: `${ci.label} empty`, text: ci.what }); setColSheet(null) }} className="w-full rounded-xl border border-green-600 bg-green-50 px-3 py-2 text-left text-[13px] font-bold text-green-900">＋ Make the task behind it (wording, points, how to fix, deadline)</button>}
            <p className="text-[11px] text-gray-500">Every setting of this column is here. Once the task exists, holding the header opens its card with all of them in one place.</p>
          </div>
        </div>, document.body) })()}
      {originCol?.origin && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={() => setOriginCol(null)}>
          <div role="dialog" aria-label={`${originCol.label}: where it is made`} className="mx-auto w-full max-w-md rounded-t-2xl bg-white p-4 text-gray-900" onClick={e => e.stopPropagation()}>
            <p className="text-[15px] font-bold">{originCol.label} <span className="text-sky-600">↗ calculated</span></p>
            <p className="mt-1 text-[13px] text-gray-700">{originCol.origin.made}</p>
            <p className="mt-1 text-[12px] text-gray-500">It cannot be typed over here. Change the real values where they are made; this figure follows.</p>
            <div className="mt-3 flex flex-wrap gap-2">{originCol.origin.links.map(l => <button key={l.label} type="button" onClick={() => { setOriginCol(null); l.go() }} className="rounded-full border border-sky-600 bg-sky-50 px-3 py-1.5 text-[13px] font-bold text-sky-800">Open {l.label} ↗</button>)}</div>
            <button type="button" onClick={() => setOriginCol(null)} className="mt-3 w-full rounded-xl bg-gray-100 py-2 text-sm font-bold text-gray-700">Close</button>
          </div>
        </div>, document.body)}
      {lawDraft && <LawEditor kind={lawKind} d={lawDraft} tasks={[]} subs={Array.from(new Set(pageLaws.map(l => l.subcategory).filter(Boolean) as string[]))} onClose={() => { setLawDraft(null); setLawKind(undefined) }} onSaved={() => { setLawDraft(null); setLawKind(undefined); dropJson(`/api/page-laws?cats=${encodeURIComponent(lawCats)}`); reloadLaws(); dropJson('/api/flag-law-links'); reloadLinks() }} />}
      {detailLaw && <TaskRuleCard law={detailLaw} onClose={() => setDetailLaw(null)} onChanged={() => { dropJson(`/api/page-laws?cats=${encodeURIComponent(lawCats)}`); reloadLaws() }} />}
      {rulesOpen && <RulesWindow owner={owner} linkedFix={new Set(p.chips.filter(c => c.kind === 'flag').map(c => lawForChip(c.key)?.id).filter((x): x is number => !!x))} laws={pageLaws} areaKeys={lawAreaList.map(a => a.key)} who={whoOfLaw} onClose={() => setRulesOpen(false)} onLaw={l => { setRulesOpen(false); setDetailLaw(l) }} />}
      {sortOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[80]" onClick={() => setSortOpen(false)}>
          <div role="listbox" aria-label="Sort by" onClick={e => e.stopPropagation()} className="absolute left-2 right-2 top-24 max-h-[70vh] overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-xl">
            <p className="bg-gray-50 px-3 py-1 text-[10px] font-bold uppercase tracking-wide text-gray-500">Sort by a column · tap again to reverse</p>
            {sortList.map(o => { const on = sort?.key === o.key, d = on ? sort!.dir : o.dir
              return <button key={o.id} type="button" role="option" aria-selected={on} onClick={() => { setSort(on ? { key: o.key, dir: (sort!.dir === 1 ? -1 : 1) as 1 | -1 } : { key: o.key, dir: o.dir }); setSortOpen(false) }} className={`flex min-h-[40px] w-full items-center justify-between gap-2 border-t border-gray-100 px-3 py-1.5 text-left text-[14px] ${on ? 'bg-blue-50 font-bold text-blue-800' : 'text-gray-900'}`}><span>{o.label}</span><span className="text-[12px] font-normal text-gray-500">{on ? `${d === -1 ? '▼' : '▲'} ${d === o.dir ? (o.hint ?? '') : 'reversed'}` : (o.hint ?? '')}</span></button> })}
            {sort && <button type="button" onClick={() => { setSort(null); setSortOpen(false) }} className="flex min-h-[40px] w-full items-center border-t border-gray-200 px-3 py-1.5 text-left text-[14px] font-semibold text-red-700">Clear the sort</button>}
          </div>
        </div>, document.body)}
      {helpOpen && (
        <div className="fixed inset-0 z-[80] flex items-end bg-black/40" onClick={() => setHelpOpen(false)}>
          <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="mb-2 flex items-start justify-between gap-2">
              <div><p className="text-[15px] font-bold text-gray-900">{pageIdx + 1}. {help?.title}</p><p className="text-[13px] text-gray-600">{help?.line}</p></div>
              <button type="button" onClick={() => setHelpOpen(false)} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
            </div>
            <dl className="space-y-2">
              {help?.how.map(h2 => <div key={h2.what} className="rounded-lg bg-gray-50 px-3 py-2"><dt className="text-[13px] font-bold text-blue-700">{h2.what}</dt><dd className="text-[13px] text-gray-700">{h2.text}</dd></div>)}
            </dl>
            {pageLaws.filter(l => l.law_type === 'info').map(l => <div key={l.id} className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3"><p className="text-[13px] font-bold text-gray-900">{l.title || 'Good to know'}</p><p className="whitespace-pre-line text-[13px] text-gray-700">{l.text}</p></div>)}
            {owner && p.persistKey === 'live' && <BelowDays />}
            {owner && p.persistKey && <CustomiseSheet sortOptions={p.sortOptions} pages={p.pages} cols={p.cols as Record<string, EngineCol<unknown>>} layout={layout} listKey={p.persistKey} onSaved={() => { dropJson('/api/list-layouts'); setHelpOpen(false); window.location.reload() }} onVoiceChanged={() => { dropJson('/api/list-voice'); window.location.reload() }} hasVoice={!!voice} voiceUrl={voice?.url} />}
          </div>
        </div>
      )}
    </div>
  )
}

// Customise this page: show or hide each swipe page and each column, and move the pages up or down. Saved for the whole shop (owner only); "Back to default" clears it.
// The owner's page layout (which swipe pages and columns show, and their order) and the page's voice note: inside the i (How this page works) sheet.
function CustomiseSheet({ sortOptions, pages: pages0, cols, layout, listKey, onSaved, onVoiceChanged, hasVoice, voiceUrl }: { sortOptions?: SortOption[]; pages: EnginePage[]; cols: Record<string, EngineCol<unknown>>; layout?: Layout; listKey: string; onSaved: () => void; onVoiceChanged: () => void; hasVoice: boolean; voiceUrl?: string }) {
  const pages = pages0.filter(pg => pg.title !== 'Fix tasks')   // the page that opens by itself when a fix task is picked: nothing to choose
  const titles = pages.map(pg => pg.title)
  const ord0 = [...(layout?.order ?? [])].filter(t => titles.includes(t)), rest = titles.filter(t => !ord0.includes(t))
  const [order, setOrder] = useState<string[]>([...ord0, ...rest])
  const [hp, setHp] = useState<Set<string>>(new Set(layout?.hiddenPages ?? []))
  const [hc, setHc] = useState<Set<string>>(new Set(layout?.hiddenCols ?? []))
  const [flat, setFlat] = useState(layout?.flat !== false)   // arrange by the columns: one list of every column, the pages follow
  const flatKeys0 = Array.from(new Set(pages.flatMap(pg => pg.keys)))
  const [fo, setFo] = useState<string[]>(() => { const o = (layout?.flatOrder ?? []).filter(k => flatKeys0.includes(k)); return [...o, ...flatKeys0.filter(k => !o.includes(k))] })
  const moveFlat = (k: string, d: number) => setFo(a => { const i = a.indexOf(k), j = i + d; if (j < 0 || j >= a.length) return a; const n = [...a]; n[i] = n[j]; n[j] = k; return n })
  const [co, setCo] = useState<Record<string, string[]>>(layout?.colOrder ?? {})   // the order of the columns inside each page
  const colsOf = (pg: EnginePage) => { const o = co[pg.title]; if (!o?.length) return pg.keys; const r = (k: string) => { const i = o.indexOf(k); return i < 0 ? 999 : i }; return [...pg.keys].sort((a, b) => r(a) - r(b)) }
  const moveCol = (pg: EnginePage, k: string, d: number) => setCo(m => { const ks = colsOf(pg), i = ks.indexOf(k), j = i + d; if (j < 0 || j >= ks.length) return m; const n = [...ks]; n[i] = n[j]; n[j] = k; return { ...m, [pg.title]: n } })
  const [openT, setOpenT] = useState<string | null>(null)
  const [sh, setSh] = useState<Set<string>>(new Set(layout?.sortHidden ?? []))   // sort choices the owner switched off
  const [sd, setSd] = useState(layout?.sortDefault ?? '')
  const [todoAll, setTodoAll] = useState(layout?.todoAll !== false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, k: string) => { const n = new Set(set); if (n.has(k)) n.delete(k); else n.add(k); setter(n) }
  const move = (t: string, d: number) => setOrder(o => { const i = o.indexOf(t), j = i + d; if (j < 0 || j >= o.length) return o; const n = [...o]; n[i] = n[j]; n[j] = t; return n })
  const save = async (layoutBody: Layout | null) => {
    if (layoutBody && order.every(t => hp.has(t))) { setErr('Keep at least one page showing.'); return }
    setBusy(true)
    const r = await fetch('/api/list-layouts', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: listKey, layout: layoutBody }) })
    setBusy(false)
    if (r.ok) onSaved(); else setErr('Could not save.')
  }
  const byTitle = (t: string) => pages.find(pg => pg.title === t)!
  return (
    <div className="mt-3 rounded-xl border border-gray-200 p-3">
      <div>
        <p className="text-[13px] font-bold text-gray-900">🔒 ⚙ Pages and columns · owners only</p>
        <p className="mb-2 text-[12px] text-gray-500">Tick to show or hide, arrows to change the order. Tap a page to show, hide and reorder its columns. Everyone in the shop sees the same.</p>
        <label className="mb-2 flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-2 text-[13px] text-gray-900"><input type="checkbox" checked={flat} onChange={e => setFlat(e.target.checked)} className="mt-0.5 h-4 w-4" /><span><b>Arrange by the columns</b><span className="block text-[12px] text-gray-600">One list of every column, each moved on its own. The swipe pages are then made from your order, filled left to right to the width of the screen.</span></span></label>
        {flat && <ul className="mb-2 space-y-1">{fo.filter(k => cols[k]).map((k, i, arr) => { const off2 = hc.has(k), c = cols[k]; return (
          <li key={k} className="flex items-center gap-1 rounded-lg border border-gray-200 px-1.5 py-1">
            <button type="button" onClick={() => toggle(hc, setHc, k)} aria-label={off2 ? 'Show this column' : 'Hide this column'} className={`h-7 w-7 shrink-0 rounded-lg text-[13px] ${off2 ? 'bg-gray-100 text-gray-400' : 'bg-blue-50 text-blue-800'}`}>{off2 ? '' : '✓'}</button>
            <span className={`min-w-0 flex-1 truncate text-[12px] font-semibold ${off2 ? 'text-gray-400 line-through' : 'text-gray-900'}`}>{c?.title || c?.label || k}</span>
            <button type="button" aria-label="Move this column earlier" disabled={i === 0} onClick={() => moveFlat(k, -1)} className="h-7 w-7 shrink-0 rounded-lg bg-gray-100 text-[12px] disabled:opacity-30">▲</button>
            <button type="button" aria-label="Move this column later" disabled={i === arr.length - 1} onClick={() => moveFlat(k, 1)} className="h-7 w-7 shrink-0 rounded-lg bg-gray-100 text-[12px] disabled:opacity-30">▼</button>
          </li>) })}</ul>}
        {!flat && <ul className="space-y-1.5">
          {order.map((t, i) => { const pg = byTitle(t), off = hp.has(t); return (
            <li key={t} className="rounded-xl border border-gray-200">
              <div className="flex items-center gap-1 px-2 py-1.5">
                <button type="button" aria-label={off ? 'Show this page' : 'Hide this page'} onClick={() => toggle(hp, setHp, t)} className={`h-7 w-7 shrink-0 rounded-lg text-[14px] ${off ? 'bg-gray-100 text-gray-400' : 'bg-green-100 text-green-800'}`}>{off ? '—' : '✓'}</button>
                <button type="button" onClick={() => setOpenT(openT === t ? null : t)} className={`min-w-0 flex-1 truncate text-left text-[13px] font-semibold ${off ? 'text-gray-400 line-through' : 'text-gray-900'}`}>{t} <span className="font-normal text-gray-500">· {pg.keys.length} column{pg.keys.length === 1 ? '' : 's'} {openT === t ? '▾' : '▸'}</span></button>
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(t, -1)} className="h-7 w-7 shrink-0 rounded-lg bg-gray-100 text-[13px] disabled:opacity-30">▲</button>
                <button type="button" aria-label="Move down" disabled={i === order.length - 1} onClick={() => move(t, 1)} className="h-7 w-7 shrink-0 rounded-lg bg-gray-100 text-[13px] disabled:opacity-30">▼</button>
              </div>
              {openT === t && <ul className="space-y-1 border-t border-gray-100 px-2 py-1.5">{colsOf(pg).map((k, ci, arr) => { const c = cols[k], off2 = hc.has(k); return (
                <li key={k} className="flex items-center gap-1">
                  <button type="button" onClick={() => toggle(hc, setHc, k)} aria-label={off2 ? 'Show this column' : 'Hide this column'} className={`h-7 w-7 shrink-0 rounded-lg text-[13px] ${off2 ? 'bg-gray-100 text-gray-400' : 'bg-blue-50 text-blue-800'}`}>{off2 ? '' : '✓'}</button>
                  <span className={`min-w-0 flex-1 truncate text-[12px] font-semibold ${off2 ? 'text-gray-400 line-through' : 'text-gray-900'}`}>{c?.title || c?.label || k}</span>
                  <button type="button" aria-label="Move this column earlier" disabled={ci === 0} onClick={() => moveCol(pg, k, -1)} className="h-7 w-7 shrink-0 rounded-lg bg-gray-100 text-[12px] disabled:opacity-30">▲</button>
                  <button type="button" aria-label="Move this column later" disabled={ci === arr.length - 1} onClick={() => moveCol(pg, k, 1)} className="h-7 w-7 shrink-0 rounded-lg bg-gray-100 text-[12px] disabled:opacity-30">▼</button>
                </li>) })}</ul>}
            </li>) })}
        </ul>}
        <label className="mt-3 flex items-start gap-2 rounded-xl border border-gray-200 p-2.5 text-[13px] text-gray-800"><input type="checkbox" checked={todoAll} onChange={e => setTodoAll(e.target.checked)} className="mt-0.5 h-4 w-4" /><span><b>To do list: show every fix task.</b> The counts cover all items, so a Filter or search never hides a fix task; one with nothing to fix is dimmed. Untick it to list only the fix tasks that have rows in what you are looking at.</span></label>
        {sortOptions && sortOptions.length > 0 && <div className="mt-3 rounded-xl border border-gray-200 p-2.5">
          <p className="text-[13px] font-bold text-gray-900">↕ Sort choices</p>
          <p className="mb-1.5 text-[12px] text-gray-500">Tick the choices that show in the Sort button, and pick how the list is sorted when it opens.</p>
          <div className="grid grid-cols-2 gap-1.5">{sortOptions.map(o => { const off = sh.has(o.id); return <label key={o.id} className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[13px] ${off ? 'border-gray-200 text-gray-400' : 'border-blue-300 bg-blue-50 font-semibold text-blue-900'}`}><input type="checkbox" checked={!off} onChange={() => toggle(sh, setSh, o.id)} className="h-4 w-4" />{o.label}</label> })}</div>
          <label className="mt-2 block text-[11px] font-bold uppercase text-gray-500">When the list opens, sort by</label>
          <select value={sd} onChange={e => setSd(e.target.value)} className="mt-0.5 w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-[13px]"><option value="">Not sorted (the app's own order)</option>{sortOptions.filter(o => !sh.has(o.id)).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}</select>
        </div>}
                <VoiceEditor listKey={listKey} hasVoice={hasVoice} voiceUrl={voiceUrl} onChanged={onVoiceChanged} />
        {err && <p className="mt-2 text-[12px] font-semibold text-red-600">{err}</p>}
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={busy} onClick={() => void save({ order, hiddenPages: Array.from(hp), hiddenCols: Array.from(hc), sortHidden: Array.from(sh), sortDefault: sd && !sh.has(sd) ? sd : '', todoAll, colOrder: co, flat, flatOrder: fo })} className="flex-1 rounded-xl bg-blue-600 py-2.5 text-[14px] font-bold text-white disabled:opacity-50">Save for everyone</button>
          <button type="button" disabled={busy} onClick={() => void save(null)} className="rounded-xl bg-gray-100 px-3 py-2.5 text-[13px] font-bold text-gray-700 disabled:opacity-50">Back to default</button>
        </div>
      </div>
    </div>
  )
}
// Every violation line of a task in one sheet: wording, points, who finds it, instant dismissal; add or remove a line (at least one stays).
type VLine = { text: string; points: number; by: string; dismissal?: boolean }
function LinesSheet({ row, onSave, onClose }: { row: TodoRow; onSave: (l: VLine[]) => void; onClose: () => void }) {
  const [ls, setLs] = useState<VLine[]>(row.viol.length ? row.viol.map(v => ({ ...v })) : [{ text: '', points: 1, by: 'manager' }])
  const set = (i: number, p: Partial<VLine>) => setLs(a => a.map((x, j) => (j === i ? { ...x, ...p } : x)))
  return (
    <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={onClose}>
      <div className="mx-auto flex max-h-[88vh] w-full max-w-md flex-col rounded-t-2xl bg-white" onClick={e => e.stopPropagation()}>
        <p className="border-b border-gray-200 px-3 py-2 text-[13px] font-bold">{row.title}: what breaks it</p>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">{ls.map((l, i) => (
          <div key={i} className="space-y-1 rounded-lg border border-gray-200 p-1.5">
            <textarea value={l.text} onChange={e => set(i, { text: e.target.value })} rows={2} placeholder="What exactly breaks it" className="w-full rounded border border-gray-300 px-1.5 py-1 text-[12px]" />
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-700">
              <label className="flex items-center gap-1">Points <input type="number" min={0} max={20} value={l.points} disabled={!!l.dismissal} onChange={e => set(i, { points: Number(e.target.value) })} className="w-12 rounded border border-gray-300 px-1 text-center" /></label>
              <select value={l.by === 'app' ? 'app' : 'manager'} onChange={e => set(i, { by: e.target.value })} className="rounded border border-gray-300 px-1 py-0.5"><option value="app">Found by the app</option><option value="manager">Found by a manager</option></select>
              <label className="flex items-center gap-1"><input type="checkbox" checked={!!l.dismissal} onChange={e => set(i, { dismissal: e.target.checked, points: e.target.checked ? 50 : l.points })} />Instant dismissal</label>
              {ls.length > 1 && <button type="button" onClick={() => setLs(a => a.filter((_, j) => j !== i))} className="ml-auto rounded-full bg-red-50 px-2 text-[11px] font-bold text-red-700">Remove</button>}
            </div>
          </div>))}
          {ls.length < 12 && <button type="button" onClick={() => setLs(a => [...a, { text: '', points: 1, by: 'manager' }])} className="w-full rounded-lg border border-green-600 bg-green-50 py-1 text-[12px] font-bold text-green-800">＋ Add a line</button>}
        </div>
        <div className="flex gap-2 border-t border-gray-200 p-2"><button type="button" onClick={() => onSave(ls.filter(l => l.text.trim()))} className="flex-1 rounded-xl bg-[#14213D] py-1.5 text-[12px] font-bold text-white">Save</button><button type="button" onClick={onClose} className="rounded-xl bg-gray-100 px-4 py-1.5 text-[12px] font-bold text-gray-700">Cancel</button></div>
      </div>
    </div>
  )
}
// A task's reminder: when and how it is shown (the same options as the task editor's reminder part; setting reminder_cfg).
type RemCfg = { aloud?: boolean; at?: string; repeat?: string; repeatAt?: string; every?: number; until?: string; days?: string[]; who?: string; confirm?: string; place?: string; snooze?: boolean; showPenalty?: boolean; message?: string }
function ReminderSheet({ row, onSave, onClose }: { row: TodoRow; onSave: (type: string, cfg: RemCfg) => void; onClose: () => void }) {
  const [type, setType] = useState(String((row.law as unknown as { reminder?: string })?.reminder ?? 'none'))
  const [rc, setRc] = useState<RemCfg>({})
  useEffect(() => { fetch('/api/law-reminders?cfg=1', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const c = (j?.cfg ?? j?.data?.cfg ?? {})[String(row.law?.id)]; if (c) setRc(c) }).catch(() => {}) }, [row.law?.id])
  const set = (p: Partial<RemCfg>) => setRc(r => ({ ...r, ...p }))
  const lab = 'text-[11px] font-semibold text-gray-700', inp = 'rounded border border-gray-300 px-1.5 py-0.5 text-[12px]'
  return (
    <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={onClose}>
      <div className="mx-auto flex max-h-[88vh] w-full max-w-md flex-col rounded-t-2xl bg-white" onClick={e => e.stopPropagation()}>
        <p className="border-b border-gray-200 px-3 py-2 text-[13px] font-bold">{row.title}: reminder</p>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
          <label className="block"><span className={lab}>Remind</span><select value={type} onChange={e => setType(e.target.value)} className={`${inp} w-full`}><option value="none">Never</option><option value="login">When someone logs in</option><option value="first_sale">At the first sale</option><option value="time">At a set time</option><option value="overdue">When it is overdue</option></select></label>
          {type !== 'none' && <>
            {type === 'time' && <label className="block"><span className={lab}>At what time</span><input type="time" value={rc.at ?? '08:00'} onChange={e => set({ at: e.target.value })} className={inp} /></label>}
            <label className="block"><span className={lab}>Show it again</span><select value={rc.repeat ?? (type === 'first_sale' ? 'midday' : 'none')} onChange={e => set({ repeat: e.target.value })} className={`${inp} w-full`}><option value="none">No, once a day</option><option value="midday">Once more at a set time</option><option value="every">Again every few minutes</option></select></label>
            {(rc.repeat ?? (type === 'first_sale' ? 'midday' : 'none')) === 'midday' && <label className="block"><span className={lab}>Mid-day time</span><input type="time" value={rc.repeatAt ?? '13:30'} onChange={e => set({ repeatAt: e.target.value })} className={inp} /></label>}
            {rc.repeat === 'every' && <label className="block"><span className={lab}>Repeat every (minutes)</span><select value={String(rc.every ?? 120)} onChange={e => set({ every: Number(e.target.value) })} className={inp}>{[15, 30, 45, 60, 90, 120, 180, 240, 360].map(m => <option key={m} value={m}>{m}</option>)}</select></label>}
            <label className="block"><span className={lab}>Stop after (optional)</span><input type="time" value={rc.until ?? ''} onChange={e => set({ until: e.target.value })} className={inp} /></label>
            <div><span className={lab}>On which days (none = every day)</span><div className="mt-0.5 flex flex-wrap gap-1">{DAY_CODES.map(c => { const on = (rc.days ?? []).includes(c); return <button key={c} type="button" onClick={() => set({ days: on ? (rc.days ?? []).filter(x => x !== c) : [...(rc.days ?? []), c] })} className={`chip-xs !min-h-0 rounded-full border px-2 text-[11px] font-bold leading-5 ${on ? 'border-amber-500 bg-amber-500 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>{c.toUpperCase()}</button> })}</div></div>
            <label className="flex items-center gap-2 text-[13px] text-gray-900"><input type="checkbox" checked={!!rc.aloud} onChange={e => set({ aloud: e.target.checked })} />Read it aloud</label>
            <label className="block"><span className={lab}>Who is reminded</span><select value={rc.who ?? 'audience'} onChange={e => set({ who: e.target.value })} className={`${inp} w-full`}><option value="audience">Everyone the task is for</option><option value="staff">Staff only, never the managers</option></select></label>
            <label className="block"><span className={lab}>To dismiss it</span><select value={rc.confirm ?? 'tick'} onChange={e => set({ confirm: e.target.value })} className={`${inp} w-full`}><option value="tick">Tick "I have read these", then Got it</option><option value="ok">Just tap OK</option><option value="sign">Type their name</option></select></label>
            <label className="block"><span className={lab}>Where it appears</span><select value={rc.place ?? 'popup'} onChange={e => set({ place: e.target.value })} className={`${inp} w-full`}><option value="popup">A pop-up</option><option value="banner">A bar at the top</option></select></label>
            <label className="flex items-center gap-1.5 text-[12px] text-gray-800"><input type="checkbox" checked={rc.snooze !== false} onChange={e => set({ snooze: e.target.checked })} />Staff may tap Remind me later</label>
            <label className="flex items-center gap-1.5 text-[12px] text-gray-800"><input type="checkbox" checked={rc.showPenalty !== false} onChange={e => set({ showPenalty: e.target.checked })} />Show what costs points</label>
            <label className="block"><span className={lab}>Message (optional)</span><textarea value={rc.message ?? ''} onChange={e => set({ message: e.target.value })} rows={2} className={`${inp} w-full`} /></label>
          </>}
        </div>
        <div className="flex gap-2 border-t border-gray-200 p-2"><button type="button" onClick={() => onSave(type, rc)} className="flex-1 rounded-xl bg-[#14213D] py-1.5 text-[12px] font-bold text-white">Save</button><button type="button" onClick={onClose} className="rounded-xl bg-gray-100 px-4 py-1.5 text-[12px] font-bold text-gray-700">Cancel</button></div>
      </div>
    </div>
  )
}

// A list of choices in a sheet (several can be picked), for the To do table's settings cells.
// One sheet for several similar settings (18 Dec 2026): the owner changes the fields and taps Save; only the fields that changed are passed on. A staff member never gets one.
export type FField = { key: string; label: string; kind: 'text' | 'area' | 'number' | 'select' | 'tick' | 'date' | 'time' | 'days' | 'multi' | 'button' | 'note'; value?: string | boolean | string[]; options?: [string, string][]; list?: string[]; hint?: string; onClick?: () => void; hide?: boolean }
type FVal = string | boolean | string[]
export function FormSheet({ title, fields, onSave, onClose }: { title: string; fields: FField[]; onSave: (v: Record<string, FVal>, changed: string[]) => Promise<string | null>; onClose: () => void }) {
  const init = () => Object.fromEntries(fields.filter(f => f.kind !== 'button').map(f => [f.key, f.value ?? (f.kind === 'tick' ? false : f.kind === 'days' || f.kind === 'multi' ? [] : '')])) as Record<string, FVal>
  const [v, setV] = useState<Record<string, FVal>>(init)
  const [first] = useState<Record<string, FVal>>(init)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const lab = 'block text-[11px] font-bold uppercase text-gray-500'
  const inp = 'w-full rounded border border-gray-300 bg-white px-1.5 py-1 text-[12px]'
  const flip = (k: string, o: string) => setV(x => { const cur = (x[k] as string[]) ?? []; return { ...x, [k]: cur.includes(o) ? cur.filter(y => y !== o) : [...cur, o] } })
  const changed = Object.keys(v).filter(k => JSON.stringify(v[k]) !== JSON.stringify(first[k]))
  const visible = fields.filter(f => !f.hide)
  return (
    <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={onClose}>
      <div className="mx-auto flex max-h-[85vh] w-full max-w-md flex-col rounded-t-2xl bg-white" onClick={e => e.stopPropagation()}>
        <p className="border-b border-gray-200 px-3 py-2 text-[13px] font-bold">{title}</p>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          {visible.map(f => (
            <div key={f.key}>
              {f.kind === 'note' ? <p className="rounded-lg bg-amber-50 p-2 text-[12px] font-semibold text-amber-900">{f.label}</p>
                : f.kind === 'button' ? <button type="button" onClick={f.onClick} className="w-full rounded-xl border border-gray-300 px-2 py-1.5 text-left text-[12px] font-semibold text-gray-800">{f.label}{f.hint ? <span className="ml-1 font-normal text-gray-500">{f.hint}</span> : null} ›</button>
                : f.kind === 'tick' ? <label className="flex items-start gap-2 text-[12px] text-gray-800"><input type="checkbox" checked={!!v[f.key]} onChange={e => setV(x => ({ ...x, [f.key]: e.target.checked }))} className="mt-0.5 h-4 w-4" /><span><b>{f.label}</b>{f.hint ? <span className="block text-[11px] text-gray-500">{f.hint}</span> : null}</span></label>
                : <>
                    <span className={lab}>{f.label}</span>
                    {f.kind === 'area' ? <textarea value={String(v[f.key] ?? '')} onChange={e => setV(x => ({ ...x, [f.key]: e.target.value }))} rows={3} className={inp} />
                      : f.kind === 'select' ? <select value={String(v[f.key] ?? '')} onChange={e => setV(x => ({ ...x, [f.key]: e.target.value }))} className={inp}>{(f.options ?? []).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                      : f.kind === 'days' || f.kind === 'multi' ? <div className="mt-0.5 flex flex-wrap gap-1">{(f.options ?? []).map(([k, l]) => { const on = ((v[f.key] as string[]) ?? []).includes(k); return <button key={k} type="button" aria-pressed={on} onClick={() => flip(f.key, k)} className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${on ? 'border-blue-500 bg-blue-50 text-blue-900' : 'border-gray-300 text-gray-600'}`}>{l}</button> })}</div>
                      : <input type={f.kind === 'text' ? 'text' : f.kind} inputMode={f.kind === 'number' ? 'decimal' : undefined} list={f.list ? `fs-${f.key}` : undefined} value={String(v[f.key] ?? '')} onChange={e => setV(x => ({ ...x, [f.key]: e.target.value }))} className={inp} />}
                    {f.list ? <datalist id={`fs-${f.key}`}>{f.list.map(o => <option key={o} value={o} />)}</datalist> : null}
                    {f.hint ? <span className="block text-[11px] text-gray-500">{f.hint}</span> : null}
                  </>}
            </div>))}
          {err && <p className="text-[12px] font-semibold text-red-600">{err}</p>}
        </div>
        <div className="flex gap-2 border-t border-gray-200 p-2">
          {visible.some(f => f.kind !== 'button') && <button type="button" disabled={busy || changed.length === 0} onClick={async () => { setBusy(true); setErr(''); const e = await onSave(v, changed); setBusy(false); if (e) setErr(e); else onClose() }} className="flex-1 rounded-xl bg-[#14213D] py-1.5 text-[12px] font-bold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save'}</button>}
          <button type="button" onClick={onClose} className="rounded-xl bg-gray-100 px-4 py-1.5 text-[12px] font-bold text-gray-700">{visible.some(f => f.kind !== 'button') ? 'Cancel' : 'Close'}</button>
        </div>
      </div>
    </div>
  )
}
function ChoiceSheet({ title, options, picked, onSave, onClose }: { title: string; options: [string, string][]; picked: string[]; onSave: (v: string[]) => void; onClose: () => void }) {
  const [sel, setSel] = useState<string[]>(picked)
  const [q, setQ] = useState('')
  const shown = options.length > 40 ? options.filter(([k, l]) => sel.includes(k) || l.toLowerCase().includes(q.toLowerCase())).slice(0, 120) : options
  return (
    <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={onClose}>
      <div className="mx-auto flex max-h-[80vh] w-full max-w-md flex-col rounded-t-2xl bg-white" onClick={e => e.stopPropagation()}>
        <p className="border-b border-gray-200 px-3 py-2 text-[13px] font-bold">{title}</p>
        {options.length > 40 && <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search" className="m-2 rounded border border-gray-300 px-2 py-1 text-[12px]" />}
        <div className="flex min-h-0 flex-1 flex-wrap content-start gap-1 overflow-y-auto p-2">{options.length === 0 ? <p className="p-2 text-[12px] text-gray-500">Nothing to choose from.</p> : shown.map(([k, l]) => <button key={k} type="button" aria-pressed={sel.includes(k)} onClick={() => setSel(v => (v.includes(k) ? v.filter(x => x !== k) : [...v, k]))} className={`chip-xs !min-h-0 rounded-full border px-2 text-[11px] font-semibold leading-5 ${sel.includes(k) ? 'border-blue-600 bg-blue-600 text-white' : 'border-gray-300 bg-white text-gray-800'}`}>{l}</button>)}</div>
        <div className="flex gap-2 border-t border-gray-200 p-2"><button type="button" onClick={() => onSave(sel)} className="flex-1 rounded-xl bg-[#14213D] py-1.5 text-[12px] font-bold text-white">Save</button><button type="button" onClick={onClose} className="rounded-xl bg-gray-100 px-4 py-1.5 text-[12px] font-bold text-gray-700">Cancel</button></div>
      </div>
    </div>
  )
}

// The page's voice instructions, edited in the browser: record the whole note once, then add a small piece at any point, or cut a piece out, without recording it all again.
// The note is held as mono samples; every edit makes a new copy (so Undo works) and Save sends it as a small speech-quality WAV.
const RATE = 16000
const toMono = (b: AudioBuffer) => { const n = b.length, out = new Float32Array(n), ch = b.numberOfChannels; for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / ch } return out }
const resample = (src: Float32Array, from: number): Float32Array => { if (from === RATE) return src; const ratio = from / RATE, n = Math.floor(src.length / ratio), out = new Float32Array(n); for (let i = 0; i < n; i++) { const a = Math.floor(i * ratio), b = Math.min(src.length, Math.floor((i + 1) * ratio)); let sum = 0; for (let j = a; j < b; j++) sum += src[j]; out[i] = b > a ? sum / (b - a) : src[a] ?? 0 } return out }
const toWav = (x: Float32Array): Blob => { const buf = new ArrayBuffer(44 + x.length * 2), v = new DataView(buf); const w = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)) }; w(0, 'RIFF'); v.setUint32(4, 36 + x.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, x.length * 2, true); for (let i = 0; i < x.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 0x7fff, true); return new Blob([buf], { type: 'audio/wav' }) }
const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}.${Math.floor((sec % 1) * 10)}`
function VoiceEditor({ listKey, hasVoice, voiceUrl, onChanged }: { listKey: string; hasVoice: boolean; voiceUrl?: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false)
  const [samples, setSamples] = useState<Float32Array>(new Float32Array(0))
  const [history, setHistory] = useState<Float32Array[]>([])
  const [dirty, setDirty] = useState(false)
  const [from, setFrom] = useState(0)   // seconds: where a new piece goes in, or where a cut starts
  const [to, setTo] = useState(0)       // seconds: where a cut ends
  const [recording, setRecording] = useState(false)
  const [secs, setSecs] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const rec = useRef<MediaRecorder | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const srcRef = useRef<AudioBufferSourceNode | null>(null)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const dur = samples.length / RATE
  const ctx = () => { if (!ctxRef.current) { const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; ctxRef.current = new AC() } return ctxRef.current }
  const decode = async (ab: ArrayBuffer) => { const b = await ctx().decodeAudioData(ab); return resample(toMono(b), b.sampleRate) }
  const change = (next: Float32Array) => { setHistory(h => [...h.slice(-19), samples]); setSamples(next); setDirty(true) }
  async function openEditor() {
    setOpen(true); setMsg('')
    if (hasVoice && voiceUrl && samples.length === 0) {
      setLoading(true)
      try { const ab = await (await fetch(voiceUrl)).arrayBuffer(); const x = await decode(ab); setSamples(x); setTo(x.length / RATE) } catch { setMsg('Could not open the saved note.') }
      setLoading(false)
    }
  }
  // The waveform: one bar per slice of the note, the stretch that would be cut in red, and the point where a new piece goes in as a blue line.
  useEffect(() => {
    const c = canvas.current; if (!c) return
    const g = c.getContext('2d'); if (!g) return
    const W = c.width, H = c.height; g.clearRect(0, 0, W, H); g.fillStyle = '#f3f4f6'; g.fillRect(0, 0, W, H)
    if (samples.length) {
      const step = Math.max(1, Math.floor(samples.length / W))
      const x0 = (from / dur) * W, x1 = (to / dur) * W
      g.fillStyle = 'rgba(220,38,38,0.18)'; g.fillRect(Math.min(x0, x1), 0, Math.abs(x1 - x0), H)
      g.fillStyle = '#374151'
      for (let x = 0; x < W; x++) { let m = 0; for (let j = x * step; j < Math.min(samples.length, (x + 1) * step); j += Math.max(1, step >> 4)) m = Math.max(m, Math.abs(samples[j])); const h = Math.max(1, m * H * 0.95); g.fillRect(x, (H - h) / 2, 1, h) }
      g.fillStyle = '#2563eb'; g.fillRect(Math.min(W - 2, x0), 0, 2, H)
      g.fillStyle = '#dc2626'; g.fillRect(Math.min(W - 2, x1), 0, 2, H)
    }
  }, [samples, from, to, dur])
  const stopPlay = () => { try { srcRef.current?.stop() } catch { /* already stopped */ } setPlaying(false) }
  const play = (a: number, b: number) => {
    stopPlay(); if (!samples.length) return
    const ac = ctx(), buf = ac.createBuffer(1, samples.length, RATE); buf.getChannelData(0).set(samples)
    const s = ac.createBufferSource(); s.buffer = buf; s.connect(ac.destination); s.onended = () => setPlaying(false)
    s.start(0, a, Math.max(0.1, b - a)); srcRef.current = s; setPlaying(true)
  }
  async function startRec() {
    setMsg('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream), chunks: Blob[] = []
      mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop())
        try {
          const piece = await decode(await new Blob(chunks, { type: mr.mimeType || 'audio/webm' }).arrayBuffer())
          const at = Math.min(samples.length, Math.round(from * RATE)), next = new Float32Array(samples.length + piece.length)
          next.set(samples.subarray(0, at), 0); next.set(piece, at); next.set(samples.subarray(at), at + piece.length)
          change(next); setFrom(at / RATE); setTo((samples.length + piece.length) / RATE)
        } catch { setMsg('Could not read that recording. Try again.') }
      }
      rec.current = mr; mr.start(); setSecs(0); setRecording(true)
      timer.current = setInterval(() => setSecs(x => x + 1), 1000)
    } catch { setMsg('The microphone is not allowed. Allow it in the browser, then try again.') }
  }
  const stopRec = () => { if (timer.current) clearInterval(timer.current); rec.current?.stop(); setRecording(false) }
  const cut = () => {
    const a = Math.round(Math.min(from, to) * RATE), b = Math.round(Math.max(from, to) * RATE)
    if (b - a < RATE / 20) { setMsg('Move the red line past the blue line to choose what to cut.'); return }
    if (!confirm(`Cut out ${mmss((b - a) / RATE)} of the note?`)) return
    const next = new Float32Array(samples.length - (b - a)); next.set(samples.subarray(0, a), 0); next.set(samples.subarray(b), a)
    change(next); setFrom(a / RATE); setTo(a / RATE)
  }
  const undo = () => { const h = history[history.length - 1]; if (!h) return; setHistory(history.slice(0, -1)); setSamples(h); setDirty(true); setFrom(0); setTo(h.length / RATE) }
  async function save() {
    setBusy(true); setMsg('')
    const fd = new FormData(); fd.append('key', listKey); fd.append('file', new File([toWav(samples)], 'note.wav', { type: 'audio/wav' }))
    const r = await fetch('/api/list-voice', { method: 'POST', body: fd }); const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (r.ok) onChanged(); else setMsg(d.error || 'Could not save the note.')
  }
  const remove = async () => { if (!confirm('Remove the voice instructions for this page?')) return; setBusy(true); await fetch(`/api/list-voice?key=${encodeURIComponent(listKey)}`, { method: 'DELETE' }); setBusy(false); onChanged() }
  const btn = 'rounded-lg px-3 py-2 text-[13px] font-bold disabled:opacity-40'
  return (
    <div className="mt-3 space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3">
      <p className="text-[13px] font-bold text-gray-900">🎙 Voice instructions for this page</p>
      <p className="text-[12px] text-gray-500">Record a short note saying how to use this page. Everyone then sees a ▶ Play button on it.{hasVoice ? ' A note is saved now. Edit it to add or cut a piece.' : ''}</p>
      {!open ? (
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => void openEditor()} className={`${btn} bg-red-600 text-white`}>{hasVoice ? '✎ Edit the note' : '● Record'}</button>{hasVoice && <button type="button" disabled={busy} onClick={() => void remove()} className={`${btn} bg-gray-200 text-gray-700`}>Remove the note</button>}</div>
      ) : loading ? <p className="text-[12px] text-gray-500">Opening the note…</p> : (
        <div className="space-y-2">
          <canvas ref={canvas} width={320} height={56} className="h-14 w-full rounded-md border border-gray-200" />
          <p className="text-[12px] text-gray-600">Length {mmss(dur)}{samples.length > 0 && <> · <span className="font-semibold text-blue-700">blue {mmss(from)}</span> · <span className="font-semibold text-red-700">red {mmss(to)}</span></>}</p>
          {samples.length > 0 && <>
            <label className="block text-[12px] font-semibold text-blue-700">Blue line: where a new piece goes in, or where a cut starts<input type="range" min={0} max={dur} step={0.1} value={from} onChange={e => setFrom(Number(e.target.value))} className="w-full" /></label>
            <label className="block text-[12px] font-semibold text-red-700">Red line: where a cut ends<input type="range" min={0} max={dur} step={0.1} value={to} onChange={e => setTo(Number(e.target.value))} className="w-full" /></label>
          </>}
          <div className="flex flex-wrap gap-2">
            {recording
              ? <><button type="button" onClick={stopRec} className={`${btn} bg-gray-800 text-white`}>■ Stop</button><span className="self-center text-[13px] font-semibold text-red-600">● Recording {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span></>
              : <button type="button" onClick={() => void startRec()} className={`${btn} bg-red-600 text-white`}>{samples.length ? '● Record and add at the blue line' : '● Record'}</button>}
            {!recording && samples.length > 0 && <>
              <button type="button" onClick={() => (playing ? stopPlay() : play(0, dur))} className={`${btn} bg-white text-gray-800 ring-1 ring-gray-300`}>{playing ? '■ Stop' : '▶ Play all'}</button>
              <button type="button" onClick={() => play(Math.min(from, to), Math.max(from, to) || dur)} className={`${btn} bg-white text-gray-800 ring-1 ring-gray-300`}>▶ Play the red part</button>
              <button type="button" onClick={cut} className={`${btn} bg-red-50 text-red-700 ring-1 ring-red-200`}>✂ Cut the part between the lines</button>
              <button type="button" disabled={history.length === 0} onClick={undo} className={`${btn} bg-white text-gray-800 ring-1 ring-gray-300`}>↶ Undo</button>
            </>}
          </div>
          <div className="flex flex-wrap gap-2 border-t border-gray-200 pt-2">
            <button type="button" disabled={busy || recording || !dirty || samples.length === 0} onClick={() => void save()} className={`${btn} bg-blue-600 text-white`}>{busy ? 'Saving…' : 'Save the note'}</button>
            <button type="button" disabled={busy || recording} onClick={() => { stopPlay(); setOpen(false); setSamples(new Float32Array(0)); setHistory([]); setDirty(false); setFrom(0); setTo(0) }} className={`${btn} bg-gray-200 text-gray-700`}>Close without saving</button>
            {hasVoice && <button type="button" disabled={busy || recording} onClick={() => void remove()} className={`${btn} bg-gray-200 text-gray-700`}>Remove the note</button>}
          </div>
        </div>
      )}
      {msg && <p className="text-[12px] font-semibold text-red-600">{msg}</p>}
    </div>
  )
}

// A flag's law as a short card over the list: what the law says, what to do, what breaks it and the points, and the state of the flag. The owner can link another law to the flag (a shop setting).
function FlagLawCard({ embedded, catchupOn, onCatchup, posNow, shareNow, posText, onPos: onPos0, onShare: onShare0, historyKey, onMine, onNewLaw, onEditLaw, law, chipLabel, openCount, owner, choices, onClose, onShow, onFull, onLink }: { embedded?: boolean; catchupOn: boolean; onCatchup?: (on: boolean) => void; posNow: string; shareNow: string[]; posText: (pos: string) => string; onPos?: (p: string | null) => void; onShare?: (list: string[]) => void; historyKey: string; onMine?: () => void; onNewLaw?: () => void; onEditLaw?: () => void; law: FullLaw | null; chipLabel?: string; openCount: number | null; owner: boolean; choices: FullLaw[]; onClose: () => void; onShow?: () => void; onFull?: () => void; onLink?: (id: number | null) => void }) {
  const [saved, setSaved] = useState(false)   // a change here is saved at once: say so
  const flash = () => { setSaved(true); setTimeout(() => setSaved(false), 3000) }
  const onPos = onPos0 ? (v: string | null) => { onPos0(v); flash() } : undefined
  const onShare = onShare0 ? (v: string[]) => { onShare0(v); flash() } : undefined
  const vs = law ? parseViolations(law.violations) : []
  const [pick, setPick] = useState(false)
  const [mode, setMode] = useState<'none' | 'one' | 'split' | null>(null)   // which of the three choices is open
  const TYPE: Record<string, string> = { recurring: 'Task', standing: 'Rule', app: 'App', flag: 'Fix task', target: 'Weekly target' }
  const controls = (<>
        {saved && <p className="rounded-lg bg-green-100 px-3 py-1.5 text-[13px] font-bold text-green-800">✓ Saved. This change is already in effect.</p>}
        {(onPos || onShare) && (() => {
          const POS = ['ceo', 'manager', 'opener', 'closer'] as const
          const LBL: Record<string, string> = { ceo: 'CEO', manager: 'Manager', opener: 'Opener', closer: 'Closer' }
          const isSplit = shareNow.length > 1 || shareNow[0] === 'staff'
          const cur: 'none' | 'one' | 'split' = isSplit ? 'split' : posNow ? 'one' : 'none'
          const m = mode ?? cur
          const allStaff = shareNow[0] === 'staff'
          const pickOne = (pos: string) => { onShare?.([]); onPos?.(posNow === pos ? null : pos) }
          const toggleSplit = (pos: string) => { const base = allStaff ? [] : shareNow; const next = base.includes(pos) ? base.filter(x => x !== pos) : [...base, pos]; onPos?.(null); onShare?.(next) }
          const bigBtn = (on: boolean) => `rounded-xl px-3 py-2 text-[13px] font-bold ${on ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`
          const chip = (on: boolean) => `rounded-full px-3 py-1 text-[12px] font-bold ${on ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`
          return <div className="space-y-2 text-[12px] font-semibold text-gray-700">
            <p>Who fixes these rows: {cur === 'none' ? <span className="text-gray-500">everyone, from one shared list</span> : cur === 'one' ? <span className="text-indigo-700">{posText(posNow)} takes all of them</span> : allStaff ? <span className="text-indigo-700">all staff, an equal share each</span> : <span className="text-indigo-700">split between {shareNow.map(x => posText(x)).join(' · ')}</span>}</p>
            {owner && <>
              <div className="grid grid-cols-3 gap-1.5">
                <button type="button" aria-pressed={m === 'none'} onClick={() => { setMode('none'); onShare?.([]); onPos?.(null) }} className={bigBtn(m === 'none')}>Everyone</button>
                <button type="button" aria-pressed={m === 'one'} onClick={() => setMode('one')} className={bigBtn(m === 'one')}>One position</button>
                <button type="button" aria-pressed={m === 'split'} onClick={() => setMode('split')} className={bigBtn(m === 'split')}>Split the rows</button>
              </div>
              {m === 'none' && <p className="text-[11px] font-normal text-gray-500">Nobody is named. Anyone can fix any row.</p>}
              {m === 'one' && <><div className="flex flex-wrap gap-1.5">{POS.map(pos => <button key={pos} type="button" aria-pressed={posNow === pos && !isSplit} onClick={() => pickOne(pos)} className={chip(posNow === pos && !isSplit)}>{posNow === pos && !isSplit ? '✓ ' : ''}{LBL[pos]}</button>)}</div><p className="text-[11px] font-normal text-gray-500">This position fixes every row.</p></>}
              {m === 'split' && <><div className="grid grid-cols-2 gap-1.5"><button type="button" aria-pressed={allStaff} onClick={() => { onPos?.(null); onShare?.(['staff']) }} className={bigBtn(allStaff)}>All staff</button><button type="button" aria-pressed={isSplit && !allStaff} onClick={() => { onPos?.(null); if (allStaff) onShare?.([]) }} className={bigBtn(isSplit && !allStaff)}>Choose positions</button></div>
                {!allStaff && <div className="flex flex-wrap gap-1.5">{POS.map(pos => { const on = shareNow.includes(pos); return <button key={pos} type="button" aria-pressed={on} onClick={() => toggleSplit(pos)} className={chip(on)}>{on ? '✓ ' : ''}{LBL[pos]}</button> })}</div>}
                <p className="text-[11px] font-normal text-gray-500">{allStaff ? 'Every staff member except the CEO and the Managers gets an equal share of the rows.' : 'Choose two or more positions. The rows are split equally between them.'} Each person sees their own share under &quot;Mine&quot;.</p></>}
            </>}
          </div>
        })()}
        {onCatchup && <label className="flex items-start gap-3 rounded-xl bg-red-50 p-3 text-[13px] font-semibold text-gray-800"><input type="checkbox" checked={catchupOn} onChange={e => onCatchup(e.target.checked)} className="mt-0.5 h-5 w-5" /><span>Finish it before using the app<span className="block text-[12px] font-normal text-gray-600">A staff member who misses this target cannot clock in on Monday until they have caught up. Managers are not affected.</span></span></label>}
        <FlagHistory flagKey={historyKey} />
        <div className="flex flex-wrap gap-2 pt-1">
          {onNewLaw && <button type="button" onClick={onNewLaw} className="rounded-lg bg-green-50 px-3 py-2 text-[13px] font-bold text-green-800 ring-1 ring-green-200">＋ New task for this fix task</button>}
          {onEditLaw && <button type="button" onClick={onEditLaw} className="rounded-lg bg-blue-50 px-3 py-2 text-[13px] font-bold text-blue-800">✎ Change this task</button>}
          {onMine && <button type="button" onClick={onMine} className="rounded-lg bg-green-600 px-3 py-2 text-[13px] font-bold text-white">Show my share</button>}
          {onShow && <button type="button" onClick={onShow} className="rounded-lg bg-blue-600 px-3 py-2 text-[13px] font-bold text-white">Show the to fix rows</button>}
          {onFull && <button type="button" onClick={onFull} className="rounded-lg bg-gray-100 px-3 py-2 text-[13px] font-bold text-gray-800">Full task ›</button>}
          {owner && onLink && <button type="button" onClick={() => setPick(v => !v)} className="rounded-lg bg-gray-100 px-3 py-2 text-[13px] font-bold text-gray-800">{law ? 'Link another task' : 'Link a task'}</button>}
        </div>
        {pick && onLink && <div className="max-h-48 overflow-y-auto rounded-xl border border-gray-200">{law && <button type="button" onClick={() => { onLink(null); setPick(false) }} className="w-full border-b border-gray-100 px-3 py-2 text-left text-[12px] font-semibold text-red-700">Unlink the task</button>}{choices.map(l => <button key={l.id} type="button" onClick={() => { onLink(l.id); setPick(false) }} className="w-full border-b border-gray-100 px-3 py-2 text-left text-[12px] text-gray-800">{l.code ? `${l.code} · ` : ''}{(l.title || l.text).slice(0, 110)}</button>)}</div>}
  </>)
  if (embedded) return <div className="space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/40 p-2"><p className="text-[11px] font-bold uppercase text-indigo-700">About this fix task</p>{openCount != null && <p className={`rounded-lg px-2 py-1 text-[13px] font-bold ${openCount > 0 ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>{openCount > 0 ? `${openCount} marked to fix now` : 'Nothing marked to fix now'}</p>}{controls}</div>
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div className="max-h-[80vh] w-full space-y-2 overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2"><p className="text-[15px] font-bold text-gray-900">ⓘ {chipLabel ? `About: ${chipLabel}` : (law?.title || 'The task or rule')}</p><button type="button" onClick={onClose} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button></div>
        {openCount != null && <p className={`rounded-lg px-2 py-1 text-[13px] font-bold ${openCount > 0 ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>{openCount > 0 ? `${openCount} marked to fix now` : 'Nothing marked to fix now'}</p>}
        {law ? <>
          <p className="text-[11px] font-bold uppercase text-gray-500">{TYPE[law.law_type] ?? law.law_type}{law.assignment && law.assignment !== 'all' ? ` · ${law.assignment}` : ' · all staff'}{law.law_time ? ` · ${law.law_time}` : ''}{Number(law.points) ? ` · ${law.points} pt` : ''}</p>
          <p className="whitespace-pre-line text-[13px] text-gray-900">{law.text}</p>
          {law.dos && <><p className="text-[11px] font-bold uppercase text-green-700">Do</p><p className="whitespace-pre-line text-[13px] text-gray-800">{law.dos}</p></>}
          {law.kept && <p className="text-[12px] text-gray-700">{law.kept.of > 0 ? `Kept ${law.kept.done} of the last ${law.kept.of} working days${law.kept.missed_last ? ' (missed yesterday)' : ''}.` : law.kept.last ? `Last done on ${law.kept.last}.` : 'Not done in the last two weeks.'}</p>}
          {vs.length > 0 && <div className="rounded-xl border border-red-100 bg-red-50/40 p-2"><p className="text-[11px] font-bold uppercase text-red-700">If it is broken</p>{vs.slice(0, 4).map((v, i) => <p key={i} className="text-[12px] text-gray-800">• {v.text} — {v.dismissal ? 'Dismissal' : v.points === 0 ? 'no penalty' : `${v.points} pt${v.points === 1 ? '' : 's'}`}</p>)}</div>}
        </> : <p className="rounded-lg bg-amber-50 p-2 text-[13px] font-semibold text-amber-800">No task is linked to this fix task yet.{owner ? ' Pick one below.' : ''}</p>}
        {controls}
      </div>
    </div>
  )
}

// A flag's last days: how many rows were open at the end of each day, and how many were fixed from one day to the next.
function FlagHistory({ flagKey }: { flagKey: string }) {
  const { data } = useJson<{ days?: { day: string; open_n: number }[]; data?: { days?: { day: string; open_n: number }[] } }>(flagKey ? `/api/flag-history?key=${encodeURIComponent(flagKey)}` : '/api/flag-history?key=', {})
  const days = data?.days ?? data?.data?.days ?? []
  if (!flagKey || days.length < 2) return <p className="text-[12px] text-gray-500">The daily record starts now: each day's open count will show here.</p>
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-2">
      <p className="text-[11px] font-bold uppercase text-gray-500">Open each day · fixed</p>
      <ul className="mt-1 space-y-0.5">{[...days].reverse().slice(0, 8).map((d, i, arr) => { const prev = arr[i + 1]; const fixed = prev ? Math.max(0, prev.open_n - d.open_n) : null; const added = prev ? Math.max(0, d.open_n - prev.open_n) : null; return <li key={d.day} className="flex items-center justify-between text-[12px] text-gray-800"><span>{new Date(d.day + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</span><span><b>{d.open_n}</b> open{fixed != null && fixed > 0 ? <span className="ml-2 font-semibold text-green-700">−{fixed} fixed</span> : null}{added != null && added > 0 ? <span className="ml-2 font-semibold text-orange-600">+{added} new</span> : null}</span></li> })}</ul>
    </div>
  )
}

// The page's rules in one window: the rules, the tasks (done or not, and whose), the weekly targets, and the record of the last 30 days. Tap a law for its card.
function RulesWindow({ owner, linkedFix, laws, areaKeys, who, onClose, onLaw }: { owner: boolean; linkedFix: Set<number>; laws: FullLaw[]; areaKeys: string[]; who: (l: FullLaw) => string; onClose: () => void; onLaw: (l: FullLaw) => void }) {
  const [tab, setTab] = useState<'rules' | 'record' | 'check'>('rules')
  // The move check (owner): every task and rule of this page, ticked once it has been checked on this page.
  const { data: vRaw, reload: reloadV } = useJson<{ verified?: number[]; data?: { verified?: number[] } }>('/api/transfer-check', {})
  const verified = new Set<number>((vRaw?.verified ?? vRaw?.data?.verified) ?? [])
  const [onlyOpen, setOnlyOpen] = useState(true)
  const tick = async (lawId: number, ok: boolean) => { await fetch('/api/transfer-check', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lawId, ok }) }); dropJson('/api/transfer-check'); reloadV() }
  const [rec, setRec] = useState<{ t: string; day: string }[] | null>(null)
  useEffect(() => {
    if (tab !== 'record' || rec) return
    let live = true
    void Promise.all(areaKeys.map(k => fetch(`/api/area-record?area=${encodeURIComponent(k)}&days=30`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null))).then(all => {
      if (!live) return
      const cap = (t?: string | null) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : '')
      const out: { t: string; day: string }[] = []
      for (const d of all) if (d) {
        for (const x of d.done ?? []) out.push({ day: x.day, t: `✅ ${x.day} · ${cap(x.recorded_by)}${x.title ? ` · ${x.title}` : ''}` })
        for (const x of d.missed ?? []) out.push({ day: x.day, t: `⚠ ${x.day} · ${cap(x.owner) || 'nobody'} · ${x.reason ?? 'not done'}${x.title ? ` · ${x.title}` : ''}` })
        for (const x of d.points ?? []) out.push({ day: x.day, t: `⚖ ${x.day} · ${cap(x.staff)} · ${x.points} pt · ${String(x.reason ?? '').replace(/\s*\(the law:[^)]*\)/i, '')}` })
      }
      setRec(out.sort((a, b) => b.day.localeCompare(a.day)))
    })
    return () => { live = false }
  }, [tab, rec, areaKeys])
  const list = laws.filter(l => l.law_type === 'standing' || l.law_type === 'app')   // targets and tasks are in the Flags dropdown, so they are not repeated here
  const TABS: [typeof tab, string][] = [['rules', 'Rules'], ['record', 'Record'], ...(owner ? [['check', `✔ Check ${laws.filter(l => verified.has(l.id)).length}/${laws.length}`] as [typeof tab, string]] : [])]
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full flex-col rounded-t-2xl bg-white shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2 px-4 pt-3"><p className="text-[15px] font-bold text-gray-900">📖 The rules of this page</p><button type="button" onClick={onClose} className="rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button></div>
        <div className="flex gap-1.5 px-4 py-2">{TABS.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={`rounded-full px-3 py-1 text-[13px] font-bold ${tab === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{l}{k === 'rules' ? ` ${list.length}` : ''}</button>)}</div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
          {tab === 'check' ? (<>
            <div className="flex gap-1.5 pb-2"><button type="button" aria-pressed={onlyOpen} onClick={() => setOnlyOpen(true)} className={`rounded-full px-3 py-1 text-[12px] font-bold ${onlyOpen ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>Not checked yet</button><button type="button" aria-pressed={!onlyOpen} onClick={() => setOnlyOpen(false)} className={`rounded-full px-3 py-1 text-[12px] font-bold ${!onlyOpen ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>All</button></div>
            <p className="pb-1 text-[11px] text-gray-500">Every task and rule of this page. Tap one to open its card and look at it, then tick it when it is all there.</p>
            <ul className="divide-y divide-gray-100">{laws.filter(l => !onlyOpen || !verified.has(l.id)).map(l => <li key={l.id} className="flex items-start gap-2 py-1.5"><input type="checkbox" aria-label="Checked" checked={verified.has(l.id)} onChange={e => void tick(l.id, e.target.checked)} className="mt-1 h-5 w-5 shrink-0" /><button type="button" onClick={() => onLaw(l)} className="min-w-0 flex-1 text-left"><span className="line-clamp-3 text-[13px] text-gray-900">{l.code && <b className="mr-1 text-[11px] text-[#14213D]">{l.code}</b>}{l.text}</span><span className="block text-[11px] font-semibold text-gray-500">{l.law_type === 'standing' || l.law_type === 'app' ? 'Rule' : l.law_type === 'flag' ? 'Fix task' : l.law_type === 'target' ? 'Weekly task' : 'Task'} · {who(l)}{Number(l.points) ? ` · ${l.points} pt` : ''}{l.law_type === 'flag' && !linkedFix.has(l.id) ? <span className="ml-1 text-red-600"> · not linked to a fix task on this page yet</span> : null}</span></button></li>)}</ul>
          </>) : tab === 'record' ? (rec === null ? <p className="py-6 text-center text-sm text-gray-400">Loading…</p> : rec.length === 0 ? <p className="py-6 text-center text-sm text-gray-400">Nothing recorded in 30 days.</p> : <ul className="space-y-1 text-[12px] text-gray-800">{rec.map((r, i) => <li key={i}>{r.t}</li>)}</ul>)
            : list.length === 0 ? <p className="py-6 text-center text-sm text-gray-400">None on this page.</p>
            : <ul className="divide-y divide-gray-100">{list.map(l => { return <li key={l.id}><button type="button" onClick={() => onLaw(l)} className="block w-full py-2 text-left"><span className="text-[13px] text-gray-900">{l.code && <b className="mr-1 text-[11px] text-[#14213D]">{l.code}</b>}{l.text}</span><span className="mt-0.5 block text-[11px] font-semibold text-gray-500">{Number(l.points) ? `${l.points} pt` : 'no points'}</span></button></li> })}</ul>}
        </div>
      </div>
    </div>
  )
}

// A fix task that has no task or rule yet: its card (position, share, link) with the full new-task form right under it, on the same page.
function FlagShell({ title, onClose, card, draft, onSaved, fix }: { fix?: import('./TaskRuleCard').FixEdit; title: string; onClose: () => void; card: ReactNode; draft: ReturnType<typeof import('../../laws/LawsClient').lawToDraft> | null; onSaved: () => void }) {
  return (
    <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={onClose}>
      <div className="max-h-[90vh] w-full space-y-2 overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2"><p className="text-[15px] font-bold text-gray-900">ⓘ {title}</p><button type="button" onClick={onClose} className="shrink-0 rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button></div>
        {fix && !draft && <p className="rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-[12px] font-bold text-slate-800">This fix has no task yet. In the To do table swipe to the last page (Other) and tap Make. Then its wording, points and violation lines are columns there.</p>}
        {draft && <LawEditor inline lockType kind="task" fix={fix} d={draft} tasks={[]} subs={[]} onClose={onClose} onSaved={onSaved} />}
        {card}
      </div>
    </div>
  )
}


// "How to fix it" for one fix task, right under its row in the To do list: the owner's text, a ▶ to hear the owner's voice note, and (owner only) editing of both.
function FixHowPanel({ k, textKey, fallback, text, note, owner, isCheck, noEdit, managersOnly, onChanged, onSaved }: { managersOnly?: boolean; noEdit?: boolean; k: string; textKey: string; fallback: string; text?: string; note?: string; owner: boolean; isCheck: boolean; onChanged: () => void; onSaved: () => void }) {
  const [edit, setEdit] = useState(false)
  const [draft, setDraft] = useState(text ?? '')
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState(false)
  const au = useRef<HTMLAudioElement | null>(null)
  const save = async () => { setBusy(true); await fetch('/api/fix-howto', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: textKey, text: draft }) }); dropJson('/api/fix-howto'); setBusy(false); setEdit(false); onSaved() }
  const toggle = () => { const a = au.current; if (!a) return; if (playing) { a.pause(); a.currentTime = 0; setPlaying(false) } else { void a.play(); setPlaying(true) } }
  return (
    <div className="bg-amber-50 px-3 py-2 text-[12px] leading-snug text-gray-800">
      <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-amber-800">{owner ? '🔒 ' : ''}{noEdit ? 'How to fix it now (change it in the settings form)' : 'How to fix it (shows under the task in the To do list)'}</p>
      {!edit && <p className="whitespace-pre-line">{text ?? (fallback || (owner ? 'No how-to written yet. Tap Edit to write it.' : 'No how-to written yet.'))}</p>}
      {edit && <><textarea value={draft} onChange={e => setDraft(e.target.value)} rows={4} placeholder="Say, in a few short steps, how this is fixed." className="w-full rounded-lg border border-gray-300 p-2 text-[13px]" /><div className="mt-1 flex gap-2"><button type="button" disabled={busy} onClick={() => void save()} className="rounded-full bg-blue-600 px-3 py-1 text-[12px] font-bold text-white disabled:opacity-50">Save</button><button type="button" onClick={() => { setEdit(false); setDraft(text ?? '') }} className="rounded-full bg-gray-200 px-3 py-1 text-[12px] font-semibold text-gray-700">Cancel</button></div></>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {note && <><audio ref={au} src={note} preload="none" onEnded={() => setPlaying(false)} /><button type="button" onClick={toggle} aria-pressed={playing} className={`rounded-full px-3 py-1 text-[12px] font-bold ${playing ? 'bg-gray-800 text-white' : 'bg-red-600 text-white'}`}>{playing ? '■ Stop' : '▶ Play how to fix it'}</button></>}
        {owner && !edit && !noEdit && <button type="button" onClick={() => { setDraft(text ?? fallback); setEdit(true) }} className="rounded-full bg-white px-3 py-1 text-[12px] font-semibold text-gray-700 shadow-sm">✎ Edit</button>}
      </div>
      {owner && !noEdit && <label className="mt-2 flex items-start gap-2 text-[12px] text-gray-700"><input type="checkbox" checked={isCheck} onChange={async e => { await fetch('/api/fix-howto', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: textKey, check: e.target.checked }) }); dropJson('/api/fix-howto'); onSaved() }} className="mt-0.5 h-4 w-4" /><span><b>This is a check, not a fault.</b> The Manager looks, then confirms &quot;fine&quot;. It sits in the Checks group.</span></label>}
      {owner && !noEdit && <label className="mt-2 flex items-start gap-2 text-[12px] text-gray-700"><input type="checkbox" checked={!!managersOnly} onChange={async e => { await fetch('/api/fix-howto', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: textKey, managersOnly: e.target.checked }) }); dropJson('/api/fix-howto'); onSaved() }} className="mt-0.5 h-4 w-4" /><span><b>🔒 Only managers and owners see this task.</b> Staff do not see it in the To do list.</span></label>}
      {owner && <VoiceEditor listKey={k} hasVoice={!!note} voiceUrl={note} onChanged={onChanged} />}
    </div>
  )
}

// ▶ on a fix task's row: plays the owner's voice note on how to fix it.
function RowPlay({ url, label }: { url: string; label: string }) {
  const [on, setOn] = useState(false)
  const a = useRef<HTMLAudioElement | null>(null)
  const toggle = () => { const el = a.current; if (!el) return; if (on) { el.pause(); el.currentTime = 0; setOn(false) } else { void el.play().then(() => setOn(true)).catch(() => setOn(false)) } }
  return <><audio ref={a} src={url} preload="none" onEnded={() => setOn(false)} /><button type="button" onClick={toggle} aria-label={on ? `Stop how to fix ${label}` : `Play how to fix ${label}`} aria-pressed={on} className="shrink-0 border-l border-gray-100 px-2.5 text-[13px] text-red-600">{on ? '■' : '▶'}</button></>
}

// How far back "Sold below cost" looks (owner setting, default 30 days). Older days stay visible in Item 360.
function BelowDays() {
  const { data: raw, reload } = useJson<{ belowDays?: number; data?: { belowDays?: number } }>('/api/fix-howto', {})
  const cur = raw?.belowDays ?? raw?.data?.belowDays ?? 30
  const [v, setV] = useState('')
  const [ok, setOk] = useState(false)
  const save = async () => { const n = Number(v); if (!n) return; await fetch('/api/fix-howto', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: 'below', belowDays: n }) }); dropJson('/api/fix-howto'); reload(); setV(''); setOk(true); setTimeout(() => setOk(false), 3000) }
  return (
    <div className="mt-2 space-y-1 rounded-xl border border-gray-200 bg-gray-50 p-3 text-[13px]">
      <p className="font-bold text-gray-900">🔒 How far back to look · owners only</p>
      <p className="text-[12px] text-gray-500">Now: the last {cur} days. Older below-cost days stay in each item's Item 360. A change shows within a few minutes.</p>
      <div className="flex items-center gap-2"><input type="number" inputMode="numeric" min={1} value={v} placeholder={String(cur)} onChange={e => setV(e.target.value)} className="w-24 rounded border border-gray-300 px-2 py-1" /><span>days</span><button type="button" onClick={() => void save()} className="rounded-full bg-blue-600 px-3 py-1 text-[12px] font-bold text-white">Save</button>{ok && <span className="text-[12px] font-bold text-green-700">✓ Saved</span>}</div>
    </div>
  )
}

// THE To do page (16 Dec 2026): the fix tasks, checks, scheduled tasks and rules of a page as a table like Rules and tasks, with the name frozen on the left and the figures on
// swipe pages. The first thing in the frozen cell is the column the fix is centred on. The settings are columns too: the owner changes them in the cell, staff only read them.
type FixFe = { days?: { value: number; def: number }; textKey: string; howText?: string; fallback: string; isCheck: boolean; managersOnly: boolean; showNames: boolean; exclude?: { value: { types?: string[]; gmc?: string[]; groups?: string[]; items?: number[]; stock?: { op: string; n: number }; only?: string[]; every?: string[]; rules?: ColRule[]; rulesJoin?: 'all' | 'any'; rulesMode?: 'out' | 'only' }; options: { types: string[]; gmc: string[]; groups: string[]; items: { id: number; name: string }[] } }; colsNone?: boolean; cols: { key: string; label: string; on: boolean }[] }
export type AppTaskRow = { id: number; title: string; notes: string | null; done: boolean; page: string | null }
export type TodoRow = { sw?: 'opener' | 'po'; app?: AppTaskRow; pt?: PropTask; fe?: FixFe; key: string; kind: 'fix' | 'check' | 'task' | 'rule' | 'app' | 'prop'; col: string; ord: number; title: string; who: string; pts: number | null; n: number | null; how: string; facts: string; when: string; mgr: boolean; chipKey?: string; law: FullLaw | null; colId?: string; pos: string[]; viol: { text: string; by: string; points: number; dismissal?: boolean }[] }
type TodoCfg = { off: string[]; on: string[]; confirm: Record<string, { on: boolean; days: number; perDay: number }> }
const POS_SHORT: Record<string, string> = { ceo: 'CEO', manager: 'Mgr', opener: 'Opn', closer: 'Cls', staff: 'All' }
const POSITIONS: [string, string][] = [['ceo', 'CEO'], ['manager', 'Manager'], ['opener', 'Opener'], ['closer', 'Closer'], ['staff', 'All staff']]
const iniOf = (n: string) => { const t = n.trim(); return !t ? '' : /^j/i.test(t) ? t.charAt(0).toUpperCase() + t.slice(1, 2).toLowerCase() : t.charAt(0).toUpperCase() }
const staffIni = (who: string) => (!who ? '' : /^(all|everyone|staff)/i.test(who.trim()) ? 'All' : who.split(/\s*[·,]\s*/).map(x => iniOf(x.replace(/^(manager|ceo|opener|closer)\s+/i, ''))).filter(Boolean).join('·'))
export function TodoTable({ rows, onClose, onPick, onInfo, canEdit, onChanged, renderVoice, onMake, onAddRule, onAddTask, onHideFix, hiddenFixes, onShowFix, exOptions, ruleCols, pageName, appPages }: { appPages?: string[]; pageName?: string; exOptions?: ExcludeOptions; ruleCols?: { key: string; label: string }[]; onHideFix?: (chipKey: string) => void; hiddenFixes?: { chipKey: string; title: string }[]; onShowFix?: (chipKey: string) => void; onAddTask?: (v: { title: string; text: string; assignment: string; frequency: string; days: string[]; time: string; minutes: number | null; breaks: string; points: number }) => Promise<string | null>; onAddRule?: (v: { title: string; text: string; breaks: string; points: number }) => Promise<string | null>; onMake?: (chipKey: string) => Promise<string | null>; rows: TodoRow[]; onClose: () => void; onPick: (chipKey: string) => void; onInfo: (r: TodoRow) => void; canEdit: boolean; onChanged: () => void; renderVoice?: (chipKey: string) => ReactNode }) {
  // Tap a row: the list of items to correct. Hold it: its settings card. A task with nothing open is crossed out.
  const press = useRef<{ t: ReturnType<typeof setTimeout> | null; fired: boolean; x: number; y: number; left: boolean }>({ t: null, fired: false, x: 0, y: 0, left: false })
  const stop = () => { if (press.current.t) { clearTimeout(press.current.t); press.current.t = null } }
  const rowProps = (r: TodoRow) => ({
    onPointerDown: (e: React.PointerEvent) => { const el = e.target as HTMLElement; press.current.left = !!el.closest('[data-todo-left]'); if (r.key.startsWith('g:') || !press.current.left || el.closest('input,select,button,textarea')) return; press.current.fired = false; press.current.x = e.clientX; press.current.y = e.clientY; stop(); press.current.t = setTimeout(() => { press.current.t = null; press.current.fired = true; try { navigator.vibrate?.(30) } catch {} ; onInfo(r) }, 500) },
    onPointerMove: (e: React.PointerEvent) => { if (press.current.t && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) stop() },
    onPointerUp: stop, onPointerCancel: stop, onPointerLeave: stop,
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault() },
    onClickCapture: (e: React.MouseEvent) => { if (press.current.fired) { press.current.fired = false; e.preventDefault(); e.stopPropagation() } },
  })
  const isProps = pageName === 'Prop. Exp.'
  const [pt, setPt] = useState<PropTaskData | null>(null)
  const loadPt = useCallback(() => { if (!isProps) return; fetch('/api/property-tasks', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { if (j?.tasks) setPt(j) }).catch(() => {}) }, [isProps])
  useEffect(loadPt, [loadPt])
  const ptSave = async (b: Record<string, unknown>) => { const e = await sendPropTask('PATCH', b); if (!e) loadPt(); return e }
  const [cfg, setCfg] = useState<TodoCfg | null>(null)
  const loadCfg = () => { fetch('/api/column-fixes', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const c = (j?.data ?? j)?.cfg; if (c) setCfg({ off: c.off ?? [], on: c.on ?? [], confirm: c.confirm ?? {} }) }).catch(() => {}) }
  useEffect(loadCfg, [])
  const patch = async (body: Record<string, unknown>): Promise<string | null> => {
    const r = await fetch('/api/column-fixes', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    if (!r || !r.ok) { const j = await r?.json().catch(() => null); return (j as { error?: string } | null)?.error ?? 'Could not save.' }
    loadCfg(); onChanged(); window.dispatchEvent(new CustomEvent('column-fixes-saved')); return null
  }
  // Everything the task editor holds, as columns (16 Dec 2026): how to fix it, check, managers only, names, what it leaves out, the columns its rows show, the deadline and the
  // clock-in gate. The owner changes a value in its cell (a sheet for the lists), staff only read it. The wording and the violation lines are edited on the card.
  const [cu, setCu] = useState<{ deadlines: Record<string, { date?: string; after?: string; time?: string }>; gates: Record<string, string>; laws: number[]; block: boolean; within: Record<string, { hours: number; block: boolean }>; missQuiz: Record<string, { n: number; days: number }>; locked: { who: string; items: { label: string; left: number; unit: string }[] }[] }>({ deadlines: {}, gates: {}, laws: [], block: true, within: {}, missQuiz: {}, locked: [] })
  const [cuReady, setCuReady] = useState(false)
  const loadCu = () => { fetch('/api/catchup?all=1', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const k = j?.data ?? j; setCu({ deadlines: k?.deadlines ?? {}, gates: k?.gates ?? {}, laws: Array.isArray(k?.laws) ? k.laws : [], block: k?.blockClockIn !== false, within: (k?.within as Record<string, { hours: number; block: boolean }> | undefined) ?? {}, missQuiz: (k?.missQuiz as Record<string, { n: number; days: number }> | undefined) ?? {}, locked: Array.isArray(k?.all) ? k.all : [] }); setCuReady(true) }).catch(() => setCuReady(true)) }
  useEffect(loadCu, [])
  const [sheet, setSheet] = useState<{ title: string; options: [string, string][]; picked: string[]; save: (v: string[]) => Promise<string | null> } | null>(null)
  const [linesFor, setLinesFor] = useState<TodoRow | null>(null)
  const [logPick, setLogPick] = useState<TodoRow | null>(null)
  const [logFor, setLogFor] = useState<{ law: FullLaw; vi: number } | null>(null)
  const [logTargets, setLogTargets] = useState<string[]>([])
  useEffect(() => { if (canEdit) fetch('/api/penalties/log-targets', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setLogTargets(((j?.data ?? j)?.targets as string[] | undefined) ?? [])).catch(() => {}) }, [canEdit])
  const [note, setNote] = useState('')
  const [remFor, setRemFor] = useState<TodoRow | null>(null)
  // Which page a task or rule belongs to, and which rule a task keeps (and the tasks that keep a rule): the settings that used to be only on the Guide's Rules and tasks list (17 Dec 2026).
  type RL = { rules: { id: number; text: string; title: string | null }[]; tasks: { id: number; text: string; title: string | null }[]; links: { rule: number; task: number }[]; pages: Record<number, string>; pageNames: string[] }
  const [rl, setRl] = useState<RL | null>(null)
  const loadRl = () => { fetch('/api/rule-links', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const k = (j?.data ?? j) as Partial<RL> | null; if (k) setRl({ rules: k.rules ?? [], tasks: k.tasks ?? [], links: k.links ?? [], pages: k.pages ?? {}, pageNames: k.pageNames ?? [] }) }).catch(() => {}) }
  useEffect(loadRl, [])
  const [pageFor, setPageFor] = useState<TodoRow | null>(null)
  const nameLaw = (l: { text: string; title: string | null }) => (l.title || l.text).replace(/\s+/g, ' ').trim().slice(0, 70)
  const ruleLinkPatch = async (body: Record<string, unknown>): Promise<string | null> => {
    const r = await fetch('/api/rule-links', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    if (!r || !r.ok) { const j = await r?.json().catch(() => null); return (j as { error?: string } | null)?.error ?? 'Could not save.' }
    return null
  }
  const lawPageOf = (r: TodoRow) => (r.law ? rl?.pages?.[r.law.id] ?? pageOfLaw(String(lf(r).category ?? ''), String(lf(r).subcategory ?? '')) ?? 'Team' : '')
  const isRuleLaw = (r: TodoRow) => ['standing', 'app'].includes(String(lf(r).law_type))
  const [busyAll, setBusyAll] = useState(false)
  const [form, setForm] = useState<{ title: string; fields: FField[]; onSave: (v: Record<string, FVal>, changed: string[]) => Promise<string | null> } | null>(null)
  const [leaveFor, setLeaveFor] = useState<TodoRow | null>(null)
  const [rulesFor, setRulesFor] = useState<TodoRow | null>(null)
  const [typeFor, setTypeFor] = useState<{ row: TodoRow; to: 'recurring' | 'target'; measure: string; n: string } | null>(null)
  const [voiceFor, setVoiceFor] = useState<TodoRow | null>(null)
  const [stockSheet, setStockSheet] = useState<{ row: TodoRow; op: string; n: string } | null>(null)
  const [ov, setOv] = useState<Record<string, unknown>>({})   // what was just saved, shown at once
  const fixPatch = async (body: Record<string, unknown>): Promise<string | null> => {
    const r = await fetch('/api/fix-howto', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    if (!r || !r.ok) { const j = await r?.json().catch(() => null); return (j as { error?: string } | null)?.error ?? 'Could not save.' }
    onChanged(); return null
  }
  const lawPatch = async (body: Record<string, unknown>): Promise<string | null> => {
    const r = await fetch('/api/law-fields', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    if (!r || !r.ok) { const j = await r?.json().catch(() => null); return (j as { error?: string } | null)?.error ?? 'Could not save.' }
    onChanged(); return null
  }
  const lawCell = (r: TodoRow, kind: 'text' | 'number' | 'select', value: string, shown: string, save: (v: string) => Promise<string | null>, options?: [string, string][]) => (r.law ? (canEdit ? <EditCell kind={kind} value={value} shown={shown} options={options} save={save} /> : <span className="truncate text-[10px] text-gray-700">{shown}</span>) : <span className="text-gray-300">—</span>)
  const lf = (r: TodoRow) => (r.law ?? {}) as unknown as Record<string, unknown>
  const isRec = (r: TodoRow) => lf(r).law_type === 'recurring'
  const lawTick = (r: TodoRow, key: string, val: boolean) => (r.law ? (canEdit ? <input type="checkbox" checked={(ov[r.key + key] as boolean | undefined) ?? val} onChange={async e => { const v = e.target.checked; const err = await lawPatch({ id: r.law!.id, [key]: key === 'audience' ? (v ? 'managers' : 'staff') : v }); if (err) window.alert(err); else setOv(o => ({ ...o, [r.key + key]: v })) }} onClick={e => e.stopPropagation()} className="h-4 w-4" /> : <span className="text-[11px]">{val ? '✓' : '–'}</span>) : <span className="text-gray-300">—</span>)
  const lawBtn = (r: TodoRow, shown: string, go: () => void) => (r.law ? (canEdit ? <button type="button" onClick={e => { e.stopPropagation(); go() }} className="block w-full truncate rounded px-0.5 text-left text-[10px] text-gray-800 underline decoration-dotted decoration-gray-300 underline-offset-2">{shown}</button> : <span className="truncate text-[10px] text-gray-700">{shown}</span>) : <span className="text-gray-300">—</span>)
  // What a Leaves out or Includes setting says, in words, so the cell shows it without opening the sheet (22 Dec 2026).
  const exWords = (v: { types?: string[]; gmc?: string[]; groups?: string[]; items?: number[]; stock?: { op: string; n: number } | null; only?: string[]; every?: string[]; rules?: ColRule[]; rulesJoin?: 'all' | 'any'; rulesMode?: 'out' | 'only' } | null | undefined, colLabel: (k: string) => string): string => {
    if (!v) return ''
    const op = ({ lt: '<', lte: '≤', eq: '=', gte: '≥', gt: '>' } as Record<string, string>)
    const pre = (d: string) => (v.only?.includes(d) ? 'only ' : '')
    const parts = [
      v.types?.length ? `${pre('types')}type ${v.types.join(', ')}` : '', v.gmc?.length ? `${pre('gmc')}pack ${v.gmc.join(', ')}` : '', v.groups?.length ? `${pre('groups')}group ${v.groups.join(', ')}` : '',
      v.every?.length ? `${pre('every')}count every ${v.every.map(k => EVERY_OPTIONS.find(o => o[0] === k)?.[1] ?? k).join(', ')}` : '',
      v.stock ? `${pre('stock')}stock ${op[v.stock.op] ?? v.stock.op} ${v.stock.n}` : '', v.items?.length ? `${pre('items')}${v.items.length} item${v.items.length === 1 ? '' : 's'}` : '',
      v.rules?.length ? `${v.rulesMode === 'only' ? 'only ' : ''}${v.rules.map(r => `${colLabel(r.col)} ${[...NUM_OPS, ...TEXT_OPS].find(o => o[0] === r.op)?.[1] ?? r.op}${r.op === 'empty' || r.op === 'filled' ? '' : ' ' + r.v}`).join(v.rulesJoin === 'any' ? ' or ' : ' and ')}` : '',
    ].filter(Boolean)
    return parts.join('; ')
  }
  const sumBtn = (txt: string, go: () => void) => (canEdit ? <button type="button" onClick={e => { e.stopPropagation(); go() }} title={txt} className="!min-h-0 !min-w-0 line-clamp-2 max-h-[20px] w-full overflow-hidden whitespace-normal break-words rounded px-0.5 text-left text-[9px] leading-[10px] text-gray-800 underline decoration-dotted decoration-gray-300 underline-offset-2">{txt}</button> : <span title={txt} className="line-clamp-2 max-h-[20px] overflow-hidden whitespace-normal break-words text-[9px] leading-[10px] text-gray-700">{txt}</span>)
  const cuPatch = async (body: Record<string, unknown>): Promise<string | null> => {
    const r = await fetch('/api/catchup', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    if (!r || !r.ok) { const j = await r?.json().catch(() => null); return (j as { error?: string } | null)?.error ?? 'Could not save.' }
    loadCu(); return null
  }
  const tick = (r: TodoRow, k: string, val: boolean, bodyKey: string) => (r.fe ? (canEdit ? <input type="checkbox" checked={(ov[r.key + k] as boolean | undefined) ?? val} onChange={async e => { const v = e.target.checked; const err = await fixPatch({ key: r.fe!.textKey, [bodyKey]: v }); if (err) window.alert(err); else setOv(o => ({ ...o, [r.key + k]: v })) }} onClick={e => e.stopPropagation()} className="h-4 w-4" /> : <span className="text-[11px]">{val ? '✓' : '–'}</span>) : <span className="text-gray-300">—</span>)
  const pick = (r: TodoRow, title: string, options: [string, string][], picked: string[], summary: string, save: (v: string[]) => Promise<string | null>) => (!r.fe ? <span className="text-gray-300">—</span> : canEdit ? <button type="button" onClick={e => { e.stopPropagation(); setSheet({ title: `${r.title}: ${title}`, options, picked, save }) }} className="block w-full truncate rounded px-0.5 text-left text-[10px] text-gray-800 underline decoration-dotted decoration-gray-300 underline-offset-2">{summary}</button> : <span className="text-[10px] text-gray-700">{summary}</span>)
  const exSave = (r: TodoRow, key: 'types' | 'gmc' | 'groups') => async (vals: string[]) => { const cur = r.fe!.exclude?.value ?? {}; return fixPatch({ key: r.fe!.textKey, exclude: { ...cur, [key]: vals } }) }
  const done = (r: TodoRow) => r.n === 0
  const mine = (r: TodoRow) => !!r.colId && !!COLUMN_FIXES[r.colId]   // a row whose settings are kept per column
  const isFix = (r: TodoRow) => r.kind === 'fix' && mine(r) && COLUMN_FIXES[r.colId as string].chip === r.chipKey
  const isChk = (r: TodoRow) => r.kind === 'check' && mine(r) && !!COLUMN_FIXES[r.colId as string].confirm
  const conf = (r: TodoRow) => (r.colId ? cfg?.confirm?.[r.colId] : undefined)
  const onOf = (r: TodoRow) => { const f = COLUMN_FIXES[r.colId as string]; return !cfg || !f ? true : f.generic ? cfg.on.includes(f.chip) : !cfg.off.includes(f.chip) }
  const dash = <span className="text-gray-300">—</span>
  const KIND: Record<TodoRow['kind'], string> = { fix: 'Fix', check: 'Check', task: 'Task', rule: 'Rule', app: 'App', prop: 'Task' }
  const cols: Record<string, EngineCol<TodoRow>> = {
    who: { label: 'Staff', w: 34, align: 'left', render: r => (canEdit && isFix(r) ? <EditCell kind="select" value={r.pos[0] ?? ''} shown={(ov[r.key + 'who'] as string | undefined) ?? (staffIni(r.who) || '—')} options={[['', 'Nobody'], ...POSITIONS]} save={async v => { const err = await patch({ col: r.colId, who: v ? [v] : [] }); if (!err) setOv(o => ({ ...o, [r.key + 'who']: v ? POS_SHORT[v] ?? v : '—' })); return err }} /> : canEdit && r.kind === 'task' && isRec(r) ? lawCell(r, 'select', String(lf(r).assignment ?? ''), staffIni(r.who) || '—', v => lawPatch({ id: r.law!.id, assignment: v }), ASSIGNMENTS.map(a => [a.key, a.label] as [string, string])) : <span title={r.who} className={`truncate text-[10px] font-extrabold ${done(r) ? 'text-gray-400 line-through' : 'text-indigo-700'}`}>{staffIni(r.who) || '—'}</span>) },
    pts: { label: 'Pts', w: 24, render: r => (canEdit && isFix(r) && r.law ? <EditCell kind="number" value={String(r.pts ?? 0)} shown={String(r.pts ?? 0)} save={v => patch({ col: r.colId, points: Number(v) })} /> : canEdit && r.law && r.viol.length ? lawCell(r, 'number', String(r.viol[0].points), String(r.pts ?? r.viol[0].points), v => lawPatch({ id: r.law!.id, line: { i: 0, points: Number(v) } })) : r.pts ? <span className="text-[11px] font-bold text-red-700">{r.pts}</span> : dash) },
    open: { label: 'Open', w: 32, render: r => (r.n == null ? dash : <span className={`inline-block h-4 w-8 rounded-full text-center text-[10px] font-bold leading-4 ${r.n === 0 ? 'bg-gray-100 text-gray-400' : r.kind === 'check' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{r.n > 999 ? '999+' : r.n}</span>) },
    kind: { label: 'Kind', w: 38, align: 'left', render: r => r.key.startsWith('g:') ? null : <span className={`rounded px-1 text-[9px] font-extrabold uppercase ${r.kind === 'check' ? 'bg-sky-100 text-sky-800' : r.kind === 'rule' ? 'bg-blue-100 text-blue-800' : r.kind === 'task' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>{KIND[r.kind]}</span> },
    when: { label: 'Done', w: 34, render: r => <span className="text-[10px] text-gray-700">{r.when || '—'}</span> },
    p_vendor: { label: 'Vendor or repairer', w: 110, align: 'left', render: () => dash },   // property tasks only: the cells are drawn in the wrapper below
    p_after: { label: 'When done', w: 90, align: 'left', render: () => dash },
    p_back: { label: 'Bring back on', w: 90, align: 'left', render: () => dash },
    w_title: { label: 'Short name', w: 110, align: 'left', render: r => lawCell(r, 'text', r.law?.title ?? '', r.law?.title || '—', v => lawPatch({ id: r.law!.id, title: v })) },
    w_text: { label: 'Wording', w: 280, align: 'left', render: r => lawCell(r, 'text', r.law?.text ?? '', (r.law?.text ?? '').replace(/\s+/g, ' ').slice(0, 120) || '—', v => lawPatch({ id: r.law!.id, text: v })) },
    vwhat: { label: 'What breaks it (line 1)', w: 250, align: 'left', render: r => lawCell(r, 'text', r.viol[0]?.text ?? '', r.viol.length ? `${r.viol[0].text}${r.viol.length > 1 ? `  +${r.viol.length - 1}` : ''}` : '—', v => lawPatch({ id: r.law!.id, line: { i: 0, text: v } })) },
    vp1: { label: 'Pts (line 1)', w: 60, render: r => (r.viol.length ? lawCell(r, 'number', String(r.viol[0].points), String(r.viol[0].points), v => lawPatch({ id: r.law!.id, line: { i: 0, points: Number(v) } })) : <span className="text-gray-300">—</span>) },
    vby: { label: 'Found by', w: 64, align: 'left', render: r => (r.viol.length ? lawCell(r, 'select', r.viol[0].by === 'app' ? 'app' : 'manager', r.viol[0].by === 'app' ? 'App' : 'Manager', v => lawPatch({ id: r.law!.id, line: { i: 0, by: v } }), [['app', 'The app'], ['manager', 'A manager']]) : <span className="text-gray-300">—</span>) },
    vn: { label: 'Lines', w: 34, render: r => <span className="text-[10px] text-gray-700" title="More lines are edited on the card">{r.viol.length || '—'}</span> },
    vmax: { label: 'Max', w: 30, render: r => (r.viol.length ? <span className="text-[10px] font-bold text-red-700">{r.viol.reduce((m, v) => Math.max(m, v.points), 0)}</span> : dash) },
    vdis: { label: 'Dismissal', w: 66, render: r => (r.viol.length && r.law ? (canEdit ? <input type="checkbox" checked={!!r.viol[0].dismissal} onChange={async e => { const err = await lawPatch({ id: r.law!.id, line: { i: 0, dismissal: e.target.checked } }); if (err) window.alert(err) }} onClick={e => e.stopPropagation()} aria-label={`${r.title}: instant dismissal`} className="h-4 w-4" /> : <span className="text-[10px] font-extrabold text-red-700">{r.viol.some(v => v.dismissal) ? 'YES' : '–'}</span>) : dash) },
    how: { label: 'How to fix it', w: 260, align: 'left', render: r => <span className="truncate text-[10px] text-gray-600" title={r.how}>{r.how || '—'}</span> },
    facts: { label: 'Points and clock-in', w: 200, align: 'left', render: r => <span className="truncate text-[10px] font-semibold text-red-700" title={r.facts}>{r.facts || '—'}</span> },
    r_how: { label: 'How to fix it', w: 250, align: 'left', render: r => (r.fe ? (canEdit ? <EditCell kind="text" value={r.fe.howText ?? ''} shown={r.fe.howText || r.fe.fallback || '—'} save={async v => { const err = await fixPatch({ key: r.fe!.textKey, text: v }); return err } } /> : <span className="truncate text-[10px] text-gray-600">{r.fe.howText || r.fe.fallback || '—'}</span>) : <span className="truncate text-[10px] text-gray-600" title={r.how}>{r.how || '—'}</span>) },
    r_chk: { label: 'Check', w: 36, render: r => tick(r, ':chk', r.fe?.isCheck ?? false, 'check') },
    r_mgr: { label: 'Mgrs only', w: 46, render: r => (r.fe ? tick(r, ':mgr', r.fe.managersOnly ?? false, 'managersOnly') : lawTick(r, 'audience', lf(r).audience === 'managers')) },
    r_names: { label: 'Names', w: 40, render: r => tick(r, ':names', r.fe?.showNames ?? false, 'showNames') },
    x_type: { label: 'Leaves out: type', w: 86, align: 'left', render: r => pick(r, 'leaves out these types', (r.fe?.exclude?.options.types ?? []).map(x => [x, x] as [string, string]), r.fe?.exclude?.value.types ?? [], (r.fe?.exclude?.value.types ?? []).join(', ') || '—', exSave(r, 'types')) },
    x_pack: { label: 'Leaves out: pack kind', w: 100, align: 'left', render: r => pick(r, 'leaves out these pack kinds', (r.fe?.exclude?.options.gmc ?? []).map(x => [x, x] as [string, string]), r.fe?.exclude?.value.gmc ?? [], (r.fe?.exclude?.value.gmc ?? []).join(', ') || '—', exSave(r, 'gmc')) },
    x_group: { label: 'Leaves out: group', w: 100, align: 'left', render: r => pick(r, 'leaves out these groups', (r.fe?.exclude?.options.groups ?? []).map(x => [x, x] as [string, string]), r.fe?.exclude?.value.groups ?? [], (r.fe?.exclude?.value.groups ?? []).join(', ') || '—', exSave(r, 'groups')) },
    x_stock: { label: 'Leaves out: stock', w: 80, align: 'left', render: r => { const st = r.fe?.exclude?.value.stock; const txt = st ? `${({ lt: '<', lte: '≤', eq: '=', gte: '≥', gt: '>' } as Record<string, string>)[st.op] ?? st.op} ${st.n}` : '—'; return !r.fe?.exclude ? <span className="text-gray-300">—</span> : canEdit ? <button type="button" onClick={e => { e.stopPropagation(); setStockSheet({ row: r, op: st?.op ?? 'lte', n: String(st?.n ?? 0) }) }} className="block w-full truncate rounded px-0.5 text-left text-[10px] text-gray-800 underline decoration-dotted decoration-gray-300 underline-offset-2">{txt}</button> : <span className="text-[10px] text-gray-700">{txt}</span> } },
    c_shown: { label: 'Columns shown', w: 120, align: 'left', render: r => pick(r, 'columns shown on its rows', (r.fe?.cols ?? []).map(c => [c.key, c.label] as [string, string]), (r.fe?.cols ?? []).filter(c => c.on).map(c => c.key), (r.fe?.cols ?? []).filter(c => c.on).map(c => c.label).join(', ') || 'default', async v => fixPatch({ key: r.fe!.textKey, cols: v.length ? v : null })) },
    d_time: { label: 'Time', w: 70, align: 'left', render: r => (r.law && cu.deadlines[String(r.law.id)]?.date ? (canEdit ? <EditCell kind="time" value={cu.deadlines[String(r.law.id)]?.time ?? ''} shown={cu.deadlines[String(r.law.id)]?.time ?? 'end of day'} save={v => cuPatch({ deadline: { lawId: r.law!.id, date: cu.deadlines[String(r.law!.id)]?.date, time: v, after: cu.deadlines[String(r.law!.id)]?.after ?? 'none' } })} /> : <span className="text-[10px] text-gray-700">{cu.deadlines[String(r.law.id)]?.time ?? 'end of day'}</span>) : <span className="text-gray-300">—</span>) },
    d_date: { label: 'Deadline date', w: 92, align: 'left', render: r => (r.law ? (canEdit ? <EditCell kind="date" value={cu.deadlines[String(r.law.id)]?.date ?? ''} shown={cu.deadlines[String(r.law.id)]?.date ?? '—'} save={v => cuPatch({ deadline: { lawId: r.law!.id, date: v, after: cu.deadlines[String(r.law!.id)]?.after ?? 'none' } })} /> : <span className="text-[10px] text-gray-700">{cu.deadlines[String(r.law.id)]?.date ?? '—'}</span>) : <span className="text-gray-300">—</span>) },
    d_after: { label: 'After it', w: 70, align: 'left', render: r => (r.law && cu.deadlines[String(r.law.id)]?.date ? (canEdit ? <EditCell kind="select" value={cu.deadlines[String(r.law.id)]?.after ?? 'none'} shown={({ none: 'nothing', late: 'late', lock: 'lock' } as Record<string, string>)[cu.deadlines[String(r.law.id)]?.after ?? 'none'] ?? 'nothing'} options={[['none', 'Nothing'], ['late', 'Marked late'], ['lock', 'Locks the clock-in']]} save={v => cuPatch({ deadline: { lawId: r.law!.id, date: cu.deadlines[String(r.law!.id)]?.date, after: v } })} /> : <span className="text-[10px] text-gray-700">{cu.deadlines[String(r.law.id)]?.after ?? 'none'}</span>) : <span className="text-gray-300">—</span>) },
    d_gate: { label: 'Clock-in', w: 84, align: 'left', render: r => (r.law ? (canEdit ? <EditCell kind="select" value={cu.gates[String(r.law.id)] ?? 'none'} shown={({ none: 'nothing', missed: 'locks if missed', before: 'before clock-in' } as Record<string, string>)[cu.gates[String(r.law.id)] ?? 'none'] ?? 'nothing'} options={[['none', 'Nothing happens'], ['missed', 'Missed: no clock-in until done'], ['before', 'Must be done before clocking in']]} save={v => cuPatch({ gate: { lawId: r.law!.id, mode: v } })} /> : <span className="text-[10px] text-gray-700">{cu.gates[String(r.law.id)] ?? 'none'}</span>) : <span className="text-gray-300">—</span>) },
    k_type: { label: 'Type', w: 70, align: 'left', render: r => (r.law && (lf(r).law_type === 'recurring' || lf(r).law_type === 'target') ? lawBtn(r, lf(r).law_type === 'target' ? `Weekly ${lf(r).target_n ?? ''}`.trim() : 'Schedule', () => setTypeFor({ row: r, to: lf(r).law_type === 'target' ? 'target' : 'recurring', measure: String(lf(r).target_measure ?? 'counts'), n: String(lf(r).target_n ?? '') })) : dash) },
    k_page: { label: 'Page', w: 80, align: 'left', render: r => (r.chipKey && (r.kind === 'fix' || r.kind === 'check') ? <span title="A fix belongs to the page that shows its rows" className="block truncate text-[10px] text-gray-700">{pageName ?? 'Live'}</span> : r.law && rl ? lawBtn(r, lawPageOf(r), () => setPageFor(r)) : dash) },
    k_link: { label: 'Keeps', w: 150, align: 'left', render: r => {
      if (!r.law || !rl) return dash
      const rule = isRuleLaw(r), id = r.law.id
      const mine = rule ? rl.links.filter(l => l.rule === id).map(l => rl.tasks.find(t => t.id === l.task)).filter(Boolean) : rl.links.filter(l => l.task === id).map(l => rl.rules.find(x => x.id === l.rule)).filter(Boolean)
      const txt = mine.length ? mine.map(x => nameLaw(x as { text: string; title: string | null })).join(' · ') : '—'
      if (!rule && !['recurring', 'target', 'flag'].includes(String(lf(r).law_type))) return dash
      return lawBtn(r, txt, () => setSheet({ title: `${r.title}: ${rule ? 'tasks that keep this rule' : 'rule this task keeps'}`, options: (rule ? rl.tasks : rl.rules).map(x => [String(x.id), nameLaw(x)] as [string, string]), picked: mine.map(x => String((x as { id: number }).id)), save: async v => {
        const cur = new Set(mine.map(x => String((x as { id: number }).id)))
        for (const o of v.filter(x => !cur.has(x))) { const err = await ruleLinkPatch(rule ? { rule: id, task: Number(o), action: 'add' } : { rule: Number(o), task: id, action: 'add' }); if (err) return err }
        for (const o of Array.from(cur).filter(x => !v.includes(x))) { const err = await ruleLinkPatch(rule ? { rule: id, task: Number(o), action: 'remove' } : { rule: Number(o), task: id, action: 'remove' }); if (err) return err }
        loadRl(); onChanged(); return null
      } }))
    } },
    k_cat: { label: 'Category', w: 120, align: 'left', render: r => lawCell(r, 'select', String(lf(r).category ?? ''), String(lf(r).category ?? '—'), v => lawPatch({ id: r.law!.id, category: v }), LAW_CATEGORIES.map(c => [c.key, c.key] as [string, string])) },
    k_sub: { label: 'Subcategory', w: 100, align: 'left', render: r => lawCell(r, 'text', String(lf(r).subcategory ?? ''), String(lf(r).subcategory || '—'), v => lawPatch({ id: r.law!.id, subcategory: v })) },
    k_aud: { label: 'Managers only', w: 56, render: r => lawTick(r, 'audience', lf(r).audience === 'managers') },
    sc_freq: { label: 'How often', w: 66, align: 'left', render: r => (isRec(r) ? lawCell(r, 'select', String(lf(r).frequency ?? 'daily'), String(lf(r).frequency || '—'), v => lawPatch({ id: r.law!.id, frequency: v }), [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']]) : dash) },
    sc_days: { label: 'Days', w: 90, align: 'left', render: r => (isRec(r) ? lawBtn(r, String(lf(r).days || 'every day'), () => setSheet({ title: `${r.title}: days`, options: DAY_CODES.map(d => [d, d.toUpperCase()] as [string, string]), picked: String(lf(r).days ?? '').split(',').filter(Boolean), save: v => lawPatch({ id: r.law!.id, days: v }) })) : dash) },
    sc_time: { label: 'Time', w: 52, render: r => (isRec(r) ? lawCell(r, 'text', String(lf(r).law_time ?? ''), String(lf(r).law_time ?? '—').slice(0, 5), v => lawPatch({ id: r.law!.id, law_time: v })) : dash) },
    sc_mins: { label: 'Minutes', w: 56, render: r => (isRec(r) ? lawCell(r, 'number', String(lf(r).minutes ?? ''), String(lf(r).minutes ?? '—'), v => lawPatch({ id: r.law!.id, minutes: Number(v) })) : dash) },
    sc_mday: { label: 'Day of month', w: 60, render: r => (isRec(r) && lf(r).frequency === 'monthly' ? lawCell(r, 'number', String(lf(r).month_day ?? ''), String(lf(r).month_day ?? '—'), v => lawPatch({ id: r.law!.id, month_day: Number(v) })) : dash) },
    sc_proof: { label: 'Proof', w: 74, align: 'left', render: r => (isRec(r) ? lawCell(r, 'select', String(lf(r).proof ?? 'tick'), String(lf(r).proof ?? 'tick'), v => lawPatch({ id: r.law!.id, proof: v }), [['tick', 'A tick'], ['photo', 'A photo'], ['question', 'A question'], ['persons', 'Persons'], ['daily_counts', 'Daily counts']]) : dash) },
    sc_conf: { label: 'Needs confirm', w: 56, render: r => (isRec(r) ? lawTick(r, 'needs_confirm', !!lf(r).needs_confirm) : dash) },
    sc_assign: { label: 'Assigned to', w: 110, align: 'left', render: r => (isRec(r) ? lawCell(r, 'select', String(lf(r).assignment ?? ''), (lf(r).assignment ? assignmentLabel(String(lf(r).assignment)) : '—'), v => lawPatch({ id: r.law!.id, assignment: v }), ASSIGNMENTS.map(a => [a.key, a.label] as [string, string])) : dash) },
    m_dos: { label: 'Do', w: 200, align: 'left', render: r => lawCell(r, 'text', String(lf(r).dos ?? ''), String(lf(r).dos || '—').replace(/\s+/g, ' '), v => lawPatch({ id: r.law!.id, dos: v })) },
    m_donts: { label: 'Do not', w: 200, align: 'left', render: r => lawCell(r, 'text', String(lf(r).donts ?? ''), String(lf(r).donts || '—').replace(/\s+/g, ' '), v => lawPatch({ id: r.law!.id, donts: v })) },
    m_notv: { label: 'Not a violation', w: 200, align: 'left', render: r => lawCell(r, 'text', String(lf(r).not_violation ?? ''), String(lf(r).not_violation || '—'), v => lawPatch({ id: r.law!.id, not_violation: v })) },
    m_perday: { label: 'Fix per day', w: 56, render: r => (lf(r).law_type === 'flag' ? lawCell(r, 'number', String(lf(r).flag_per_day ?? ''), String(lf(r).flag_per_day ?? '—'), v => lawPatch({ id: r.law!.id, flag_per_day: Number(v) })) : dash) },
    m_perweek: { label: 'Fix per week', w: 56, render: r => (lf(r).law_type === 'flag' ? lawCell(r, 'number', String(lf(r).flag_per_week ?? ''), String(lf(r).flag_per_week ?? '—'), v => lawPatch({ id: r.law!.id, flag_per_week: Number(v) })) : dash) },
    m_tgt: { label: 'Weekly number', w: 62, render: r => (lf(r).law_type === 'target' ? lawCell(r, 'number', String(lf(r).target_n ?? ''), String(lf(r).target_n ?? '—'), v => lawPatch({ id: r.law!.id, target_n: Number(v) })) : lf(r).law_type === 'flag' ? lawCell(r, 'number', String(lf(r).flag_per_week ?? ''), String(lf(r).flag_per_week ?? '—'), v => lawPatch({ id: r.law!.id, flag_per_week: Number(v) })) : dash) },
    m_scale: { label: 'Scale to days', w: 56, render: r => (lf(r).law_type === 'target' ? lawTick(r, 'target_scale', lf(r).target_scale !== false) : dash) },
    v_lines: { label: 'All lines', w: 70, align: 'left', render: r => lawBtn(r, r.viol.length > 1 ? `${r.viol.length} lines ✎` : 'Edit ✎', () => setLinesFor(r)) },
    v_rem: { label: 'Reminder', w: 78, align: 'left', render: r => lawBtn(r, ({ none: 'none', login: 'at login', first_sale: 'first sale', time: 'at a time' } as Record<string, string>)[String(lf(r).reminder ?? 'none')] ?? 'none', () => setRemFor(r)) },
    r_voice: { label: 'Voice', w: 50, align: 'left', render: r => (r.fe && renderVoice ? (canEdit ? <button type="button" onClick={e => { e.stopPropagation(); setVoiceFor(r) }} className="block w-full truncate rounded px-0.5 text-left text-[10px] text-gray-800 underline decoration-dotted decoration-gray-300 underline-offset-2">🎙 note</button> : dash) : dash) },
    x_items: { label: 'Leaves out: items', w: 78, align: 'left', render: r => pick(r, 'leaves out these items', (r.fe?.exclude?.options.items ?? []).map(i => [String(i.id), i.name] as [string, string]), (r.fe?.exclude?.value.items ?? []).map(String), `${r.fe?.exclude?.value.items?.length || '—'}`, async v => { const cur = r.fe!.exclude?.value ?? {}; return fixPatch({ key: r.fe!.textKey, exclude: { ...cur, items: v.map(Number).filter(Number.isInteger) } }) }) },
    // ---- The lean set (18 Dec 2026): each cell below stands for several settings; tapping it opens one sheet.
    brk: { label: 'Breaks it', w: 190, align: 'left', render: r => (r.law ? lawBtn(r, r.viol.length ? `${r.viol[0].text}${r.viol.length > 1 ? `  +${r.viol.length - 1}` : ''} (${r.viol.reduce((m, v) => Math.max(m, v.points), 0)} pt)` : 'add a line', () => setLinesFor(r)) : dash) },
    notes: { label: 'Notes', w: 76, align: 'left', render: r => {
      if (!r.fe && !r.law) return dash
      const how = r.fe ? (r.fe.howText ?? '') : '', dos = String(lf(r).dos ?? ''), donts = String(lf(r).donts ?? ''), notv = String(lf(r).not_violation ?? '')
      const n = [how, dos, donts, notv].filter(x => x.trim()).length
      return sumBtn(n ? `${n} note${n === 1 ? '' : 's'}` : 'add notes', () => setForm({ title: `${r.title}: notes`, fields: [
        ...(r.fe ? [{ key: 'how', label: 'How to fix it', kind: 'area' as const, value: how, hint: r.fe.fallback ? `Shown if empty: ${r.fe.fallback}` : undefined }] : []),
        ...(r.law ? [{ key: 'dos', label: 'Do', kind: 'area' as const, value: dos }, { key: 'donts', label: 'Do not', kind: 'area' as const, value: donts }, { key: 'not_violation', label: 'Not a violation', kind: 'area' as const, value: notv }] : []),
      ], onSave: async (v, ch) => {
        if (ch.includes('how') && r.fe) { const err = await fixPatch({ key: r.fe.textKey, text: String(v.how ?? '') }); if (err) return err }
        const lb: Record<string, unknown> = {}; for (const k of ['dos', 'donts', 'not_violation']) if (ch.includes(k)) lb[k] = String(v[k] ?? '')
        if (r.law && Object.keys(lb).length) { const err = await lawPatch({ id: r.law.id, ...lb }); if (err) return err }
        return null
      } }))
    } },
    sw: { label: 'Switch', w: 96, align: 'left', render: r => {
      const chk = isChk(r) && !!conf(r)
      if (!isFix(r) && !chk) return dash
      const c = conf(r), isOn = isFix(r) ? onOf(r) : r.colId === 'ptype' ? !!c?.on : true
      return sumBtn(`${isFix(r) || r.colId === 'ptype' ? (isOn ? 'On' : 'Off') : 'Check'}${chk ? ` · ${c?.days ?? 0}d · ${c?.perDay ?? 0}/day` : ''}`, () => setForm({ title: `${r.title}: switch`, fields: [
        ...(isFix(r) || r.colId === 'ptype' ? [{ key: 'on', label: 'On', kind: 'tick' as const, value: isOn, hint: 'Off: the app stops looking for this problem.' }] : []),
        ...(chk ? [{ key: 'days', label: 'A confirmation lasts (days)', kind: 'number' as const, value: String(c?.days ?? 0), hint: '0 = never comes back.' }, { key: 'per', label: 'Most items shown a day', kind: 'number' as const, value: String(c?.perDay ?? 0), hint: '0 = no limit.' }] : []),
      ], onSave: async (v, ch) => {
        if (isFix(r)) { if (ch.includes('on')) { const err = await patch({ col: r.colId, on: !!v.on }); if (err) return err } }
        else if (chk) { const next = { ...c, on: ch.includes('on') ? !!v.on : !!c?.on, days: Number(v.days ?? c?.days ?? 0), perDay: Number(v.per ?? c?.perDay ?? 0) }; const err = await patch({ col: r.colId, confirm: next }); if (err) return err }
        return null
      } }))
    } },
    opts: { label: 'Options', w: 96, align: 'left', render: r => {
      if (!r.fe && !r.law) return dash
      const mgr = r.fe ? !!r.fe.managersOnly : lf(r).audience === 'managers', parts = [r.fe?.isCheck ? 'Check' : '', mgr ? 'Mgrs only' : '', r.fe?.showNames ? 'Names' : '', r.fe?.colsNone ? 'no extra cols' : (r.fe?.cols ?? []).filter(c => c.on).length && r.fe?.cols.some(c => !c.on) ? `cols: ${(r.fe?.cols ?? []).filter(c => c.on).slice(0, 3).map(c => c.label).join(', ')}${(r.fe?.cols ?? []).filter(c => c.on).length > 3 ? '…' : ''}` : '', remWords(r)].filter(Boolean)
      return sumBtn(parts.join(' · ') || 'default', () => setForm({ title: `${r.title}: options`, fields: [
        ...(r.fe ? [{ key: 'check', label: 'A check, not a fault', kind: 'tick' as const, value: !!r.fe.isCheck, hint: 'The manager looks, then confirms fine.' }] : []),
        { key: 'mgr', label: 'Only managers see it', kind: 'tick' as const, value: mgr, hint: 'Staff do not see it in the To do list.' },
        ...(r.fe ? [{ key: 'names', label: 'Show the people on the label', kind: 'tick' as const, value: !!r.fe.showNames }, { key: 'colsnone', label: 'Show no extra columns', kind: 'tick' as const, value: !!r.fe.colsNone, hint: 'Just the item, nothing beside it.' }, { key: 'cols', label: 'Or choose the columns its rows show', kind: 'multi' as const, value: r.fe.cols.filter(c => c.on).map(c => c.key), options: r.fe.cols.map(c => [c.key, c.label] as [string, string]), hint: 'Nothing chosen and the box above empty: the standard columns.' }] : []),
        ...(r.fe && renderVoice ? [{ key: 'voice', label: 'Voice note', kind: 'button' as const, onClick: () => setVoiceFor(r) }] : []),
      ], onSave: async (v, ch) => {
        if (r.fe) {
          if (ch.includes('check')) { const err = await fixPatch({ key: r.fe.textKey, check: !!v.check }); if (err) return err }
          if (ch.includes('mgr')) { const err = await fixPatch({ key: r.fe.textKey, managersOnly: !!v.mgr }); if (err) return err }
          if (ch.includes('names')) { const err = await fixPatch({ key: r.fe.textKey, showNames: !!v.names }); if (err) return err }
          if (ch.includes('cols') || ch.includes('colsnone')) { const cs = v.cols as string[]; const err = await fixPatch({ key: r.fe.textKey, cols: v.colsnone ? ['__none__'] : cs.length ? cs : null }); if (err) return err }
        } else if (r.law && ch.includes('mgr')) { const err = await lawPatch({ id: r.law.id, audience: v.mgr ? 'managers' : 'staff' }); if (err) return err }
        return null
      } }))
    } },
    leave: { label: 'Leaves out', w: 80, align: 'left', render: r => {
      const ex = r.fe?.exclude; if (!ex) return dash
      const n = (ex.value.rules?.length ?? 0) + (ex.value.every?.length ?? 0) + (ex.value.types?.length ?? 0) + (ex.value.gmc?.length ?? 0) + (ex.value.groups?.length ?? 0) + (ex.value.items?.length ?? 0) + (ex.value.stock ? 1 : 0)
      return sumBtn(n ? `Leaves out: ${exWords(ex.value, k => ruleCols?.find(c => c.key === k)?.label ?? k)}` : 'nothing', () => setLeaveFor(r))
    } },
    mq: { label: 'If missed', w: 100, align: 'left', render: r => {
      if (!r.law) return dash
      const id = r.law.id, m = cu.missQuiz[String(id)], qn = Number(lf(r).quiz_n ?? 0)
      return sumBtn(m ? `quiz after ${m.n} in ${m.days}d · ${qn} question${qn === 1 ? '' : 's'}` : 'nothing', () => setForm({ title: `${r.title}: if it is missed`, fields: [
        { key: 'note', label: 'A task is missed, or a rule is broken, when a penalty point is given to the person for it (by the app, or logged by a manager). After that many misses within the days chosen, the person sees a quiz that covers the app until they pass it (75%).', kind: 'note' },
        { key: 'n', label: 'Quiz after this many misses or breaks', kind: 'number', value: m ? String(m.n) : '', hint: 'Empty: no quiz.' },
        { key: 'days', label: 'Within the last', kind: 'select', value: String(m?.days ?? 14), options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days'], ['60', '60 days']] },
        { key: 'quiz', label: `The quiz questions${qn ? ` (${qn} saved: writing here replaces them)` : ''}`, kind: 'area', value: '', hint: 'One question to a line: Question | option 1 | option 2 | option 3 | number of the right option | why. Up to 6 lines. Without questions the quiz cannot be enforced.' },
        ...(qn ? [{ key: 'quizClear', label: 'Remove the saved quiz', kind: 'tick' as const, value: false }] : []),
      ], onSave: async (v, ch) => {
        const text = String(v.quiz ?? '').trim()
        if (ch.includes('quiz') && text) { const err = await lawPatch({ id, quiz: text }); if (err) return err }
        else if (ch.includes('quizClear') && v.quizClear) { const err = await lawPatch({ id, quiz: '' }); if (err) return err }
        if (['n', 'days'].some(k => ch.includes(k))) {
          const n = String(v.n ?? '').trim()
          if (n !== '' && qn === 0 && !(ch.includes('quiz') && text)) return 'Write the quiz questions first: without them nothing can be enforced.'
          const err = await cuPatch({ missQuiz: { lawId: id, n: n === '' ? 0 : Number(n), days: Number(v.days) } }); if (err) return err
        }
        return null
      } }))
    } },
    fdays: { label: 'Days', w: 56, align: 'left', render: r => { const d = r.fe?.days; if (!d) return dash; return canEdit ? <EditCell kind="number" value={String(d.value)} shown={`${d.value} d`} save={async v => { const err = await fixPatch({ key: r.fe!.textKey, days: v }); return err }} /> : <span className="text-[10px] text-gray-700">{d.value} d</span> } },
    // One column for each single setting (22 Dec 2026): the owner puts them in the order he wants (Customise this page, Arrange by the columns).
    rem_when: { label: 'Remind when', w: 84, align: 'left', render: r => lawBtn(r, (() => { const t = String(lf(r).reminder ?? 'none'); return t === 'none' ? 'never' : t === 'login' ? 'at login' : t === 'first_sale' ? 'at first sale' : t === 'overdue' ? 'when overdue' : `at ${remCfg[String(r.law?.id)]?.at ?? '08:00'}` })(), () => setRemFor(r)) },
    rem_repeat: { label: 'Remind again', w: 84, align: 'left', render: r => (String(lf(r).reminder ?? 'none') === 'none' ? (r.law ? <span className="text-gray-300">—</span> : dash) : lawBtn(r, (() => { const c = remCfg[String(r.law?.id)] ?? {}, rp = c.repeat ?? (String(lf(r).reminder) === 'first_sale' ? 'midday' : 'none'); return rp === 'midday' ? `at ${c.repeatAt ?? '13:30'}` : rp === 'every' ? `every ${c.every ?? 120} min` : 'no' })(), () => setRemFor(r))) },
    rem_days: { label: 'Remind days', w: 78, align: 'left', render: r => (String(lf(r).reminder ?? 'none') === 'none' ? dash : lawBtn(r, remCfg[String(r.law?.id)]?.days?.length ? remCfg[String(r.law?.id)]!.days!.join(' ') : 'every day', () => setRemFor(r))) },
    rem_who: { label: 'Remind who', w: 78, align: 'left', render: r => (String(lf(r).reminder ?? 'none') === 'none' ? dash : lawBtn(r, remCfg[String(r.law?.id)]?.who === 'staff' ? 'staff only' : 'all it is for', () => setRemFor(r))) },
    rem_confirm: { label: 'Dismiss by', w: 70, align: 'left', render: r => (String(lf(r).reminder ?? 'none') === 'none' ? dash : lawBtn(r, ({ ok: 'tap OK', sign: 'sign' } as Record<string, string>)[remCfg[String(r.law?.id)]?.confirm ?? ''] ?? 'tick', () => setRemFor(r))) },
    rem_msg: { label: 'Reminder message', w: 150, align: 'left', render: r => (String(lf(r).reminder ?? 'none') === 'none' ? dash : lawBtn(r, remCfg[String(r.law?.id)]?.message || '—', () => setRemFor(r))) },
    t_from: { label: 'Counting from', w: 94, align: 'left', render: r => (lf(r).law_type === 'flag' && r.law ? (canEdit ? <EditCell kind="date" value={String(lf(r).flag_week_from ?? '')} shown={String(lf(r).flag_week_from ?? '—')} save={v => lawPatch({ id: r.law!.id, flag_week_from: v })} /> : <span className="text-[10px] text-gray-700">{String(lf(r).flag_week_from ?? '—')}</span>) : dash) },
    t_mode: { label: 'Rows that count', w: 84, align: 'left', render: r => (lf(r).law_type === 'flag' && r.law ? (canEdit ? <EditCell kind="select" value={lf(r).flag_week_mode === 'any' ? 'any' : 'share'} shown={lf(r).flag_week_mode === 'any' ? 'any rows' : 'shared rows'} options={[['share', 'The rows shared out to each person'], ['any', 'Any rows: the items each person worked on']]} save={v => lawPatch({ id: r.law!.id, flag_week_mode: v })} /> : <span className="text-[10px] text-gray-700">{lf(r).flag_week_mode === 'any' ? 'any rows' : 'shared rows'}</span>) : dash) },
    t_lock: { label: 'Locks clock-in', w: 60, render: r => ((lf(r).law_type === 'flag' || lf(r).law_type === 'target') && r.law ? (canEdit ? <input type="checkbox" checked={cu.laws.includes(r.law.id)} onChange={async e => { const err = await cuPatch({ lawId: r.law!.id, on: e.target.checked }); if (err) window.alert(err) }} onClick={e => e.stopPropagation()} aria-label="Locks the clock-in until caught up" className="h-4 w-4" /> : <span className="text-[11px]">{cu.laws.includes(r.law.id) ? '✓' : '–'}</span>) : dash) },
    d_within: { label: 'Within hours of clock-in', w: 84, render: r => (r.law ? (canEdit ? <EditCell kind="number" value={cu.within[String(r.law.id)] ? String(cu.within[String(r.law.id)].hours) : ''} shown={cu.within[String(r.law.id)] ? `${cu.within[String(r.law.id)].hours} h` : '—'} save={async v => { const h = Number(v); if (v !== '' && !(h > 0 && h <= 24)) return 'Write the hours as a number from 0.25 to 24.'; return cuPatch({ within: { lawId: r.law!.id, hours: v === '' ? 0 : h, block: !!cu.within[String(r.law!.id)]?.block } }) }} /> : <span className="text-[10px] text-gray-700">{cu.within[String(r.law.id)] ? `${cu.within[String(r.law.id)].hours} h` : '—'}</span>) : dash) },
    d_block: { label: 'Locks the app', w: 60, render: r => (r.law ? (canEdit ? <input type="checkbox" checked={!!cu.within[String(r.law.id)]?.block} onChange={async e => { const w = cu.within[String(r.law!.id)]; if (!w) { window.alert('Set the hours of clock-in first.'); return } const err = await cuPatch({ within: { lawId: r.law!.id, hours: w.hours, block: e.target.checked } }); if (err) window.alert(err) }} onClick={e => e.stopPropagation()} aria-label="Locks the app if not done in time" className="h-4 w-4" /> : <span className="text-[11px]">{cu.within[String(r.law.id)]?.block ? '✓' : '–'}</span>) : dash) },
    x_every: { label: 'Leaves out: count every', w: 92, align: 'left', render: r => { const ex = r.fe?.exclude; if (!ex || !ex.options.items.length) return dash; const t = (ex.value.every ?? []).map(k => EVERY_OPTIONS.find(o => o[0] === k)?.[1] ?? k).join(', ') || '—'; return canEdit ? <button type="button" onClick={e => { e.stopPropagation(); setLeaveFor(r) }} className="!min-h-0 !min-w-0 block w-full truncate rounded px-0.5 text-left text-[10px] text-gray-800 underline decoration-dotted decoration-gray-300 underline-offset-2">{t}</button> : <span className="text-[10px] text-gray-700">{t}</span> } },
    x_rules: { label: 'Leaves out: by columns', w: 150, align: 'left', render: r => { const ex = r.fe?.exclude; if (!ex) return dash; const t = ex.value.rules?.length ? exWords({ rules: ex.value.rules, rulesJoin: ex.value.rulesJoin, rulesMode: ex.value.rulesMode }, k => ruleCols?.find(c => c.key === k)?.label ?? k) : '—'; return canEdit && (ruleCols?.length ?? 0) > 0 ? <button type="button" onClick={e => { e.stopPropagation(); setRulesFor(r) }} title={t} className="!min-h-0 !min-w-0 line-clamp-2 max-h-[20px] w-full overflow-hidden whitespace-normal break-words rounded px-0.5 text-left text-[9px] leading-[10px] text-gray-800 underline decoration-dotted decoration-gray-300 underline-offset-2">{t}</button> : <span className="text-[10px] text-gray-700">{t}</span> } },
    mq_n: { label: 'Quiz after misses', w: 70, render: r => (r.law ? (canEdit ? <EditCell kind="number" value={cu.missQuiz[String(r.law.id)] ? String(cu.missQuiz[String(r.law.id)].n) : ''} shown={cu.missQuiz[String(r.law.id)] ? String(cu.missQuiz[String(r.law.id)].n) : '—'} save={async v => { const n = Number(v); if (v !== '' && Number(lf(r).quiz_n ?? 0) === 0) return 'Write the quiz questions first (the Quiz questions column).'; return cuPatch({ missQuiz: { lawId: r.law!.id, n: v === '' ? 0 : n, days: cu.missQuiz[String(r.law!.id)]?.days ?? 14 } }) }} /> : <span className="text-[10px] text-gray-700">{cu.missQuiz[String(r.law.id)]?.n ?? '—'}</span>) : dash) },
    mq_days: { label: 'Quiz window', w: 62, render: r => (r.law && cu.missQuiz[String(r.law.id)] ? (canEdit ? <EditCell kind="select" value={String(cu.missQuiz[String(r.law.id)].days)} shown={`${cu.missQuiz[String(r.law.id)].days} d`} options={[['7', '7 days'], ['14', '14 days'], ['30', '30 days'], ['60', '60 days']]} save={v => cuPatch({ missQuiz: { lawId: r.law!.id, n: cu.missQuiz[String(r.law!.id)].n, days: Number(v) } })} /> : <span className="text-[10px] text-gray-700">{cu.missQuiz[String(r.law.id)].days} d</span>) : r.law ? <span className="text-gray-300">—</span> : dash) },
    mq_quiz: { label: 'Quiz questions', w: 78, align: 'left', render: r => (r.law ? lawBtn(r, `${Number(lf(r).quiz_n ?? 0)} saved`, () => setForm({ title: `${r.title}: quiz questions`, fields: [
      { key: 'quiz', label: `The quiz questions${Number(lf(r).quiz_n ?? 0) ? ` (${lf(r).quiz_n} saved: writing here replaces them)` : ''}`, kind: 'area', value: '', hint: 'One question to a line: Question | option 1 | option 2 | option 3 | number of the right option | why. Up to 6 lines.' },
      ...(Number(lf(r).quiz_n ?? 0) ? [{ key: 'quizClear', label: 'Remove the saved quiz', kind: 'tick' as const, value: false }] : []),
    ], onSave: async (v, ch) => { const text = String(v.quiz ?? '').trim(); if (ch.includes('quiz') && text) return lawPatch({ id: r.law!.id, quiz: text }); if (ch.includes('quizClear') && v.quizClear) return lawPatch({ id: r.law!.id, quiz: '' }); return null } })) : dash) },
    incl: { label: 'Includes', w: 90, align: 'left', render: r => (isDaily(r) ? (canEdit ? sumBtn(dailyInc ? (incN(dailyInc) ? exWords(dailyInc, k => k) : 'nothing') : '…', () => { if (dailyInc) incOpen(r, dailyInc) }) : <span className="text-[10px] text-gray-700">{exWords(dailyInc, k => k)}</span>) : <span className="text-gray-300">—</span>) },
    deadline: { label: 'Deadline', w: 130, align: 'left', render: r => {
      if (!r.law) return dash
      const d = cu.deadlines[String(r.law.id)], id = r.law.id
      const wi = cu.within[String(id)]
      return sumBtn([d?.date ? `${d.date}${d.time ? ' ' + d.time : ''}${d.after && d.after !== 'none' ? ' · ' + d.after : ''}` : '', wi ? `within ${wi.hours}h of clock-in${wi.block ? ' · blocks' : ''}` : ''].filter(Boolean).join(' · ') || 'no deadline', () => setForm({ title: `${r.title}: deadline`, fields: [
        { key: 'date', label: 'Date', kind: 'date', value: d?.date ?? '', hint: 'Clear it to remove the deadline.' },
        { key: 'time', label: 'Time (empty: the end of the day)', kind: 'time', value: d?.time ?? '' },
        { key: 'after', label: 'After the deadline', kind: 'select', value: d?.after ?? 'none', options: [['none', 'Nothing happens'], ['late', 'Marked late'], ['lock', 'Locks the clock-in until it is done']] },
        { key: 'within', label: 'Or: within this many hours of clocking in (daily tasks)', kind: 'number', value: wi ? String(wi.hours) : '', hint: 'For example 2: each person must do it within 2 hours of clocking in. Empty: no such limit.' },
        { key: 'blockApp', label: 'If it is not done in time: the app is locked', kind: 'tick', value: !!wi?.block, hint: 'The person sees a full-screen cover with this task until it is done. Phone only for now: it does not stop other devices. Managers are never locked.' },
        { key: 'gate', label: 'Clock-in rule', kind: 'select', value: cu.gates[String(id)] ?? 'none', options: [['none', 'Nothing happens'], ['missed', 'Missed: no clock-in until done'], ['before', 'Must be done before clocking in']] },
        { key: 'rem', label: 'Reminder', kind: 'button', hint: ({ none: 'none', login: 'at login', first_sale: 'first sale', time: 'at a time' } as Record<string, string>)[String(lf(r).reminder ?? 'none')] ?? 'none', onClick: () => setRemFor(r) },
      ], onSave: async (v, ch) => {
        if (['date', 'time', 'after'].some(k => ch.includes(k))) {
          if (String(v.time) && !String(v.date)) return 'Set the date first: a time needs a day.'
          const err = await cuPatch({ deadline: { lawId: id, date: String(v.date ?? ''), time: String(v.time ?? ''), after: String(v.after ?? 'none') } }); if (err) return err
        }
        if (['within', 'blockApp'].some(k => ch.includes(k))) {
          const h = String(v.within ?? '').trim()
          if (h !== '' && !(Number(h) > 0 && Number(h) <= 24)) return 'Write the hours as a number from 0.25 to 24.'
          if (v.blockApp && h === '') return 'To lock the app, say within how many hours.'
          const err = await cuPatch({ within: { lawId: id, hours: h === '' ? 0 : Number(h), block: !!v.blockApp } }); if (err) return err
        }
        if (ch.includes('gate')) { const err = await cuPatch({ gate: { lawId: id, mode: String(v.gate) } }); if (err) return err }
        return null
      } }))
    } },
    sched: { label: 'Schedule', w: 120, align: 'left', render: r => {
      if (!isRec(r)) return dash
      return sumBtn([String(lf(r).frequency ?? ''), String(lf(r).days ?? '').replace(/,/g, ' '), String(lf(r).law_time ?? '').slice(0, 5), lf(r).minutes ? lf(r).minutes + 'm' : '', lf(r).proof && lf(r).proof !== 'tick' ? 'proof: ' + lf(r).proof : '', lf(r).needs_confirm ? 'confirmed by a supervisor' : ''].filter(Boolean).join(' ') || 'set it', () => setForm({ title: `${r.title}: schedule`, fields: [
        { key: 'frequency', label: 'How often', kind: 'select', value: String(lf(r).frequency ?? 'daily'), options: [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']] },
        { key: 'days', label: 'On which days', kind: 'days', value: String(lf(r).days ?? '').split(',').filter(Boolean), options: DAY_CODES.map(d => [d, d.toUpperCase()] as [string, string]), hint: 'None chosen: every day.' },
        { key: 'law_time', label: 'Time (like 08:30)', kind: 'time', value: String(lf(r).law_time ?? '').slice(0, 5) },
        { key: 'minutes', label: 'Minutes it takes', kind: 'number', value: String(lf(r).minutes ?? '') },
        { key: 'month_day', label: 'Day of the month (monthly only)', kind: 'number', value: String(lf(r).month_day ?? '') },
        { key: 'proof', label: 'Proof', kind: 'select', value: String(lf(r).proof ?? 'tick'), options: [['tick', 'A tick'], ['photo', 'A photo'], ['question', 'A question'], ['persons', 'Persons'], ['daily_counts', 'Daily counts']] },
        { key: 'needs_confirm', label: 'A supervisor must confirm it', kind: 'tick', value: !!lf(r).needs_confirm },
      ], onSave: async (v, ch) => {
        const b: Record<string, unknown> = { id: r.law!.id }
        for (const k of ch) b[k] = k === 'minutes' || k === 'month_day' ? Number(v[k]) : v[k]
        if (Object.keys(b).length > 1) { const err = await lawPatch(b); if (err) return err }
        return null
      } }))
    } },
    target: { label: 'Target', w: 110, align: 'left', render: r => {
      const t = String(lf(r).law_type ?? ''); if (!r.law || (t !== 'flag' && t !== 'target')) return dash
      const flag = t === 'flag', id = r.law.id, fkey = String(lf(r).flag_key ?? ''), readable = fixReadable(fkey), itemFix = ITEM_FIXES.includes(fkey), lockOn = cu.laws.includes(id), mode = lf(r).flag_week_mode === 'any' && itemFix ? 'any' : 'share'
      const txt = flag ? [lf(r).flag_per_week ? `${lf(r).flag_per_week}/wk${mode === 'any' ? ' any' : ''}${lf(r).flag_week_from ? ' from ' + lf(r).flag_week_from : ''}` : '', lf(r).flag_per_day ? `${lf(r).flag_per_day}/day` : '', lockOn && lf(r).flag_per_week ? 'lock' : ''].filter(Boolean).join(' · ') || 'none' : `${lf(r).target_n ?? '—'}/wk${lf(r).target_scale === false ? '' : ' · scaled'}${lockOn ? ' · lock' : ''}`
      return sumBtn(txt, () => setForm({ title: `${r.title}: target`, fields: flag ? [
        ...(readable ? [] : [{ key: 'note', label: 'The app works out the rows of this fix on the phone, so the server cannot count a weekly number or lock the clock-in for it yet. Only the manager daily number can be set.', kind: 'note' as const }]),
        ...(readable ? [
          { key: 'flag_per_week', label: 'Rows each person must clear in a week', kind: 'number' as const, value: String(lf(r).flag_per_week ?? ''), hint: 'Monday to Sunday. Empty: no weekly number.' },
          { key: 'flag_week_from', label: 'Start (counting begins on the Monday on or after this date)', kind: 'date' as const, value: String(lf(r).flag_week_from ?? ''), hint: 'Empty: from the next morning list. Before the start nothing is counted, no point is given and nobody is locked.' },
          { key: 'flag_week_mode', label: 'Which rows count', kind: 'select' as const, value: mode, options: itemFix ? [['share', 'The rows shared out to each person'], ['any', 'Any rows: each person counts the items they worked on']] as [string, string][] : [['share', 'The rows shared out to each person']] as [string, string][], hint: itemFix ? 'Shared: the rows open on the first morning are split among the people it is given to. Any: a row that is no longer open counts for each person who worked on that item this week (from the activity log).' : 'Any rows is for fixes whose rows are items (No photo, No SP, No CP, Review, Negative stock and the like). The rows of this fix are not items, so they are shared out.' },
          { key: 'lock', label: 'Lock the clock-in until they reach the number', kind: 'tick' as const, value: lockOn, hint: 'A person short of last week\'s number cannot clock in until they have done the rest (work done this week counts). Managers are never locked. The Pts (Now page) is a separate sanction.' },
        ] : []),
        ...(canEdit ? [
          { key: 'block', label: 'Locks are switched on for everyone', kind: 'tick' as const, value: cu.block, hint: 'The master switch for every clock-in lock in the shop (this one and the other tasks). Off: nobody is locked.' },
          ...(cu.locked.length ? [{ key: 'lockedNote', label: `Locked now: ${cu.locked.map(x => `${x.who.charAt(0).toUpperCase()}${x.who.slice(1)} (${x.items.map(i => `${i.left} ${i.unit} ${i.label}`).join(', ')})`).join('; ')}`, kind: 'note' as const }, ...cu.locked.map(x => ({ key: 'unlock:' + x.who, label: `Unlock ${x.who.charAt(0).toUpperCase()}${x.who.slice(1)} for this week`, kind: 'button' as const, onClick: async () => { const err = await cuPatch({ unlock: x.who }); if (err) window.alert(err); else setForm(null) } }))] : [{ key: 'lockedNote', label: 'Locked now: nobody.', kind: 'note' as const }]),
        ] : []),
        { key: 'flag_per_day', label: 'Rows the manager must clear a day', kind: 'number' as const, value: String(lf(r).flag_per_day ?? ''), hint: 'Empty: no daily number.' },
      ] : [
        { key: 'target_n', label: 'The number each week', kind: 'number', value: String(lf(r).target_n ?? '') },
        { key: 'target_scale', label: 'Lower it for days not worked', kind: 'tick', value: lf(r).target_scale !== false, hint: 'On: someone who worked half the week has half the number.' },
        { key: 'lock', label: 'Lock the clock-in until they catch up', kind: 'tick', value: lockOn, hint: 'A person short of last week\'s number cannot clock in until they have made it up (work done this week counts). Managers are never locked.' },
        ...(canEdit ? [
          { key: 'block', label: 'Locks are switched on for everyone', kind: 'tick' as const, value: cu.block, hint: 'The master switch for every clock-in lock in the shop (this one and the other tasks). Off: nobody is locked.' },
          ...(cu.locked.length ? [{ key: 'lockedNote', label: `Locked now: ${cu.locked.map(x => `${x.who.charAt(0).toUpperCase()}${x.who.slice(1)} (${x.items.map(i => `${i.left} ${i.unit} ${i.label}`).join(', ')})`).join('; ')}`, kind: 'note' as const }, ...cu.locked.map(x => ({ key: 'unlock:' + x.who, label: `Unlock ${x.who.charAt(0).toUpperCase()}${x.who.slice(1)} for this week`, kind: 'button' as const, onClick: async () => { const err = await cuPatch({ unlock: x.who }); if (err) window.alert(err); else setForm(null) } }))] : [{ key: 'lockedNote', label: 'Locked now: nobody.', kind: 'note' as const }]),
        ] : []),
      ], onSave: async (v, ch) => {
        const b: Record<string, unknown> = { id }
        for (const k of ch) { if (k === 'lock' || k === 'block') continue; b[k] = k === 'target_scale' ? !!v[k] : k === 'flag_week_mode' || k === 'flag_week_from' ? String(v[k]) : Number(v[k]) }
        if (Object.keys(b).length > 1) { const err = await lawPatch(b); if (err) return err }
        if (ch.includes('lock')) { const err = await cuPatch({ lawId: id, on: !!v.lock }); if (err) return err }
        if (ch.includes('block')) { const err = await cuPatch({ blockClockIn: !!v.block }); if (err) return err }
        return null
      } }))
    } },
    status: { label: 'Status', w: 70, align: 'left', render: r => {
      if (!r.law) return r.chipKey && onMake && canEdit && (r.kind === 'fix' || r.kind === 'check') ? <button type="button" onClick={async e => { e.stopPropagation(); const err = await onMake(r.chipKey as string); if (err) window.alert(err); else { setNote(`Made the task for ${r.title}.`); onChanged() } }} className="chip-xs !min-h-0 rounded-full bg-[#14213D] px-2 text-[10px] font-bold leading-4 text-white">Make task</button> : dash
      const draft = (r.law as unknown as { status?: string }).status === 'draft'
      return draft && canEdit ? <button type="button" onClick={async e => { e.stopPropagation(); const x = await fetch('/api/page-laws/approve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.law!.id }) }).catch(() => null); if (!x || !x.ok) window.alert('Could not approve.'); else { setNote('Approved.'); onChanged() } }} className="chip-xs !min-h-0 rounded-full bg-green-600 px-2 text-[10px] font-bold leading-4 text-white">Approve</button> : <span className={`text-[10px] font-bold ${draft ? 'text-amber-700' : 'text-green-700'}`}>{draft ? 'Draft' : 'Live'}</span>
    } },
    acts: { label: 'Actions', w: 84, align: 'left', render: r => {
      if (!r.law && canEdit && onHideFix && r.chipKey && (r.kind === 'fix' || r.kind === 'check')) return <button type="button" onClick={e => { e.stopPropagation(); if (window.confirm(`Hide "${r.title}" from this page? It leaves the list and this table. You can show it again from the Hidden bar at the bottom of this table.`)) onHideFix(r.chipKey as string) }} className="chip-xs !min-h-0 rounded-full bg-gray-100 px-2 text-[10px] font-bold leading-4 text-gray-700">Hide</button>
      if (!r.law || !canEdit) return dash
      const mgrLines = r.viol.map((v, i) => ({ v, i })).filter(x => x.v.by !== 'app')
      return <span className="flex items-center gap-1">{mgrLines.length > 0 && <button type="button" onClick={e => { e.stopPropagation(); if (mgrLines.length === 1) setLogFor({ law: r.law as FullLaw, vi: mgrLines[0].i }); else setLogPick(r) }} className="chip-xs !min-h-0 rounded-full bg-red-600 px-2 text-[10px] font-bold leading-4 text-white">Log</button>}<button type="button" onClick={async e => { e.stopPropagation(); if (!window.confirm(`Delete "${r.title}"? This cannot be undone.`)) return; const x = await fetch(`/api/page-laws/${r.law!.id}`, { method: 'DELETE' }).catch(() => null); if (!x || !x.ok) window.alert('Could not delete.'); else { setNote(`Deleted ${r.title}.`); onChanged() } }} className="chip-xs !min-h-0 rounded-full bg-red-50 px-2 text-[10px] font-bold leading-4 text-red-700">Del</button></span>
    } },
    a_make: { label: 'Make it a task', w: 84, align: 'left', render: r => (!r.law && r.chipKey && onMake && canEdit && (r.kind === 'fix' || r.kind === 'check') ? <button type="button" onClick={async e => { e.stopPropagation(); const err = await onMake(r.chipKey as string); if (err) window.alert(err); else { setNote(`Made the task for ${r.title}.`); onChanged() } }} className="chip-xs !min-h-0 rounded-full bg-[#14213D] px-2 text-[10px] font-bold leading-4 text-white">Make task</button> : dash) },
    a_log: { label: 'Log a violation', w: 84, align: 'left', render: r => { const mgrLines = r.viol.map((v, i) => ({ v, i })).filter(x => x.v.by !== 'app'); return r.law && canEdit && mgrLines.length > 0 ? <button type="button" onClick={e => { e.stopPropagation(); if (mgrLines.length === 1) setLogFor({ law: r.law as FullLaw, vi: mgrLines[0].i }); else setLogPick(r) }} className="chip-xs !min-h-0 rounded-full bg-red-600 px-2 text-[10px] font-bold leading-4 text-white">Log…</button> : dash } },
    a_ok: { label: 'Approve', w: 56, render: r => (r.law && canEdit && (r.law as unknown as { status?: string }).status === 'draft' ? <button type="button" onClick={async e => { e.stopPropagation(); const x = await fetch('/api/page-laws/approve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.law!.id }) }).catch(() => null); if (!x || !x.ok) window.alert('Could not approve.'); else { setNote('Approved.'); onChanged() } }} className="chip-xs !min-h-0 rounded-full bg-green-600 px-2 text-[10px] font-bold leading-4 text-white">Approve</button> : dash) },
    a_del: { label: 'Delete', w: 52, render: r => (r.law && canEdit ? <button type="button" onClick={async e => { e.stopPropagation(); if (!window.confirm(`Delete "${r.title}"? This cannot be undone.`)) return; const x = await fetch(`/api/page-laws/${r.law!.id}`, { method: 'DELETE' }).catch(() => null); if (!x || !x.ok) window.alert('Could not delete.'); else { setNote(`Deleted ${r.title}.`); onChanged() } }} className="chip-xs !min-h-0 rounded-full bg-red-50 px-2 text-[10px] font-bold leading-4 text-red-700">Delete</button> : dash) },
    // The settings, as columns: the owner changes a value in its cell, staff read it.
    s_on: { label: 'On', w: 30, render: r => (isFix(r) ? (canEdit ? <input type="checkbox" checked={onOf(r)} onChange={e => void patch({ col: r.colId, on: e.target.checked })} onClick={e => e.stopPropagation()} aria-label={`${r.title}: on`} className="h-4 w-4" /> : <span className="text-[11px]">{onOf(r) ? '✓' : '–'}</span>) : isChk(r) && r.colId === 'ptype' && conf(r) ? (canEdit ? <input type="checkbox" checked={!!conf(r)?.on} onChange={e => void patch({ col: r.colId, confirm: { ...conf(r), on: e.target.checked } })} onClick={e => e.stopPropagation()} aria-label={`${r.title}: on`} className="h-4 w-4" /> : <span className="text-[11px]">{conf(r)?.on ? '✓' : '–'}</span>) : dash) },
    s_staff: { label: 'Staff', w: 84, align: 'left', render: r => (isFix(r) ? (canEdit ? <EditCell kind="select" value={r.pos[0] ?? ''} shown={(ov[r.key + 'who'] as string | undefined) ?? (staffIni(r.who) || 'none')} options={[['', 'Nobody'], ...POSITIONS]} save={async v => { const err = await patch({ col: r.colId, who: v ? [v] : [] }); if (!err) setOv(o => ({ ...o, [r.key + 'who']: v ? POS_SHORT[v] ?? v : '—' })); return err }} /> : <span className="text-[10px] font-bold text-indigo-700">{staffIni(r.who) || '—'}</span>) : dash) },
    s_pts: { label: 'Pts', w: 46, render: r => (isFix(r) && r.law ? (canEdit ? <EditCell kind="number" value={String(r.pts ?? 0)} shown={String(r.pts ?? 0)} save={v => patch({ col: r.colId, points: Number(v) })} /> : <span className="text-[11px] font-bold text-red-700">{r.pts ?? 0}</span>) : dash) },
    s_days: { label: 'Lasts (d)', w: 54, render: r => (isChk(r) && conf(r) ? (canEdit ? <EditCell kind="number" value={String(conf(r)?.days ?? 0)} shown={String(conf(r)?.days ?? 0)} save={v => patch({ col: r.colId, confirm: { ...conf(r), days: Number(v) } })} /> : <span className="text-[11px]">{conf(r)?.days ?? 0}</span>) : dash) },
    s_per: { label: 'Per day', w: 54, render: r => (isChk(r) && conf(r) ? (canEdit ? <EditCell kind="number" value={String(conf(r)?.perDay ?? 0)} shown={String(conf(r)?.perDay ?? 0)} save={v => patch({ col: r.colId, confirm: { ...conf(r), perDay: Number(v) } })} /> : <span className="text-[11px]">{conf(r)?.perDay ?? 0}</span>) : dash) },
  }
  const NEEDS: Record<string, string> = {"pts": "Amber make first means the row has no task yet. Use Make all at the top of the table, or Make on the Other page.", "open": "Only fix and check rows have a count. Tasks and rules show n/a.", "when": "Only scheduled tasks and weekly numbers show it. Fix, check and rule rows show n/a.", "w_title": "Amber make first means the row has no task yet. Use Make all at the top of the table; then it can be filled in.", "w_text": "Amber make first means the row has no task yet. Use Make all at the top of the table; then it can be filled in.", "r_how": "Fix and check rows only: tap to type the advice. n/a means the row is a task or rule.", "r_chk": "Fix and check rows only. n/a means the row is a task or rule.", "r_mgr": "Fix, check rows and tasks. Amber make first means the row has no task yet: use Make all at the top of the table.", "r_names": "Fix and check rows only.", "r_voice": "Fix and check rows only, and only for the owner.", "x_type": "Fix and check rows only. n/a means the row is a task or rule.", "x_pack": "Fix and check rows only.", "x_group": "Fix and check rows only.", "x_stock": "Fix and check rows only.", "x_items": "Fix and check rows only.", "c_shown": "Fix and check rows only.", "vwhat": "A dash means the task has no violation line yet: tap Lines to add one. Amber make first: the fix has no task yet.", "vp1": "Needs a violation line first (see Breaks it).", "vby": "Needs a violation line first (see Breaks it).", "vdis": "Needs a violation line first (see Breaks it).", "v_lines": "Needs a task. A fix with no task: use Make on the Other page first.", "s_on": "Only fix rows tied to a column (No SP, No group and the like) and Type right have this switch. Other rows show n/a.", "s_days": "Only the checks that confirm every item (SP right, Group right, Type right). Other rows show n/a.", "s_per": "Only the checks that confirm every item (SP right, Group right, Type right). Other rows show n/a.", "d_date": "Amber make first means the row has no task yet: use Make all at the top of the table.", "d_time": "Set the Date first: until then the cell says set date. Empty time means the end of that day.", "d_after": "Set the Date first: until then the cell says set date.", "d_gate": "Needs a task. A fix or check with no task: use Make on the Other page first.", "v_rem": "Needs a task. A fix or check with no task: use Make on the Other page first.", "sc_freq": "Scheduled tasks only. n/a means the row is a fix, check, rule or weekly number. To turn a weekly number into a scheduled task, use Type on the Other page.", "sc_days": "Scheduled tasks only. Leave it empty for every day.", "sc_time": "Scheduled tasks only.", "sc_mins": "Scheduled tasks only.", "sc_proof": "Scheduled tasks only.", "sc_conf": "Scheduled tasks only.", "sc_mday": "Monthly tasks only: set Freq to Monthly first, then the day of the month appears here.", "k_page": "Needs a task or rule. A fix or check with no task: use Make first.", "k_link": "Tasks (they show the rule they keep) and rules (they show the tasks that keep them). Fixes and checks show n/a.", "k_type": "Scheduled tasks and weekly numbers only. Fix, check and rule rows show n/a.", "m_dos": "Needs a task (amber make first: a fix with no task, use Make first).", "m_donts": "Needs a task (amber make first: a fix with no task, use Make first).", "m_notv": "Needs a task (amber make first: a fix with no task, use Make first).", "m_perday": "Weekly numbers and fixes. A task weekly target, or the number of rows each person a fix is given to must clear in a week. Amber make first: the fix has no task yet.", "m_perweek": "Not used.", "m_tgt": "Weekly tasks and fixes. For a fix: how many rows each person it is given to must clear in a week (Monday to Sunday); the rows open on the first morning of the week are shared among them, and a person short of their share gets the Pts the next Monday. For a task: its weekly target number. A scheduled task becomes a weekly number with Type.", "m_scale": "Weekly tasks and fixes. For a fix: how many rows each person it is given to must clear in a week (Monday to Sunday); the rows open on the first morning of the week are shared among them, and a person short of their share gets the Pts the next Monday. For a task: its weekly target number. A scheduled task becomes a weekly number with Type.", "a_make": "Only fix and check rows with no task yet.", "a_log": "Only tasks with a violation line that a manager finds (By = Manager).", "a_ok": "Only drafts (a task not in force yet).", "a_del": "Needs a task row."}
  const TIPS: Record<string, string> = {"who": "Who the task belongs to, by initials: CEO, Manager, Opener, Closer, or All staff. Tap a value to change it (owner only).", "pts": "Penalty points when the task is not done. The heaviest line is shown.", "open": "How many items are still open. Red: still to fix. Green: items to look at again. To see them, tap the column and task name on the left.", "when": "For a scheduled task: how much of it has been done in its period.", "w_title": "The short name the task is listed by.", "w_text": "The full wording of the task, as staff read it.", "vwhat": "What breaks the task (its first violation line). +n means more lines.", "vp1": "Penalty points for the first violation line.", "vby": "Who finds the violation: the app notices it, or a manager logs it.", "vn": "How many violation lines the task has.", "vmax": "The heaviest penalty among its lines.", "vdis": "Ticked: the first line can end in instant dismissal (50 points).", "v_lines": "Open all the violation lines to edit, add or remove.", "r_how": "The advice shown to staff on how to fix it.", "r_chk": "Ticked: a check to look at again, not a fault.", "r_mgr": "Ticked: only managers see this task.", "r_names": "Ticked: the label names the people, not the position.", "r_voice": "A voice note that explains the fix.", "x_type": "Item types this task leaves out.", "x_pack": "Pack kinds this task leaves out.", "x_group": "Groups this task leaves out.", "x_stock": "Items with this stock level are left out.", "x_items": "Single items this task leaves out.", "c_shown": "The columns shown on the list of items for this task.", "d_date": "The day the task must be done by. Pick a date; clear it to remove the deadline.", "d_time": "The time of day it must be done by. Empty: the end of that day. Set the date first.", "d_after": "What happens after the deadline passes.", "d_gate": "Whether the task can lock or gate clock-in.", "v_rem": "When staff are reminded of this task.", "sc_freq": "How often the task comes round: daily, weekly or monthly.", "sc_days": "The days of the week it applies.", "sc_time": "The time of day it is due.", "sc_mins": "Minutes allowed to do it.", "sc_mday": "Day of the month, for monthly tasks.", "sc_proof": "What proves it is done: a tick, photo, question, persons or daily counts.", "sc_conf": "Ticked: a manager must confirm it.", "sc_assign": "Who is assigned to do it.", "k_cat": "The category the task is filed under.", "k_sub": "A finer group inside the category.", "k_aud": "Ticked: only managers can see it.", "m_dos": "What staff should do.", "m_donts": "What staff must not do.", "m_notv": "Cases that are not a violation.", "m_perday": "The most fixes counted in a day.", "m_perweek": "How many rows each person this fix is given to must clear in a week (Monday to Sunday). The rows open on the first morning of the week are shared among them; each person clears their own share (all of it, if it is smaller). Short of it, that person gets the task's points (Pts) the next morning. Leave empty for no weekly number.", "m_tgt": "The weekly number. For a fix: the rows each person it is given to must clear in a week (a person short of their share gets the Pts the next Monday). For a weekly task: its target number.", "m_scale": "Ticked: the target scales to the days worked.", "facts": "The points and clock-in rule exactly as staff read them.", "s_on": "Switches the task on or off.", "s_staff": "Who the task belongs to, by initials.", "s_pts": "Penalty points when it is not done.", "s_days": "Days a confirmation lasts before the item comes back (0 = never).", "s_per": "Most items shown a day for a check (0 = no limit).", "k_page": "The page the task or rule belongs to. Tap to move it to another page.", "k_link": "A task shows the rule it keeps; a rule shows the tasks that keep it. Tap to change.", "k_type": "How a task is done: on a schedule, or as a number each week. Tap to change; for a weekly number you choose what it counts and the number.", "a_make": "Makes the task row for a fix that has none yet (a dash under Pts). Then its wording, points and violation lines can be set in the table.", "a_log": "A manager records that someone broke the task.", "a_ok": "Puts a draft task into force.", "a_del": "Removes the task for good."}
  Object.assign(TIPS, { rem_when: 'When the reminder shows: at login, at the first sale, or at a set time. Tap to open the reminder sheet.', rem_repeat: 'Whether the reminder shows again: at a set time, or every so many minutes.', rem_days: 'The days of the week the reminder shows. Every day when none is chosen.', rem_who: 'Who is reminded: staff only, or everyone the task is for.', rem_confirm: 'How the reminder is dismissed: tick I have read these, tap OK, or sign.', rem_msg: 'The message shown with the reminder.', t_from: 'A fix with a weekly number: the first week it counts (a Monday on or after this date).', t_mode: 'A fix with a weekly number: which rows count: the rows shared out to each person, or any rows they worked on.', t_lock: 'Tick: a person short of last week\'s number cannot clock in until they have caught up.', d_within: 'A task due within this many hours of the person clocking in.', d_block: 'Tick: if it is not done in time the app is locked for that person until it is done (needs the hours).', x_every: 'The Count every choices this fix leaves out (for example Daily).', x_rules: 'Rules on any column of this page that leave rows out of this fix, or keep only them.', mq_n: 'After this many misses or breaks within the window, a quiz covers the app until it is passed. Needs the quiz questions.', mq_days: 'The window of days in which the misses are counted.', mq_quiz: 'The quiz questions for this task or rule (how many are saved). Tap to write them, one to a line.', fdays: 'A fix task that counts days, such as Not checked in N days: how many days. Tap to change it. n/a means this fix does not count days.', mq: 'Tasks and rules: after a person has been given a penalty point for it (missed the task, or broke the rule) this many times within the days chosen, a quiz covers the app until they pass it. The quiz is written here, one question to a line. A row with no saved task or rule behind it shows a dash.', incl: 'The Daily Count only: the items counted every morning, chosen by type, pack kind, group, stock level and single items (it adds to the items whose own Count every is Daily). On the other rows the cell shows a dash.', leave: 'What a fix leaves out, by type, pack kind, group, stock level and single items. Each part has an Only these tick: off, rows matching your choice are left out; on, rows that do NOT match it are left out. The sheet shows only the parts that exist on this page.' })
  Object.assign(TIPS, { brk: 'What breaks the task, with its points. Tap to see, add or change every line: the wording, its points, who finds it, and instant dismissal.', notes: 'How to fix it (fixes and checks), and what staff should do, should not do, and what is not a violation. Tap to write them.', sw: 'On or off for a fix tied to a column, and for a check how long a confirmation lasts and how many items show a day.', opts: 'Is it a check, only for managers, names on the label, the columns its rows show, and its voice note.', leave: 'The types, pack kinds, groups, stock levels and single items this fix leaves out.', deadline: 'The date and time it must be done by, what happens after it, the clock-in rule, and the reminder.', sched: 'How often a scheduled task comes round, on which days, at what time, how many minutes, its proof, and whether a supervisor confirms.', target: 'A fix: the rows each person must clear a week, which rows count (shared out, or any), whether a person who falls short is locked out of clocking in until they catch up, and the manager a day. A weekly task: the number each week and whether it is lowered for days not worked.', status: 'Live, a draft (tap Approve to put it in force), or Make task for a fix with no task yet.', acts: 'Log a violation a manager found, or Del to delete the task for good.' })
  Object.assign(NEEDS, { brk: 'Amber make first: the fix has no task yet. Use Make all at the top.', notes: 'Fixes and checks (how to fix it) and any task.', sw: 'Only fixes tied to a column (No SP, No group and the like) and the checks that confirm every item. Other rows show n/a.', opts: 'Fixes, checks and tasks.', leave: 'Fixes and checks only. Other rows show n/a.', deadline: 'Needs a task. Amber make first: use Make all at the top.', sched: 'Scheduled tasks only. A fix has no due day or time. A weekly number becomes a scheduled task with Type on the Manage page.', target: 'Fixes and weekly tasks. A scheduled task becomes a weekly task with Type on the Manage page. Amber make first: the fix has no task yet.', acts: 'Needs a task, and only the owner sees it.' })
  for (const k of Object.keys(cols)) { if (TIPS[k]) cols[k].tip = TIPS[k] + (NEEDS[k] ? `\n\nIf the cell says n/a or an amber note: ${NEEDS[k]}\n(n/a: not for this kind of row. Amber: it applies, but needs something first.)` : '') + (canEdit ? '' : '\n\nOnly the owner can change values.'); cols[k].fixed = true; cols[k].align = 'left' }
  // align left: the header and the cells start at the same edge (they had drifted apart: headers were right-aligned, cells left)
  // fixed: every column keeps its designed width, so a header never runs into the next one (the automatic fit made them too narrow for their names)
  // A cell that is not for this kind of row says "n/a" (hatched); one that applies but needs something first says so in amber (17 Dec 2026). A plain dash is left for "nothing set yet".
  const naNode = <span title="This column is not for this kind of row" className="block h-4 w-full rounded-sm bg-[repeating-linear-gradient(135deg,#e2e8f0_0,#e2e8f0_2px,#f8fafc_2px,#f8fafc_5px)] text-center text-[8px] font-bold leading-4 text-slate-400">n/a</span>
  const needNode = (t: string) => <span className="block truncate text-[9px] font-bold leading-4 text-amber-700">{t}</span>
  const NEEDS_TASK = new Set(['brk', 'deadline', 'target', 'w_title', 'w_text', 'vwhat', 'vp1', 'vby', 'vdis', 'v_lines', 'v_rem', 'd_date', 'd_gate', 'm_dos', 'm_donts', 'm_notv', 'k_page', 'pts', 'm_tgt', 'm_perday'])
  const FE_COLS = new Set(['leave', 'r_how', 'r_chk', 'r_names', 'x_type', 'x_pack', 'x_group', 'x_stock', 'x_items', 'c_shown', 'r_voice'])
  const NA_COLS = new Set(['rem_when', 'rem_repeat', 'rem_days', 'rem_who', 'rem_confirm', 'rem_msg', 't_from', 't_mode', 't_lock', 'd_within', 'd_block', 'x_every', 'x_rules', 'mq_n', 'mq_days', 'mq_quiz', 'fdays', 'mq', 'incl', 'sw', 'sched', 'target', 'acts', 'sc_freq', 'sc_days', 'sc_time', 'sc_mins', 'sc_mday', 'sc_proof', 'sc_conf', 'm_perday', 'm_tgt', 'm_scale', 'k_type', 'k_link', 's_on', 's_days', 's_per', 'a_make', 'a_log', 'a_ok', 'a_del', 'open'])
  const isDashEl = (v: ReactNode) => !!v && typeof v === 'object' && !Array.isArray(v) && String((v as { props?: { className?: string } }).props?.className ?? '').includes('text-gray-300') && (v as { props?: { children?: unknown } }).props?.children === '—'
  for (const k of Object.keys(cols)) {
    const orig = cols[k].render
    cols[k].render = r => {
      if (r.sw) {   // a shop-wide rule of this page: its Options cell holds the switch
        if (k === 'opts') return canEdit ? <EditCell kind="select" value={pageSw?.[r.sw] ? 'on' : 'off'} shown={pageSw?.[r.sw] ? 'On' : 'Off'} options={[['on', 'On: the rule is kept'], ['off', 'Off: the rule is not enforced']]} save={v => swSave(r.sw!, v === 'on')} /> : <span className="text-[10px] text-gray-700">{pageSw?.[r.sw] ? 'On' : 'Off'}</span>
        if (k === 'who') return <span className="text-[10px] text-gray-500">All</span>
        if (k === 'k_page') return <span className="block truncate text-[10px] text-gray-700">{pageName ?? '—'}</span>
        if (k === 'status') return <span className="text-[10px] font-bold text-green-700">Live</span>
        return naNode
      }
      if (r.kind === 'prop' && r.pt) {   // a one-off task of one property: its settings are in the cells, for whoever made it or a manager
        const t = r.pt, tx = (v: string, cls = 'text-gray-700') => <span className={`block truncate text-[10px] ${cls}`}>{v || '—'}</span>
        const cell = (field: string, kind: 'text' | 'date' | 'time' | 'select', value: string, shown: string, options?: [string, string][]) => (t.canEdit ? <EditCell kind={kind} value={value} shown={shown || '—'} save={v => ptSave({ id: t.id, [field]: v })} options={options} /> : tx(shown))
        const pick = (l: [string, string][], v: string) => l.find(([x]) => x === v)?.[1] ?? ''
        if (k === 'who') return cell('who', 'select', t.assigned_to ?? '', staffIni(t.assigned_to ?? ''), (pt?.staff ?? []).map(n => [n, n.charAt(0).toUpperCase() + n.slice(1)] as [string, string]))
        if (k === 'when') return tx(propTaskLate(t) ? 'late' : '—', propTaskLate(t) ? 'font-bold text-red-600' : 'text-gray-700')
        if (k === 'w_title') return cell('title', 'text', t.title, t.title)
        if (k === 'notes') return cell('notes', 'text', t.notes ?? '', t.notes ?? '')
        if (k === 'd_date') return cell('day', 'date', t.due ?? '', t.due ? t.due.slice(8) + '/' + t.due.slice(5, 7) : '')
        if (k === 'd_time') return cell('time', 'time', t.due_time ?? '', t.due_time ?? '')
        if (k === 'rem_when') return cell('remind', 'select', String(t.remind_min ?? 0), t.due_time ? pick(PT_REMIND, String(t.remind_min ?? 0)) : 'needs a time', PT_REMIND)
        if (k === 'p_vendor') return cell('vendor', 'text', t.vendor ?? '', t.vendor ?? '')
        if (k === 'p_after') return cell('after', 'select', t.after_done ?? '', ({ away: 'goes Away', back: 'is back' } as Record<string, string>)[t.after_done ?? ''] ?? 'nothing', PT_AFTER)
        if (k === 'p_back') return t.after_done === 'away' ? cell('back', 'date', t.back_on ?? '', t.back_on ? t.back_on.slice(8) + '/' + t.back_on.slice(5, 7) : '7 days after') : naNode
        if (k === 'k_page') return tx(pageName ?? '—')
        if (k === 'k_type') return tx('One-off')
        if (k === 'status') return tx(propTaskLate(t) ? 'Late' : 'Open', propTaskLate(t) ? 'font-bold text-red-600' : 'font-bold text-gray-700')
        return naNode
      }
      if (k === 'p_vendor' || k === 'p_after' || k === 'p_back') return r.key.startsWith('g:') ? null : naNode
      if (r.kind === 'app' && r.app) {   // an app task: only its notes, page and status mean anything; every other column is n/a
        const a = r.app
        if (k === 'who') return <span className="text-[10px] font-bold text-indigo-700">Gr</span>
        if (k === 'notes') return <span className="block truncate text-[10px] text-gray-600">{a.notes || '—'}</span>
        if (k === 'k_page') return <span className="block truncate text-[10px] text-gray-700">{a.page ?? 'General'}</span>
        if (k === 'status') return <span className={`text-[10px] font-bold ${a.done ? 'text-green-700' : 'text-red-600'}`}>{a.done ? 'Done' : 'Open'}</span>
        if (k === 'when') return <span className="text-[10px] text-gray-700">{a.done ? '✓' : '—'}</span>
        return naNode
      }
      const v = orig(r), noTask = !r.law && (r.kind === 'fix' || r.kind === 'check')
      if (r.key.startsWith('g:')) return v
      if (k === 'who') return r.kind === 'rule' && textOf(v).trim() === '—' ? naNode : v
      if (k === 'when') return r.kind !== 'task' && textOf(v).trim() === '—' ? naNode : v
      if (!isDashEl(v)) return v
      if ((k === 'd_time' || k === 'd_after') && r.law) return needNode('set date')
      if (NEEDS_TASK.has(k) && noTask) return needNode('make first')
      if (FE_COLS.has(k)) return canEdit ? naNode : v
      if (NA_COLS.has(k)) return naNode
      return v
    }
  }
  // Seven pages, columns packed (17 Dec 2026): short headings (the full name shows when a heading is tapped) and narrow widths.
  const SHORT: Record<string, [string, number]> = {
    pts: ['Pts', 24], open: ['Open', 30], when: ['Done', 32],
    w_title: ['Name', 90], w_text: ['Wording', 220], r_how: ['How', 200], m_dos: ['Do', 150], m_donts: ["Don't", 150], m_notv: ['Not fault', 150],
    vwhat: ['Breaks it', 200], vp1: ['Pts 1', 32], vby: ['By', 54], vdis: ['Dism.', 34], v_lines: ['Lines', 58],
    s_on: ['On', 26], s_days: ['Lasts d', 40], s_per: ['Per day', 40], r_chk: ['Check', 36], r_mgr: ['Mgrs', 32], r_names: ['Names', 38],
    x_type: ['Types', 70], x_pack: ['Packs', 70], x_group: ['Groups', 70], x_stock: ['Stock', 54], x_items: ['Items', 40], c_shown: ['Cols', 90], r_voice: ['Voice', 48],
    d_date: ['Date', 84], d_time: ['Time', 56], d_after: ['After', 60], d_gate: ['Clock-in', 76], v_rem: ['Remind', 62],
    sc_freq: ['Freq', 52], sc_days: ['Days', 70], sc_time: ['At', 40], sc_mins: ['Mins', 36], sc_mday: ['Day', 32], sc_proof: ['Proof', 62], sc_conf: ['Conf.', 36],
    k_page: ['Page', 80], k_link: ['Keeps', 150], k_type: ['Type', 70], k_cat: ['Category', 100], k_sub: ['Sub', 80], m_perday: ['Fix/day', 42], m_perweek: ['Fix/wk', 42], m_tgt: ['Weekly', 42], m_scale: ['Scale', 38],
    a_make: ['Make', 72], a_log: ['Log', 44], a_ok: ['Approve', 54], a_del: ['Delete', 46],
    brk: ['Breaks it', 190], notes: ['Notes', 76], sw: ['Switch', 96], opts: ['Options', 120], leave: ['Leaves out', 190], incl: ['Includes', 190], rem_when: ['Remind', 84], rem_repeat: ['Again', 84], rem_days: ['R. days', 78], rem_who: ['R. who', 78], rem_confirm: ['Dismiss', 70], rem_msg: ['R. text', 150], t_from: ['From', 94], t_mode: ['Rows', 84], t_lock: ['Lock', 44], d_within: ['In h', 52], d_block: ['App lock', 56], x_every: ['Every', 92], x_rules: ['By cols', 150], mq_n: ['Quiz n', 56], mq_days: ['Quiz d', 56], mq_quiz: ['Quiz Qs', 78], fdays: ['Days', 44], mq: ['If missed', 130], deadline: ['Deadline', 130], sched: ['Schedule', 190], target: ['Target', 96], status: ['Status', 70], acts: ['Actions', 84],
  }
  for (const [k, [lab, w]] of Object.entries(SHORT)) if (cols[k]) { if (!cols[k].title) cols[k].title = cols[k].label; cols[k].label = lab; cols[k].w = w }
  const pages0: EnginePage[] = [
    { title: 'Now', line: canEdit ? 'Tap the column and task name to see its items; hold it for its card. Tap any other cell to change it. A crossed-out row has nothing open.' : 'Tap the column and task name to see its items; hold it for its card. A crossed-out row has nothing open.', keys: ['who', 'pts', 'open', 'when'], how: [{ what: 'Staff', text: 'Who it belongs to, by initials.' }, { what: 'Open', text: 'Red: items still to fix. Green: items to look at again.' }, { what: 'Options', text: 'Check, managers only, names, columns, voice note.' }, { what: 'Target', text: 'A fix: rows each person must clear a week. A weekly task: its number.' }] },
    { title: 'Words', line: canEdit ? 'Name, wording, what breaks it, and the notes. Tap to change; a cell with several settings opens one sheet.' : 'Name, wording, what breaks it, and the notes.', keys: ['w_title', 'w_text', 'notes'], how: [], wide: true },
    { title: 'Each: options', line: 'One column for each option and each reminder setting.', keys: ['r_chk', 'r_mgr', 'r_names', 'c_shown', 'r_how', 'r_voice', 'rem_when', 'rem_repeat', 'rem_days', 'rem_who', 'rem_confirm', 'rem_msg'], how: [], wide: true },
    { title: 'Each: schedule', line: 'One column for each schedule setting.', keys: ['sc_freq', 'sc_days', 'sc_time', 'sc_mins', 'sc_mday', 'sc_proof', 'sc_conf', 'sc_assign', 's_on', 's_days', 's_per', 's_pts', 's_staff'], how: [], wide: true },
    { title: 'Each: deadline', line: 'One column for each deadline, clock-in and quiz setting.', keys: ['d_date', 'd_time', 'd_after', 'd_gate', 'd_within', 'd_block', 'v_rem', 'mq_n', 'mq_days', 'mq_quiz'], how: [], wide: true },
    { title: 'Each: target', line: 'One column for each weekly number setting.', keys: ['m_perday', 'm_perweek', 'm_tgt', 'm_scale', 't_from', 't_mode', 't_lock', 'fdays'], how: [], wide: true },
    { title: 'Each: leaves out', line: 'One column for each part of what a fix leaves out.', keys: ['x_type', 'x_pack', 'x_group', 'x_every', 'x_stock', 'x_items', 'x_rules', 'incl'], how: [], wide: true },
    { title: 'Each: words', line: 'One column for each part of the words and what breaks it.', keys: ['vwhat', 'vp1', 'vby', 'vdis', 'v_lines', 'vn', 'vmax', 'm_dos', 'm_donts', 'm_notv', 'facts', 'how', 'kind'], how: [], wide: true },
    { title: 'Each: manage', line: 'Category, who sees it, and the action buttons, one column each.', keys: ['k_cat', 'k_sub', 'k_aud', 'a_make', 'a_log', 'a_ok', 'a_del'], how: [], wide: true },
    ...(isProps ? [{ title: 'Each: property task', line: 'One-off tasks of a property: who it is with, and what happens to the property when it is done.', keys: ['p_vendor', 'p_after', 'p_back'], how: [], wide: true }] : []),
    { title: 'Manage', line: canEdit ? 'Its page, the rule it keeps, its type, and its status. Make, approve, log or delete here.' : 'Its page, the rule it keeps, its type and status.', keys: ['k_page', 'k_link', 'k_type', 'status', ...(canEdit ? ['acts'] : [])], how: [{ what: 'Type', text: 'On a schedule, or a number each week.' }, { what: 'Status', text: 'Live, or a draft to approve.' }], wide: true },
  ]
  // The fullest columns come first, the emptiest last (17 Dec 2026): how many rows have a value in the column, worked out once when the table has loaded so a cell you fill does not make the columns jump while you work. The Now page stays first.
  const filled = (n: ReactNode): boolean => {
    if (n == null || n === false || n === true) return false
    if (typeof n === 'string' || typeof n === 'number') { const t = String(n).trim(); return t !== '' && !/^([—–-]+|n\/a|make first|set date)$/i.test(t) }
    if (Array.isArray(n)) return n.some(filled)
    const el = n as { type?: unknown; props?: { shown?: unknown; type?: string; children?: ReactNode } }
    if (el.type === 'input') return el.props?.type === 'checkbox'
    if (el.props?.shown !== undefined) return filled(el.props.shown as ReactNode)
    return filled(el.props?.children ?? null)
  }
  const fillOf = useMemo(() => {
    const out: Record<string, number> = {}
    const real = rows.filter(r => !r.key.startsWith('g:'))
    for (const k of Array.from(new Set(pages0.flatMap(pg => pg.keys)))) { if (!cols[k]) continue; let c = 0; for (const r of real) { try { if (filled(cols[k].render(r))) c++ } catch { /* a cell that cannot draw counts as empty */ } } out[k] = real.length ? c / real.length : 0 }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.length, !!cfg, cuReady])
  // Shop-wide switches of this page (21 Dec 2026, moved off the cards): the Opener's morning count rule (the To count fix) and the ordering rule (Orders).
  const [pageSw, setPageSw] = useState<{ opener: boolean; po: boolean } | null>(null)
  useEffect(() => { if (!canEdit) return; fetch('/api/catchup?all=1', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const k = j?.data ?? j; setPageSw({ opener: !!k?.openerNeedsCounts, po: k?.poRequireCounted !== false }) }).catch(() => {}) }, [canEdit])
  const hasOpener = rows.some(r => r.chipKey === 'due'), hasPo = pageName === 'Orders'
  // The reminders' details (time, repeat, days, who), so the Options cell can say them (22 Dec 2026).
  type RemC = { message?: string; at?: string; repeat?: string; repeatAt?: string; every?: number; until?: string; days?: string[]; who?: string; confirm?: string; place?: string; snooze?: boolean }
  const [remCfg, setRemCfg] = useState<Record<string, RemC>>({})
  const loadRem = useCallback(() => { if (!canEdit) return; fetch('/api/law-reminders?cfg=1', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setRemCfg(((j?.cfg ?? j?.data?.cfg) as Record<string, RemC> | undefined) ?? {})).catch(() => {}) }, [canEdit])
  useEffect(loadRem, [loadRem])
  const remWords = (r: TodoRow): string => {
    const type = String(lf(r).reminder ?? 'none'); if (type === 'none' || !r.law) return ''
    const c = remCfg[String(r.law.id)] ?? {}, rp = c.repeat ?? (type === 'first_sale' ? 'midday' : 'none')
    return ['remind ' + ({ login: 'at login', first_sale: 'at first sale', time: `at ${c.at ?? '08:00'}` } as Record<string, string>)[type],
      rp === 'midday' ? `again ${c.repeatAt ?? '13:30'}` : rp === 'every' ? `every ${c.every ?? 120} min` : '', c.until ? `until ${c.until}` : '', c.days?.length ? c.days.join(' ') : '',
      c.who === 'staff' ? 'staff only' : '', c.place === 'banner' ? 'bar' : '', c.snooze === false ? 'no snooze' : '', c.confirm === 'ok' ? 'tap OK' : c.confirm === 'sign' ? 'sign' : '', c.message ? `“${c.message.slice(0, 40)}${c.message.length > 40 ? '…' : ''}”` : ''].filter(Boolean).join(', ')
  }
  // The Daily Count's Includes (21 Dec 2026): which items are counted every morning, by the same parts as a fix's Leaves out.
  type Inc = { types?: string[]; gmc?: string[]; groups?: string[]; items?: number[]; stock?: { op: string; n: number } | null }
  const isDaily = (r: TodoRow) => !!r.law && r.kind === 'task' && /^daily count$/i.test(String(r.law.title ?? '').trim())
  const hasDaily = rows.some(isDaily)
  const [dailyInc, setDailyInc] = useState<Inc | null>(null)
  useEffect(() => { if (!canEdit || !hasDaily) return; fetch('/api/daily-count', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setDailyInc(((j?.data ?? j)?.include as Inc | undefined) ?? {})).catch(() => {}) }, [canEdit, hasDaily])
  const incN = (v: Inc | null) => (v ? (v.types?.length ?? 0) + (v.gmc?.length ?? 0) + (v.groups?.length ?? 0) + (v.items?.length ?? 0) + (v.stock ? 1 : 0) : 0)
  const incSave = async (r: TodoRow, next: Inc): Promise<string | null> => {
    const x = await fetch('/api/daily-count', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ include: next }) }).catch(() => null)
    if (!x || !x.ok) { const j = await x?.json().catch(() => null); return (j as { error?: string } | null)?.error ?? 'Could not save.' }
    setDailyInc(next); onChanged(); setTimeout(() => incOpen(r, next), 0); return null
  }
  const incOpen = (r: TodoRow, cur: Inc) => {
    const o = exOptions, ops: [string, string][] = [['lt', 'below'], ['lte', 'at or below'], ['eq', 'exactly'], ['gte', 'at or above'], ['gt', 'above']]
    const pickBtn = (d: 'types' | 'gmc' | 'groups', label: string, opts: string[]) => (opts.length ? [{ key: d, label, kind: 'button' as const, hint: (cur[d] ?? []).join(', ') || 'none', onClick: () => setSheet({ title: `Counted every morning: these ${label.toLowerCase()}`, options: opts.map(x => [x, x] as [string, string]), picked: cur[d] ?? [], save: v => incSave(r, { ...cur, [d]: v }) }) }] : [])
    setForm({ title: `${r.title}: includes`, fields: [
      { key: 'note', label: 'Counted every morning: the single items you pick, and every item that matches all the other parts you choose. This adds to the items whose own Count every is Daily.', kind: 'note' },
      ...pickBtn('types', 'Types', o?.types ?? []), ...pickBtn('gmc', 'Pack kinds', o?.gmc ?? []), ...pickBtn('groups', 'Groups', o?.groups ?? []),
      { key: 'stock', label: 'Stock level', kind: 'button', hint: cur.stock ? `${ops.find(x => x[0] === cur.stock!.op)?.[1] ?? cur.stock.op} ${cur.stock.n}` : 'none', onClick: () => setForm({ title: 'Stock level of the items counted every morning', fields: [
        { key: 'op', label: 'Stock is', kind: 'select', value: cur.stock?.op ?? 'gt', options: ops },
        { key: 'n', label: 'Number (empty: no stock rule)', kind: 'number', value: cur.stock ? String(cur.stock.n) : '' },
      ], onSave: async v => { const n = String(v.n ?? '').trim(); return incSave(r, { ...cur, stock: n === '' ? null : { op: String(v.op), n: Number(n) } }) } }) },
      ...((o?.items.length ?? 0) ? [{ key: 'items', label: 'Single items', kind: 'button' as const, hint: `${cur.items?.length || 'none'}`, onClick: () => setSheet({ title: 'Counted every morning: these single items', options: (o?.items ?? []).map(i => [String(i.id), i.name] as [string, string]), picked: (cur.items ?? []).map(String), save: v => incSave(r, { ...cur, items: v.map(Number).filter(Number.isInteger) }) }) }] : []),
    ], onSave: async () => null })
  }
  const swTitle = { opener: 'The Opener cannot clock in until the daily counts are done', po: 'Items not counted this week cannot go on a purchase order' }
  const swSave = async (k: 'opener' | 'po', on: boolean) => { const r = await fetch('/api/catchup', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(k === 'opener' ? { openerNeedsCounts: on } : { poRequireCounted: on }) }).catch(() => null); if (!r || !r.ok) return 'Could not save.'; dropJson('/api/catchup?all=1'); setPageSw(sw => (sw ? { ...sw, [k]: on } : sw)); return null }
  const swRows: TodoRow[] = pageSw ? ([...(hasOpener ? ['opener' as const] : []), ...(hasPo ? ['po' as const] : [])]).map(k => ({ key: 'sw:' + k, kind: 'rule' as const, col: 'Rule', ord: 300, title: swTitle[k], who: '', pts: null, n: null, how: '', facts: '', when: '', mgr: false, law: null, pos: [], viol: [], sw: k })) : []
  // The one-off tasks of the properties (29 Dec 2026): rows of the Properties page's To do table, for everyone who can open it.
  const openProp = (t: PropTask | null) => { if (!pt || (t && !t.canEdit && !t.canTick)) return; const end = async (go: Promise<string | null>) => { const e = await go; if (e) { window.alert(e); return } setForm(null); loadPt() }
    setForm({ title: t ? `${t.prop}: ${t.title}` : 'Task for a property', fields: [
      ...(t?.canTick ? [{ key: 'tick', label: '✓ Done', kind: 'button' as const, onClick: () => void end(sendPropTask('PATCH', { id: t.id, done: true })) }] : []),
      ...(!t || t.canEdit ? propTaskFields(pt, t, !t) : []),
      ...(t?.canEdit ? [{ key: 'del', label: 'Delete this task', kind: 'button' as const, onClick: () => { if (window.confirm(`Delete "${t.title}"?`)) void end(sendPropTask('DELETE', undefined, `?id=${t.id}`)) } }] : []),
    ], onSave: async v => { const e = await sendPropTask(t ? 'PATCH' : 'POST', { ...v, ...(t ? { id: t.id } : {}) }); if (!e) loadPt(); return e } }) }
  const ptRows: TodoRow[] = (pt?.tasks ?? []).map(t => ({ key: 'pt:' + t.id, kind: 'prop' as const, col: 'Prop', ord: 150, title: `${t.prop}: ${t.title}`, who: t.assigned_to ?? '', pts: null, n: null, how: '', facts: '', when: '', mgr: false, law: null, pos: [], viol: [], pt: t }))
  // The app's own build tasks (21 Dec 2026, owner only) are the last rows of the table: this page's first, then the ones with no page of their own.
  const [appRows, setAppRows] = useState<AppTaskRow[]>([])
  const appKey = (appPages?.length ? appPages : pageName ? [pageName] : []).join('|')
  const loadApp = useCallback(() => { if (!canEdit || !appKey) return; fetch(`/api/app-tasks?page=${encodeURIComponent(appKey)}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setAppRows(((j?.data ?? j) as AppTaskRow[] | null) ?? [])).catch(() => {}) }, [canEdit, appKey])
  useEffect(loadApp, [loadApp])
  const appPatch = async (b: Record<string, unknown>) => { await fetch('/api/app-tasks', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).catch(() => null); loadApp() }
  const appAsRows: TodoRow[] = [...appRows].sort((a, b) => Number(!!a.page === false) - Number(!!b.page === false) || Number(a.done) - Number(b.done) || b.id - a.id).map(a => ({ key: 'a:' + a.id, kind: 'app' as const, col: a.page ? 'App' : 'Any', ord: 400, title: a.title, who: 'Gr', pts: null, n: null, how: '', facts: '', when: a.done ? 'done' : '', mgr: false, law: null, pos: [], viol: [], app: a }))
  const openApp = (r: TodoRow) => { const a = r.app; if (!a) return; setForm({ title: a.title, fields: [
    { key: 'note', label: a.notes || 'No notes.', kind: 'note' },
    { key: 'page', label: 'Page', kind: 'select', value: a.page ?? '', options: [['', 'General (every page)'], ...ALL_PAGES.map(pg => [pg, pg] as [string, string])] },
    { key: 'del', label: 'Delete this task', kind: 'button', onClick: async () => { if (!window.confirm(`Delete "${a.title}"? This cannot be undone.`)) return; await fetch(`/api/app-tasks?id=${a.id}`, { method: 'DELETE' }).catch(() => null); setForm(null); loadApp() } },
  ], onSave: async (v, changed) => { if (changed.includes('page')) await appPatch({ id: a.id, page: String(v.page ?? '') }); return null } }) }
  // A tap on the top row or the bottom bar while the table is open closes it, and the tap then does its own job (21 Dec 2026).
  useEffect(() => {
    const f = (e: MouseEvent) => { const t = e.target as HTMLElement | null; if (t?.closest('nav[aria-label="Main tabs"], #top-who-row')) onClose() }
    document.addEventListener('click', f, true)
    return () => document.removeEventListener('click', f, true)
  }, [onClose])
  // The top row and the bottom bar stay on screen while the To do table is open (20 Dec 2026): the table sits between them.
  const [edge, setEdge] = useState<{ top: number; bottom: number }>({ top: 0, bottom: 0 })
  useEffect(() => {
    const m = () => { const t = document.getElementById('top-who-row')?.getBoundingClientRect(), n = document.querySelector('nav[aria-label="Main tabs"]')?.getBoundingClientRect(); setEdge({ top: t ? Math.max(0, Math.round(t.bottom)) : 0, bottom: n ? Math.max(0, Math.round(window.innerHeight - n.top)) : 0 }) }
    m(); window.addEventListener('resize', m); const iv = setInterval(m, 1000)
    return () => { window.removeEventListener('resize', m); clearInterval(iv) }
  }, [])
  const pages: EnginePage[] = (() => {
    const avg = (pg: EnginePage) => { const ks = pg.keys.filter(k => k !== 'who'); return ks.length ? ks.reduce((a, k) => a + (fillOf[k] ?? 0), 0) / ks.length : 0 }
    const inner = pages0.map(pg => ({ ...pg, keys: pg.title === 'Now' ? pg.keys : [...pg.keys].sort((a, b) => (fillOf[b] ?? 0) - (fillOf[a] ?? 0)) }))
    const first = (pg: EnginePage) => (pg.title === 'Each: property task' && ptRows.length > 0 ? 1 : 0)   // with property tasks on the table, their settings come straight after Now
    return [inner[0], ...inner.slice(1).sort((a, b) => first(b) - first(a) || avg(b) - avg(a))]
  })()
  return (
    <div className="fixed inset-x-0 z-[80] flex flex-col bg-white" style={{ top: edge.top, bottom: edge.bottom }} role="dialog" aria-label="To do">
      <div className="flex items-center gap-1.5 bg-slate-800 px-2 py-1 text-white"><span className="min-w-0 flex-1 whitespace-nowrap text-[13px] font-bold">✅ To do</span>{pt && <button type="button" onClick={() => openProp(null)} className="chip-xs !min-h-0 shrink-0 whitespace-nowrap rounded-full border border-white/60 px-2 text-[11px] font-bold leading-5">＋ Property task</button>}{canEdit && onAddTask && <button type="button" onClick={() => setForm({ title: 'Add a task', fields: [
        { key: 'title', label: 'Short name', kind: 'text', value: '' },
        { key: 'text', label: 'What must be done', kind: 'area', value: '' },
        { key: 'assignment', label: 'Who does it', kind: 'select', value: 'staff', options: [['staff', 'Any staff member on shift'], ['managers', 'The manager (Joe)'], ['ceo', 'The CEO (Grony)'], ['opener', 'The opener (first in)'], ['closer', 'The closer (last out)'], ['everyone', 'Everyone clocked in']] },
        { key: 'frequency', label: 'How often', kind: 'select', value: 'daily', options: [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']] },
        { key: 'days', label: 'On which days', kind: 'days', value: [], options: DAY_CODES.map(d => [d, d.toUpperCase()] as [string, string]), hint: 'None chosen: every day.' },
        { key: 'time', label: 'At what time', kind: 'time', value: '', hint: 'Empty: no set time (it then shows as Not scheduled).' },
        { key: 'minutes', label: 'Minutes it takes', kind: 'number', value: '' },
        { key: 'breaks', label: 'What counts as not done', kind: 'text', value: 'Not done', hint: 'One line.' },
        { key: 'points', label: 'Penalty points if it is not done', kind: 'number', value: '1', hint: '0 means no penalty.' },
      ], onSave: async v => { const text = String(v.text ?? '').trim(), breaks = String(v.breaks ?? '').trim(), pts = Math.round(Number(v.points)), mins = Math.round(Number(v.minutes)), time = String(v.time ?? '').trim(); if (!text) return 'Write what must be done.'; if (!breaks) return 'Say what counts as not done.'; if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return 'Write the time like 09:30.'; return onAddTask({ title: String(v.title ?? '').trim(), text, assignment: String(v.assignment ?? 'staff'), frequency: String(v.frequency ?? 'daily'), days: (v.days as string[]) ?? [], time, minutes: Number.isFinite(mins) && mins > 0 ? mins : null, breaks, points: Number.isFinite(pts) && pts >= 0 && pts <= 20 ? pts : 1 }).then(e => { if (!e) onChanged(); return e }) } })} className="chip-xs !min-h-0 shrink-0 whitespace-nowrap rounded-full border border-white/60 px-2 text-[11px] font-bold leading-5">＋ Task</button>}{canEdit && onAddRule && <button type="button" onClick={() => setForm({ title: 'Add a rule', fields: [
        { key: 'title', label: 'Short name', kind: 'text', value: '' },
        { key: 'text', label: 'The rule, in plain words', kind: 'area', value: '' },
        { key: 'breaks', label: 'What breaks it', kind: 'text', value: '', hint: 'One line that says exactly what counts as breaking the rule.' },
        { key: 'points', label: 'Penalty points when it is broken', kind: 'number', value: '1', hint: '0 means no penalty.' },
      ], onSave: async v => { const text = String(v.text ?? '').trim(), breaks = String(v.breaks ?? '').trim(), pts = Math.round(Number(v.points)); if (!text) return 'Write the rule.'; if (!breaks) return 'Say what breaks it.'; return onAddRule({ title: String(v.title ?? '').trim(), text, breaks, points: Number.isFinite(pts) && pts >= 0 && pts <= 20 ? pts : 1 }).then(e => { if (!e) onChanged(); return e }) } })} className="chip-xs !min-h-0 shrink-0 whitespace-nowrap rounded-full border border-white/60 px-2 text-[11px] font-bold leading-5">＋ Rule</button>}<button type="button" onClick={onClose} className="chip-xs !min-h-0 shrink-0 whitespace-nowrap rounded-full border border-white/60 px-2 text-[11px] font-bold leading-5">Close</button></div>
      {canEdit && onMake && (() => { const missing = rows.filter(r => !r.law && r.chipKey && (r.kind === 'fix' || r.kind === 'check')); return missing.length > 0 ? (
        <div className="flex items-center gap-2 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-900"><span className="min-w-0 flex-1">{missing.length} fix and check rows have no task yet, so their settings cannot be filled in.</span><button type="button" disabled={busyAll} onClick={async () => { setBusyAll(true); let n = 0; for (const r of missing) { const err = await onMake(r.chipKey as string); if (err) { window.alert(`${r.title}: ${err}`); break } n++ } setBusyAll(false); setNote(`Made ${n} task${n === 1 ? '' : 's'}.`); onChanged() }} className="chip-xs !min-h-0 shrink-0 rounded-full bg-[#14213D] px-3 text-[11px] font-bold leading-5 text-white disabled:opacity-50">{busyAll ? 'Making…' : 'Make all'}</button></div>) : null })()}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ListEngine<TodoRow> frozen={["who"]} noFlagsColumn noLawsPage searchToggle chips={[]} rows={[...ptRows, ...rows, ...swRows, ...appAsRows]} rowKey={r => r.key} persistKey="todo-table" leftHeader="Column · To do" leftWidth={124} rowProps={rowProps}
          leftSort={r => r.title.toLowerCase()} searchText={r => `${r.col} ${r.title} ${r.who}`} hideAllChip
          leftCell={r => r.kind === 'prop' && r.pt ? <span data-todo-left="" className="flex w-full min-w-0 items-center gap-1 pl-1 pr-0.5"><input type="checkbox" aria-label="Done" checked={false} disabled={!r.pt.canTick} onClick={e => e.stopPropagation()} onChange={async () => { const e = await sendPropTask('PATCH', { id: r.pt!.id, done: true }); if (e) window.alert(e); loadPt() }} className="h-3.5 w-3.5 shrink-0" /><span className={`min-w-0 truncate text-[11px] font-semibold ${propTaskLate(r.pt) ? 'text-red-700' : 'text-gray-900'}`}>{r.title}</span></span> : r.kind === 'app' && r.app ? <span data-todo-left="" className="flex w-full min-w-0 items-center gap-1 pl-1 pr-0.5"><input type="checkbox" aria-label="Done" checked={r.app.done} onClick={e => e.stopPropagation()} onChange={e => void appPatch({ id: r.app!.id, done: e.target.checked })} className="h-3.5 w-3.5 shrink-0" /><span className={`min-w-0 truncate text-[11px] font-semibold ${r.app.done ? 'text-gray-400 line-through' : 'text-gray-900'}`}>{r.title}</span></span> : <span data-todo-left="" className="flex w-full min-w-0 items-center gap-0.5 pl-1 pr-0.5"><span className="w-7 shrink-0 truncate text-[7px] font-extrabold uppercase tracking-tighter text-slate-500">{r.col}</span><span className={`min-w-0 truncate text-[11px] font-semibold ${done(r) ? 'text-gray-400 line-through' : 'text-gray-900'}`}>{r.mgr ? '🔒 ' : ''}{r.title}</span></span>}
          cols={cols} pages={pages} onRowClick={r => { if (r.key.startsWith('g:') || !press.current.left) return; if (r.kind === 'app') { openApp(r); return } if (r.pt) { openProp(r.pt); return } if (r.sw) return; if (r.chipKey) onPick(r.chipKey); else onInfo(r) }} emptyText="Nothing to do here."
          groupKey={r => (r.kind === 'app' ? (r.app?.page ? 'app' : 'appgen') : (r.kind === 'fix' || r.kind === 'check') && r.n === 0 ? 'zero' : r.kind)} groupRow={(f, n) => { const z = (f.kind === 'fix' || f.kind === 'check') && f.n === 0, gk = f.kind === 'app' ? (f.app?.page ? 'app' : 'appgen') : z ? 'zero' : f.kind; return ({ key: 'g:' + gk, kind: f.kind, col: '', ord: 0, title: `${({ zero: 'NOTHING OPEN', fix: 'FIX', check: 'CHECK', task: 'TASKS', prop: 'TASKS FOR ONE PROPERTY', rule: 'RULES', app: 'APP TASKS (ONLY YOU)', appgen: 'APP TASKS: ANY PAGE (ONLY YOU)' } as Record<string, string>)[gk]} · ${n}`, who: '', pts: null, n: null, how: '', facts: '', when: '', mgr: false, law: null, pos: [], viol: [] }) }} />
      </div>
      {canEdit && hiddenFixes && hiddenFixes.length > 0 && <div className="shrink-0 border-t border-gray-300 bg-gray-50 px-2 py-1 text-[11px]"><p className="font-extrabold uppercase tracking-wide text-gray-600">Hidden fix tasks · {hiddenFixes.length}</p><div className="mt-0.5 flex flex-wrap gap-1">{hiddenFixes.map(h => <span key={h.chipKey} className="flex items-center gap-1 rounded-full bg-white px-2 py-0.5 ring-1 ring-gray-300">{h.title}<button type="button" onClick={() => onShowFix?.(h.chipKey)} className="chip-xs !min-h-0 rounded-full bg-blue-600 px-1.5 text-[10px] font-bold leading-4 text-white">Show</button></span>)}</div></div>}
      {note && <p className="fixed inset-x-3 bottom-16 z-[96] rounded-lg bg-gray-900 px-3 py-1.5 text-center text-[12px] font-semibold text-white" onClick={() => setNote('')}>{note}</p>}
      {logPick?.law && <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={() => setLogPick(null)}><div className="mx-auto w-full max-w-md space-y-1 rounded-t-2xl bg-white p-3" onClick={e => e.stopPropagation()}><p className="text-[13px] font-bold">{logPick.title}: which line was broken?</p>{logPick.viol.map((v, i) => v.by !== 'app' ? <button key={i} type="button" onClick={() => { setLogFor({ law: logPick.law as FullLaw, vi: i }); setLogPick(null) }} className="block w-full rounded-lg border border-gray-300 px-2 py-1.5 text-left text-[12px]">{v.text} <span className="font-bold text-red-700">({v.points} pt)</span></button> : null)}</div></div>}
      {logFor && <LawLogViolation target={logFor} targets={logTargets} onClose={() => setLogFor(null)} onDone={m => { setNote(m); setLogFor(null); onChanged() }} />}
      {pageFor?.law && rl && (
        <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={() => setPageFor(null)}>
          <div className="mx-auto flex max-h-[80vh] w-full max-w-md flex-col rounded-t-2xl bg-white" onClick={e => e.stopPropagation()}>
            <p className="border-b border-gray-200 px-3 py-2 text-[13px] font-bold">Move "{pageFor.title}" to a page</p>
            <div className="min-h-0 flex-1 overflow-y-auto">{rl.pageNames.map(pg => { const auto = pageOfLaw(String(lf(pageFor).category ?? ''), String(lf(pageFor).subcategory ?? '')) ?? 'Team', cur = lawPageOf(pageFor); return <button key={pg} type="button" onClick={async () => { const err = await ruleLinkPatch({ action: 'page', law: pageFor.law!.id, page: pg === auto ? '' : pg }); if (err) window.alert(err); else { setPageFor(null); loadRl(); onChanged(); setNote(`Moved to ${pg}.`) } }} className={`flex w-full items-center gap-2 border-b border-gray-100 px-3 py-1.5 text-left text-[13px] ${pg === cur ? 'bg-green-50 font-bold' : ''}`}><span className="w-4">{pg === cur ? '✓' : ''}</span>{pg}{pg === auto && <span className="text-[10px] text-gray-400">(its topic's page)</span>}</button> })}</div>
            <button type="button" onClick={() => setPageFor(null)} className="m-2 rounded-xl bg-gray-100 py-1.5 text-[12px] font-bold text-gray-700">Cancel</button>
          </div>
        </div>
      )}
      {form && <FormSheet title={form.title} fields={form.fields} onClose={() => setForm(null)} onSave={form.onSave} />}
      {leaveFor?.fe?.exclude && (() => {
        const r = leaveFor, ex = r.fe!.exclude!, val = ex.value, only = val.only ?? [], mode = (d: string) => (only.includes(d) ? 'only: ' : 'out: ')
        const tick = (d: 'types' | 'gmc' | 'groups' | 'stock' | 'items' | 'every') => ({ key: 'only_' + d, label: 'Only these (not: leave these out)', kind: 'tick' as const, value: only.includes(d), hint: 'Off: rows matching your choice are left out. On: rows that do NOT match it are left out.' })
        const pick = (d: 'types' | 'gmc' | 'groups', label: string, opts: string[]) => (opts.length ? [{ key: d, label, kind: 'button' as const, hint: ((val[d] ?? []).length ? mode(d) + (val[d] ?? []).join(', ') : 'none'), onClick: () => setSheet({ title: `${r.title}: ${only.includes(d) ? 'only these' : 'leaves out these'} ${label.toLowerCase()}`, options: opts.map(x => [x, x] as [string, string]), picked: val[d] ?? [], save: exSave(r, d) }) }, tick(d)] : [])
        return <FormSheet title={`${r.title}: leaves out (this page: ${pageName ?? 'items'})`} onClose={() => setLeaveFor(null)} fields={[
          ...pick('types', 'Types', ex.options.types),
          ...pick('gmc', 'Pack kinds', ex.options.gmc),
          ...pick('groups', 'Groups', ex.options.groups),
          ...(ex.options.items.length ? [{ key: 'every', label: 'Count every', kind: 'button' as const, hint: (val.every ?? []).length ? mode('every') + (val.every ?? []).map(k => EVERY_OPTIONS.find(o => o[0] === k)?.[1] ?? k).join(', ') : 'none', onClick: () => setSheet({ title: `${r.title}: ${only.includes('every') ? 'only these' : 'leaves out these'} Count every choices`, options: EVERY_OPTIONS, picked: val.every ?? [], save: async v => { const cur = r.fe!.exclude?.value ?? {}; return fixPatch({ key: r.fe!.textKey, exclude: { ...cur, every: v } }) } }) }, tick('every')] : []),
          ...(ex.options.items.length ? [{ key: 'stock', label: 'Stock level', kind: 'button' as const, hint: val.stock ? `${mode('stock')}${({ lt: '<', lte: '≤', eq: '=', gte: '≥', gt: '>' } as Record<string, string>)[val.stock.op] ?? val.stock.op} ${val.stock.n}` : 'none', onClick: () => setStockSheet({ row: r, op: val.stock?.op ?? 'lte', n: String(val.stock?.n ?? 0) }) }, tick('stock')] : []),
          ...((ruleCols?.length ?? 0) ? [{ key: 'rules', label: 'Other columns of this page', kind: 'button' as const, hint: (val.rules ?? []).length ? `${val.rulesMode === 'only' ? 'only: ' : 'out: '}${val.rules!.length} rule${val.rules!.length === 1 ? '' : 's'}` : 'none', onClick: () => setRulesFor(r) }] : []),
          ...(ex.options.items.length ? [{ key: 'items', label: 'Single items', kind: 'button' as const, hint: `${(val.items ?? []).length ? mode('items') + val.items!.length : 'none'}`, onClick: () => setSheet({ title: `${r.title}: ${only.includes('items') ? 'only these' : 'leaves out these'} items`, options: ex.options.items.map(i => [String(i.id), i.name] as [string, string]), picked: (val.items ?? []).map(String), save: async v => { const cur = r.fe!.exclude?.value ?? {}; return fixPatch({ key: r.fe!.textKey, exclude: { ...cur, items: v.map(Number).filter(Number.isInteger) } }) } }) }, tick('items')] : []),
        ]} onSave={async (v, ch) => {
          const flips = ch.filter(k => k.startsWith('only_')); if (!flips.length) return null
          const next = new Set(only); for (const k of flips) { const d = k.slice(5); if (v[k]) next.add(d); else next.delete(d) }
          return fixPatch({ key: r.fe!.textKey, exclude: { ...val, only: Array.from(next) } })
        }} />
      })()}
      {rulesFor?.fe?.exclude && ruleCols && <ColumnRulesSheet title={`${rulesFor.title}: leaves out by columns`} cols={ruleCols} value={rulesFor.fe.exclude.value} onClose={() => setRulesFor(null)} onSave={async next => { const cur = rulesFor.fe!.exclude!.value ?? {}; const err = await fixPatch({ key: rulesFor.fe!.textKey, exclude: { ...cur, ...next } }); if (!err) setRulesFor(null); return err }} />}
      {typeFor && (
        <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={() => setTypeFor(null)}>
          <div className="mx-auto w-full max-w-md space-y-2 rounded-t-2xl bg-white p-3" onClick={e => e.stopPropagation()}>
            <p className="text-[13px] font-bold">{typeFor.row.title}: how is it done?</p>
            <div className="flex gap-2">{([['recurring', 'On a schedule'], ['target', 'A number each week']] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setTypeFor({ ...typeFor, to: k })} className={`flex-1 rounded-xl border px-2 py-1.5 text-[12px] font-bold ${typeFor.to === k ? 'border-blue-500 bg-blue-50 text-blue-900' : 'border-gray-300 text-gray-700'}`}>{l}</button>)}</div>
            {typeFor.to === 'target'
              ? <div className="space-y-1.5"><label className="block text-[11px] font-bold uppercase text-gray-500">What the number counts, for each person</label><select value={typeFor.measure} onChange={e => setTypeFor({ ...typeFor, measure: e.target.value })} className="w-full rounded border border-gray-300 bg-white px-1 py-1.5 text-[12px]">{TARGET_MEASURES.filter(m => !m.needsTask).map(m => <option key={m.key} value={m.key}>{m.label}</option>)}</select><label className="block text-[11px] font-bold uppercase text-gray-500">The number each week (Monday to Sunday){measureOf(typeFor.measure) ? `, in ${measureOf(typeFor.measure)!.unit}` : ''}</label><input type="number" inputMode="decimal" value={typeFor.n} onChange={e => setTypeFor({ ...typeFor, n: e.target.value })} className="w-28 rounded border border-gray-300 px-1 py-1.5 text-center text-[13px]" /></div>
              : <p className="text-[12px] text-gray-600">It goes back to a schedule. If it has none, it starts daily at 09:00 for 10 minutes: change that on the When page.</p>}
            <div className="flex gap-2"><button type="button" onClick={async () => { const err = await lawPatch({ id: typeFor.row.law!.id, convert: typeFor.to === 'target' ? { to: 'target', measure: typeFor.measure, n: Number(typeFor.n) } : { to: 'recurring' } }); if (err) window.alert(err); else { setTypeFor(null); setNote('Changed.') } }} className="flex-1 rounded-xl bg-[#14213D] py-1.5 text-[12px] font-bold text-white">Save</button><button type="button" onClick={() => setTypeFor(null)} className="rounded-xl bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700">Cancel</button></div>
          </div>
        </div>
      )}
      {linesFor?.law && <LinesSheet row={linesFor} onClose={() => setLinesFor(null)} onSave={async lines => { const err = await lawPatch({ id: linesFor.law!.id, lines }); if (err) { window.alert(err); return } setLinesFor(null) }} />}
      {remFor?.law && <ReminderSheet row={remFor} onClose={() => setRemFor(null)} onSave={async (type, cfg) => { let err = await lawPatch({ id: remFor.law!.id, reminder: type }); if (!err) { const r = await fetch('/api/law-reminders', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lawId: remFor.law!.id, cfg: type === 'none' ? {} : cfg }) }).catch(() => null); if (!r || !r.ok) err = 'Could not save the reminder.' } if (err) { window.alert(err); return } setRemFor(null); loadRem() }} />}
      {voiceFor && renderVoice && <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={() => setVoiceFor(null)}><div className="mx-auto max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-3" onClick={e => e.stopPropagation()}><div className="mb-2 flex items-center justify-between"><p className="text-[13px] font-bold">{voiceFor.title}: voice note</p><button type="button" onClick={() => setVoiceFor(null)} className="rounded-full bg-gray-100 px-3 py-1 text-[12px] font-bold text-gray-700">Close</button></div>{renderVoice(voiceFor.chipKey as string)}</div></div>}
      {sheet && <ChoiceSheet title={sheet.title} options={sheet.options} picked={sheet.picked} onClose={() => setSheet(null)} onSave={async v => { const err = await sheet.save(v); if (err) { window.alert(err); return } setSheet(null) }} />}
      {stockSheet && (
        <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={() => setStockSheet(null)}>
          <div className="mx-auto w-full max-w-md space-y-2 rounded-t-2xl bg-white p-3" onClick={e => e.stopPropagation()}>
            <p className="text-[13px] font-bold">{stockSheet.row.title}: leaves out by stock</p>
            <div className="flex items-center gap-2 text-[12px]"><select value={stockSheet.op} onChange={e => setStockSheet({ ...stockSheet, op: e.target.value })} className="rounded border border-gray-300 px-1 py-1"><option value="lt">less than</option><option value="lte">at most</option><option value="eq">exactly</option><option value="gte">at least</option><option value="gt">more than</option></select><input type="number" value={stockSheet.n} onChange={e => setStockSheet({ ...stockSheet, n: e.target.value })} className="w-20 rounded border border-gray-300 px-1 py-1 text-center" /> in stock</div>
            <div className="flex gap-2"><button type="button" onClick={async () => { const cur = stockSheet.row.fe!.exclude?.value ?? {}; const err = await fixPatch({ key: stockSheet.row.fe!.textKey, exclude: { ...cur, stock: { op: stockSheet.op, n: Number(stockSheet.n) } } }); if (err) window.alert(err); else setStockSheet(null) }} className="flex-1 rounded-xl bg-[#14213D] py-1.5 text-[12px] font-bold text-white">Save</button><button type="button" onClick={async () => { const cur = stockSheet.row.fe!.exclude?.value ?? {}; const rest = { ...cur }; delete rest.stock; const err = await fixPatch({ key: stockSheet.row.fe!.textKey, exclude: rest }); if (err) window.alert(err); else setStockSheet(null) }} className="rounded-xl bg-amber-50 px-3 py-1.5 text-[12px] font-bold text-amber-900">No stock rule</button><button type="button" onClick={() => setStockSheet(null)} className="rounded-xl bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-700">Cancel</button></div>
          </div>
        </div>
      )}
    </div>
  )
}




// Rules on the columns of the page (21 Dec 2026): each rule is a column, a test and a value; the rules are joined by all or any, and either leave rows out or keep only the ones that match.
function ColumnRulesSheet({ title, cols, value, onSave, onClose }: { title: string; cols: { key: string; label: string }[]; value: { rules?: ColRule[]; rulesJoin?: 'all' | 'any'; rulesMode?: 'out' | 'only' }; onSave: (v: { rules: ColRule[]; rulesJoin: 'all' | 'any'; rulesMode: 'out' | 'only' }) => Promise<string | null>; onClose: () => void }) {
  const [rules, setRules] = useState<ColRule[]>(value.rules?.length ? value.rules : [])
  const [join, setJoin] = useState<'all' | 'any'>(value.rulesJoin ?? 'all')
  const [mode, setMode] = useState<'out' | 'only'>(value.rulesMode ?? 'out')
  const [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const set = (i: number, p: Partial<ColRule>) => setRules(rs => rs.map((r, k) => (k === i ? { ...r, ...p } : r)))
  const inp = 'rounded border border-gray-300 px-1.5 py-1 text-[12px]'
  const ops: [string, string][] = [...NUM_OPS, ...TEXT_OPS.filter(([k]) => !['empty', 'filled'].includes(k))]
  return (
    <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={onClose}>
      <div className="mx-auto flex max-h-[88vh] w-full max-w-md flex-col rounded-t-2xl bg-white" onClick={e => e.stopPropagation()}>
        <p className="border-b border-gray-200 px-3 py-2 text-[13px] font-bold">{title}</p>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
          <label className="block"><span className="text-[11px] font-semibold text-gray-700">What the rules do</span><select value={mode} onChange={e => setMode(e.target.value as 'out' | 'only')} className={`${inp} w-full`}><option value="out">Leave out the rows that match</option><option value="only">Keep only the rows that match</option></select></label>
          <label className="block"><span className="text-[11px] font-semibold text-gray-700">A row matches when</span><select value={join} onChange={e => setJoin(e.target.value as 'all' | 'any')} className={`${inp} w-full`}><option value="all">All the rules are true</option><option value="any">Any one rule is true</option></select></label>
          {rules.length === 0 && <p className="text-[12px] text-gray-500">No rules yet. Tap Add a rule.</p>}
          {rules.map((r, i) => (
            <div key={i} className="space-y-1 rounded-xl border border-gray-200 p-1.5">
              <div className="flex gap-1"><select value={r.col} onChange={e => set(i, { col: e.target.value })} className={`${inp} min-w-0 flex-1`}><option value="">Column…</option>{cols.map(c => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
                <button type="button" onClick={() => setRules(rs => rs.filter((_, k) => k !== i))} aria-label="Remove this rule" className="chip-xs !min-h-0 rounded-full bg-red-50 px-2 text-[11px] font-bold text-red-700">✕</button></div>
              <div className="flex gap-1"><select value={r.op} onChange={e => set(i, { op: e.target.value })} className={`${inp} min-w-0 flex-1`}>{ops.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                {r.op !== 'empty' && r.op !== 'filled' && <input value={r.v} onChange={e => set(i, { v: e.target.value })} placeholder="value" className={`${inp} w-24`} />}</div>
            </div>))}
          <button type="button" onClick={() => setRules(rs => [...rs, { col: '', op: 'eq', v: '' }])} className="rounded-xl bg-gray-100 px-3 py-1.5 text-[12px] font-bold text-gray-800">＋ Add a rule</button>
          {err && <p className="text-[12px] font-semibold text-red-600">{err}</p>}
        </div>
        <div className="flex gap-2 border-t border-gray-200 p-2">
          <button type="button" disabled={busy} onClick={async () => { setBusy(true); setErr(''); const e = await onSave({ rules: rules.filter(r => r.col && r.op), rulesJoin: join, rulesMode: mode }); setBusy(false); if (e) setErr(e) }} className="flex-1 rounded-xl bg-[#14213D] py-1.5 text-[12px] font-bold text-white disabled:opacity-40">Save</button>
          <button type="button" onClick={onClose} className="rounded-xl bg-gray-100 px-4 py-1.5 text-[12px] font-bold text-gray-700">Cancel</button>
        </div>
      </div>
    </div>
  )
}
