'use client'
import HubItem360Picker from './HubItem360Picker'
import HubTeamReadOnly from './HubTeamReadOnly'
import HubCatchUpBanner from './HubCatchUpBanner'
import TaskRuleCardHost from './TaskRuleCardHost'
import { useEffect, useRef, useState } from 'react'
import type { HubCtx } from './useHubState'

// Phone only (hidden from 640px wide): five places used most, along the bottom where a thumb reaches them.
// More opens the full grouped menu (Work, Records, Money, Reports, Admin) as an overlay (see HubMainRow).
export default function HubPhoneTabs({ h, moreOpen, onToggleMore, onNavigate }: { h: HubCtx; moreOpen: boolean; onToggleMore: () => void; onNavigate: () => void }) {
  const { myDayBadge, myDayUrgent, lossView, pickLossView, pickSaleFilter, openShop, shop, goItemsMode, jumpToCustomersTab, modeActive, paneActive, lastSaleUndo, setLastSaleUndo, undoTap, isOwnerOrJoe, canSeeManage, canSeeTeam, canSeeCash } = h
  // The hub is never shown inside the hub (a "Back to app" link in a page that was opened in a frame loads it there, with a second set of tabs): it asks the outer one to close the frame.
  const [framed, setFramed] = useState(false)
  useEffect(() => { if (window.parent !== window) { setFramed(true); window.parent.postMessage({ type: 'close-embed' }, window.location.origin) } }, [])
  const manage = !!isOwnerOrJoe && !!(canSeeManage || canSeeTeam)
  const [pick360, setPick360] = useState(false)
  // Any other page opening (a bottom tab, a top-row photo, the Team box) closes the Item 360 picker, which would otherwise stay on top of it.
  useEffect(() => { if (shop) setPick360(false) }, [shop])
  const [teamOwnerOpen, setTeamOwnerOpen] = useState(false)   // the owner's Team page is open (it tells us with the 'team-state' event)
  useEffect(() => { const f = (e: Event) => setTeamOwnerOpen(!!(e as CustomEvent).detail); window.addEventListener('team-state', f); return () => window.removeEventListener('team-state', f) }, [])
  const [teamView, setTeamView] = useState(false)   // staff: the read-only Team page
  const goLive = () => { h.setCountPage(false); h.setShop(null); if (lossView !== 'items') pickLossView('items'); pickSaleFilter('noViolations') }
  // Every place on one row along the bottom that scrolls sideways, in the order of the business's story:
  // THE DAY (Waiting, Done) -> SELL (Live, Sales Log, Customers) -> BUY AND SPEND (Vendors, Bills, Expenses) -> THE MONEY (Cash left, Profit) -> WHAT WE OWN (Properties) -> RUN IT (Manage, Analytics) -> Search.
  // A thin line starts each chapter. (The top row and the green Cash button are gone: Live is the first of the sell tabs.)
  const page = (go: () => void) => () => { h.setShop(null); h.setPersonal(null); h.setEmbedUrl(null); go() }
  const here = (on: unknown) => !moreOpen && !!on
  type Tab = { key: string; lock?: boolean; badge?: number; urgent?: boolean; icon: string; label: string; active: boolean; go: () => void; line?: boolean }
  const tabs: Tab[] = [
    // Rota and Time: the team's shared pages, for everyone, first on the bar (14 Dec 2026). They are only here, not on the Team or person pages.
    { key: 'rota', icon: '🗓️', label: 'Rota', active: here(shop?.tab === 'rota'), go: () => openShop('rota') },
    { key: 'times', icon: '🕐', label: 'Time', active: here(shop?.tab === 'times'), go: () => openShop('times') },
    // Count: its own tab for everyone again (14 Dec 2026), right after Rota and Time.
    { key: 'count', icon: '🔢', label: 'Count', active: here(paneActive(lossView === 'counts' || h.inCountTab)), go: page(() => pickLossView('counts')), line: true },
    ...(canSeeCash ? [
      { key: 'live', icon: '🛒', label: 'Live', active: here(paneActive(modeActive('sale')) && !h.countPage), go: goLive, line: true },
      { key: 'item360', icon: '🔎', label: 'Item 360', active: pick360 || h.liveEditingGridItemId != null, go: () => { goLive(); setPick360(true) } },
      { key: 'log', icon: '📈', label: 'Sales Log', active: here(paneActive((modeActive('log') && h.logLens === 'sales') || lossView === 'dailySummary')), go: page(() => { h.setLogLens('sales'); goItemsMode('log') }) },
      { key: 'customers', icon: '👥', label: 'Customers', active: here(paneActive(lossView === 'customers')), go: page(() => jumpToCustomersTab()) },
      ...(isOwnerOrJoe ? [
        { key: 'vendors', lock: true, icon: '🏭', label: 'Vendors', active: here(paneActive(lossView === 'vendors')), go: page(() => pickLossView('vendors')), line: true },
        { key: 'orders', lock: true, icon: '📦', label: 'Orders', active: here(paneActive(modeActive('bills') && h.liveBillsShowPurchaseOrders) || paneActive(lossView === 'purchaseOrders')), go: page(() => { goItemsMode('bills'); h.selectLiveBillsRadio('purchase_orders') }) },
        { key: 'bills', lock: true, icon: '📥', label: 'Bills', active: here(paneActive(modeActive('bills')) && !h.liveBillsShowPurchaseOrders), go: page(() => { goItemsMode('bills'); h.selectLiveBillsRadio('all') }) },
        { key: 'expenses', lock: true, icon: '💸', label: 'Non Prop. Exp.', active: here(paneActive(modeActive('expenses') || lossView === 'expenseOrders')), go: page(() => goItemsMode('expenses')) },
      ] : []),
      // Prop. Exp.: its data is refused to staff, so only the owner and Joe get the tab, padlocked like the other owner-only tabs (15 Dec 2026).
      ...(isOwnerOrJoe ? [{ key: 'properties', lock: true, icon: '🏠', label: 'Prop. Exp.', active: here(paneActive(lossView === 'properties')), go: page(() => pickLossView('properties')) }] : []),
      { key: 'cash', icon: '🏦', label: 'Cash left', active: here(paneActive((modeActive('log') && h.logLens === 'cash') || lossView === 'cab')), go: page(() => { h.setLogLens('cash'); goItemsMode('log') }), line: true },
      { key: 'profit', icon: '📊', label: 'Profit', active: here(paneActive(modeActive('log') && h.logLens === 'profit')), go: page(() => { h.setLogLens('profit'); goItemsMode('log') }) },
      { key: 'lossdate', icon: '📉', label: 'GDS LOSS', active: here(paneActive(lossView === 'pl' && h.plSubView === 'loss_by_date')), go: page(() => h.goLossSubView('loss_by_date')) },
    ] : []),
    // Manage is three buttons: the shop's checks, the adverts, and the rules. (The team is in Waiting.)
    ...(manage ? ([['shop', '🧹', 'Shop checks'], ['adverts', '📢', 'Adverts']] as const).map(([g, icon, label], i) => (
      { key: 'manage-' + g, lock: true, icon, label, active: !moreOpen && !!shop && shop.tab === 'manage' && h.manageGroup === g, go: () => { h.setManageGroup(g); openShop('manage') }, line: i === 0 }
    )) : []),
    // Advert files (14 Dec 2026): the shop's audio, photo and video adverts to play, view and send, and the Drive folders with the Photoshop masters. For everyone.
    { key: 'b:advertfiles', icon: '🗂️', label: 'Advert files', active: here(shop?.tab === 'b:advertfiles'), go: () => openShop('b:advertfiles'), line: !manage },
    { key: 'search', icon: '🔍', label: 'Search', active: false, go: () => h.setGlobalSearchOpen(true), line: true },
    // The Team's shared pages, for everyone, at the end of the bar (14 Dec 2026): each has a Who line (Everyone, then each person). Moved here from the Team and person pages.
    ...([['b:done', '✔', 'Done'], ['b:points', '⚖', 'Points'], ['b:rules', '📜', 'Rules'], ['b:training', '🎓', 'Training']] as const).map(([k, icon, label], i) => (
      { key: k, icon, label, active: here(shop?.tab === k), go: () => openShop(k), line: i === 0 })),
    // The rest of the old Team page (14 Dec 2026), the same way: Tasks, Summary, Dress and display, Meeting, Pay, Profile; Guide and Logs for the owner and Joe.
    ...([['b:tasks', '📋', 'Tasks'], ['b:summary', '📊', 'Summary'], ['b:meeting', '🗣️', 'Meeting'],   // Dress and display, Pay and Profile are tabs of the Team page (15 Dec 2026)
     
      ...(isOwnerOrJoe ? [['b:guide', '📘', 'Guide'] as const] : [])] as const).map(([k, icon, label]) => (
      { key: k, lock: k === 'b:guide', icon, label, active: here(shop?.tab === k), go: () => openShop(k) })),
  ]
  // Keep the page you are on in view when the row first shows and when you move between pages.
  // While the Team page is open it is the one highlighted bar button: nothing else looks selected behind it.
  // Only one place is selected at a time: while a page from the top row is open (Me, a person, Team) no bottom button is lit.
  if (teamView || teamOwnerOpen || shop?.tab === 'todo' || shop?.tab === 'home') tabs.forEach(t => { t.active = false })
  const rowRef = useRef<HTMLElement | null>(null)
  const activeKey = tabs.find(t => t.active)?.key
  // The bar's height, so things that sit just above it (Live's search bar) know where to stand.
  useEffect(() => { const el = rowRef.current; if (!el) return; const set = () => document.documentElement.style.setProperty('--tabs-h', `${el.offsetHeight}px`); set(); const ro = new ResizeObserver(set); ro.observe(el); return () => ro.disconnect() }, [])
  useEffect(() => { rowRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ inline: 'center', block: 'nearest' }) }, [activeKey])
  if (framed) return null
  return (<>
    <HubCatchUpBanner />
    <TaskRuleCardHost />
    {teamView && <HubTeamReadOnly h={h} onClose={() => setTeamView(false)} />}
    {pick360 && <HubItem360Picker h={h} onClose={() => setPick360(false)} />}
    {lastSaleUndo && (
      <div className="fixed inset-x-2 bottom-20 z-40 flex items-center justify-between gap-2 rounded-xl bg-gray-900 px-3 py-2 text-sm font-semibold text-white shadow-lg sm:bottom-4 sm:left-auto sm:right-4 sm:w-72 print:hidden">
        <span className="min-w-0 truncate">Recorded: {lastSaleUndo.name}</span>
        <button type="button" onClick={() => { const id = lastSaleUndo.tapId; setLastSaleUndo(null); void undoTap(id) }}
          className="shrink-0 rounded-lg bg-white px-3 py-1 text-xs font-bold text-gray-900">Undo</button>
      </div>
    )}
    <nav ref={rowRef} aria-label="Main tabs" className={`fixed inset-x-0 bottom-0 ${h.liveEditingGridItemId != null ? 'z-[75]' : 'z-40'} flex items-stretch overflow-x-auto border-t border-gray-300 bg-white pb-[env(safe-area-inset-bottom)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:hidden`}>
      {tabs.map(t => (
        <button key={t.key} type="button" aria-label={t.label} aria-current={t.active ? 'page' : undefined}
          onClick={() => { h.setLiveEditingGridItemId(null); if (t.key !== 'item360') setPick360(false); if (t.key !== 'team') { setTeamView(false); window.dispatchEvent(new CustomEvent('close-team')) } t.go(); onNavigate() }}
          className={`relative flex min-h-[44px] min-w-[56px] flex-none flex-col items-center justify-center gap-0 px-1 pt-1 text-[10px] font-bold ${t.line ? 'border-l border-gray-300' : ''} ${t.active ? 'bg-[#14213D] text-white' : 'text-gray-600'}`}>
          {t.active && <span className="absolute inset-x-1 top-0 h-[4px] rounded-b bg-amber-400" aria-hidden="true" />}
          <span className="relative text-[15px] leading-none" aria-hidden="true">{t.icon}{t.lock && <span className="absolute -left-2.5 -top-0.5 text-[9px]" title="Managers and owners only: staff do not see this">🔒</span>}{(t.badge ?? 0) > 0 && <span className={`absolute -right-3 -top-1 min-w-[16px] leading-[16px] rounded-full px-1 text-center text-[10px] font-bold text-white ${t.urgent ? 'bg-red-600' : 'bg-amber-500'}`}>{t.badge}</span>}</span>
          <span className="whitespace-nowrap">{t.label}</span>
        </button>
      ))}
    </nav>
  </>)
}
