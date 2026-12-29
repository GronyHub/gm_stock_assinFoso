'use client'
import CountCriteriaSettings from '@/components/CountCriteriaSettings'
import ColumnSettings from '@/components/ColumnSettings'
import HubItem360Picker from './HubItem360Picker'
import HubTeamReadOnly from './HubTeamReadOnly'
import HubCatchUpBanner from './HubCatchUpBanner'
import TaskRuleCardHost from './TaskRuleCardHost'
import { useEffect, useRef, useState } from 'react'
import type { HubCtx } from './useHubState'
import { useBottomBar, saveBottomBar } from '@/lib/usePropertyTypes'
import { CH_ITEMS, CH_CHILD_PERSON } from '../_components/chViewData'

// Shop checks and Adverts are made of rules and tasks, which are on Rules and tasks (15 Dec 2026); Advert files stays. Bring them back in Settings > Bottom bar.
const DEFAULT_HIDDEN_TABS = ['manage-shop', 'manage-adverts']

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
  const allTabs: Tab[] = [
    // Rota and Time: the team's shared pages, for everyone, first on the bar (14 Dec 2026). They are only here, not on the Team or person pages.
    { key: 'rota', icon: '🗓️', label: 'Rota', active: here(shop?.tab === 'rota'), go: () => openShop('rota') },
    { key: 'times', icon: '🕐', label: 'Time', active: here(shop?.tab === 'times'), go: () => openShop('times') },
    // Rules: the company's rules, right after Time (19 Dec 2026, owner).
    { key: 'b:rules', icon: '📜', label: 'Rules', active: here(shop?.tab === 'b:rules'), go: () => openShop('b:rules') },
    // Count: its own tab for everyone again (14 Dec 2026), right after Rota and Time.
    { key: 'count', icon: '🔢', label: 'Count', active: here(h.countPage || paneActive(lossView === 'counts' || h.inCountTab)), go: page(() => h.openCountList()), line: true },
    ...(canSeeCash ? [
      { key: 'live', icon: '🛒', label: 'Live', active: here(paneActive(modeActive('sale')) && !h.countPage && !pick360 && h.liveEditingGridItemId == null), go: goLive, line: true },
      { key: 'item360', icon: '🔎', label: 'Item 360', active: here(!shop && (pick360 || h.liveEditingGridItemId != null)), go: () => { goLive(); setPick360(true) } },
      { key: 'log', icon: '📈', label: 'Sales Log', active: here(paneActive((modeActive('log') && h.logLens === 'sales') || lossView === 'dailySummary')), go: page(() => { h.setLogLens('sales'); goItemsMode('log') }) },
      { key: 'customers', icon: '👥', label: 'Customers', active: here(paneActive(lossView === 'customers')), go: page(() => jumpToCustomersTab()) },
      ...(isOwnerOrJoe ? [
        { key: 'vendors', lock: true, icon: '🏭', label: 'Vendors', active: here(paneActive(lossView === 'vendors')), go: page(() => pickLossView('vendors')), line: true },
        { key: 'orders', lock: true, icon: '📦', label: 'Orders', active: here(paneActive(modeActive('bills') && h.liveBillsShowPurchaseOrders) || paneActive(lossView === 'purchaseOrders')), go: page(() => { goItemsMode('bills'); h.selectLiveBillsRadio('purchase_orders') }) },
        { key: 'bills', lock: true, icon: '📥', label: 'Bills', active: here(paneActive(modeActive('bills')) && !h.liveBillsShowPurchaseOrders), go: page(() => { goItemsMode('bills'); h.selectLiveBillsRadio('all') }) },
        { key: 'expenses', lock: true, icon: '💸', label: 'Non Prop. Exp.', active: here(paneActive(modeActive('expenses') || lossView === 'expenseOrders')), go: page(() => goItemsMode('expenses')) },
      ] : []),
      // Prop. Exp.: its data is refused to staff, so only the owner and Joe get the tab, padlocked like the other owner-only tabs (15 Dec 2026).
      ...(isOwnerOrJoe ? [{ key: 'properties', lock: true, icon: '🏠', label: 'Prop. Exp.', active: here(paneActive(lossView === 'properties')), go: page(() => pickLossView('properties')) }, { key: 'propcosts', lock: true, icon: '🧾', label: 'Prop. Costs', active: here(paneActive(lossView === 'propCosts')), go: page(() => pickLossView('propCosts')) }] : []),
      { key: 'cash', icon: '🏦', label: 'Cash left', active: here(paneActive((modeActive('log') && h.logLens === 'cash') || lossView === 'cab')), go: page(() => { h.setLogLens('cash'); goItemsMode('log') }), line: true },
      { key: 'profit', icon: '📊', label: 'Profit', active: here(paneActive(modeActive('log') && h.logLens === 'profit')), go: page(() => { h.setLogLens('profit'); goItemsMode('log') }) },
      { key: 'lossdate', icon: '📉', label: 'GDS LOSS', active: here(paneActive(lossView === 'pl' && h.plSubView === 'loss_by_date')), go: page(() => h.goLossSubView('loss_by_date')) },
    ] : []),
    // Manage is three buttons: the shop's checks, the adverts, and the rules. (The team is in Waiting.)
    ...(manage ? ([['shop', '🧹', 'Shop tools']] as const).map(([g, icon, label], i) => (
      { key: 'manage-' + g, lock: true, icon, label, active: !moreOpen && !!shop && shop.tab === 'manage' && h.manageGroup === g, go: () => { h.setManageGroup(g); openShop('manage') }, line: i === 0 }
    )) : []),
    // Advert files (14 Dec 2026): the shop's audio, photo and video adverts to play, view and send, and the Drive folders with the Photoshop masters. For everyone.
    { key: 'b:shopchecks', icon: '🧹', label: 'Shop checks', active: here(shop?.tab === 'b:shopchecks'), go: () => openShop('b:shopchecks'), line: !manage },
    { key: 'b:advertfiles', icon: '🗂️', label: 'Adverts', active: here(shop?.tab === 'b:advertfiles'), go: () => openShop('b:advertfiles'), line: !manage },
    { key: 'search', icon: '🔍', label: 'Search', active: false, go: () => h.setGlobalSearchOpen(true), line: true },
    // The Team's shared pages, for everyone, at the end of the bar (14 Dec 2026): each has a Who line (Everyone, then each person). Moved here from the Team and person pages.
    ...([['b:done', '✔', 'Done'], ['b:points', '⚖', 'Points'], ['b:training', '🎓', 'Training']] as const).map(([k, icon, label], i) => (
      { key: k, icon, label, active: here(shop?.tab === k), go: () => openShop(k), line: i === 0 })),
    // The rest of the old Team page (14 Dec 2026), the same way: Tasks, Summary, Dress and display, Meeting, Pay, Profile; Guide and Logs for the owner and Joe.
    ...([['b:summary', '📊', 'Summary'], ['b:meeting', '🗣️', 'Meeting'],   // Dress and display, Pay and Profile are tabs of the Team page (15 Dec 2026)
     
    ] as const).map(([k, icon, label]) => (
      { key: k, icon, label, active: here(shop?.tab === k), go: () => openShop(k) })),
    // UK and C&H (23 Dec 2026): the other two areas, one tap from the bar. Their own bars (below) have a Biz button to come back. Order and hiding: Settings > Bottom bar.
    ...(((h as unknown as { canSeeUK?: boolean }).canSeeUK) ? [{ key: 'area-uk', icon: '🇬🇧', label: 'UK', active: false, line: true, go: page(() => (h as unknown as { changeTab: (t: string) => void }).changeTab('uk')) }] : []),
    ...(((h as unknown as { canSeeCHTab?: boolean }).canSeeCHTab) ? [{ key: 'area-ch', icon: '🏢', label: 'C&H', active: false, go: page(() => (h as unknown as { changeTab: (t: string) => void }).changeTab('ch')) }] : []),
  ]
  // UK and C&H on the phone (22 Dec 2026): their own bottom bar, in the same shape as Biz's. The left side menu does not exist on a phone,
  // so every place of the area is a tab here; the submenus of a person or a child are the chips along the top (see HubAreaTopMenu).
  const area = (h as unknown as { outerTab?: string }).outerTab
  const A = h as unknown as { uk: { person: string; selectedSubmenuId: number | null; pickPerson: (p: never) => void; pickSubmenu: (id: number) => void }; ukAllSubmenus: { id: number; person: string; name: string }[]; ukGeneralSubmenus: { id: number; name: string }[]; changeTab: (t: never) => void; pickCHView: (v: never) => void; canSeeUK?: boolean; canSeeCH?: boolean; canSeeCaretake?: boolean; canSeeCHTab?: boolean; canOpenUkSettings?: boolean; settingsOpen?: boolean; setSettingsOpen: (f: (v: boolean) => boolean) => void; isCaretakerOnly?: boolean }
  const areaTabs: Tab[] | null = (area === 'uk' || area === 'ch') ? (() => {
    const out: Tab[] = []
    if (!A.isCaretakerOnly && (A.canSeeUK || A.canSeeCHTab)) out.push({ key: 'a:biz', icon: '💰', label: 'Biz', active: false, go: page(() => A.changeTab('loss' as never)) })
    if (area === 'ch' && A.canSeeUK) out.push({ key: 'a:uk', icon: '🇬🇧', label: 'UK', active: false, go: page(() => A.changeTab('uk' as never)) })
    if (area === 'uk' && A.canSeeCHTab) out.push({ key: 'a:ch', icon: '🏢', label: 'C&H', active: false, go: page(() => A.changeTab('ch' as never)) })
    if (area === 'uk') {
      const sel = A.ukAllSubmenus.find(s => s.id === A.uk.selectedSubmenuId)?.person ?? (A.ukGeneralSubmenus.some(g => g.id === A.uk.selectedSubmenuId) ? 'General' : '')
      const people = Array.from(new Set(A.ukAllSubmenus.map(s => s.person)))
      people.forEach((p, i) => out.push({ key: 'a:p:' + p, icon: '👤', label: p, active: here(sel === p && !A.settingsOpen), line: i === 0, go: page(() => { const f = A.ukAllSubmenus.find(s => s.person === p); A.setSettingsOpen(() => false); A.uk.pickPerson(p as never); if (f) A.uk.pickSubmenu(f.id) }) }))
      if (A.ukGeneralSubmenus.length > 0) out.push({ key: 'a:general', icon: '📁', label: 'General', active: here(sel === 'General' && !A.settingsOpen), go: page(() => { A.setSettingsOpen(() => false); A.uk.pickPerson('General' as never); A.uk.pickSubmenu(A.ukGeneralSubmenus[0].id) }) })
      if (A.canOpenUkSettings) out.push({ key: 'a:uksettings', icon: '⚙️', label: 'UK Settings', active: here(A.settingsOpen), line: true, go: page(() => A.setSettingsOpen(v => !v)) })
    } else {
      CH_ITEMS.filter(item => (A.canSeeCH || item.key.startsWith('ch_care_')) && (item.key !== 'ch_personal' || isOwnerOrJoe) && (!CH_CHILD_PERSON[item.key] || A.canSeeUK))
        .forEach((item, i) => out.push({ key: 'a:' + item.key, icon: item.icon, label: item.label, active: here(lossView === item.key), line: i === 0, go: page(() => A.pickCHView(item.key as never)) }))
    }
    return out
  })() : null
  // Settings > Bottom bar (15 Dec 2026): the owner's order, hidden tabs and owner-and-Joe-only tabs, the same for everyone.
  // Without a saved setting, the order above applies, and the tabs marked lock are the owner-only ones.
  const bb = useBottomBar()
  const hiddenTabs = bb?.hidden ?? DEFAULT_HIDDEN_TABS   // Shop checks and Adverts are hidden until the owner saves a Bottom bar setting that shows them
  // A task on the Tasks list asks for a bottom-bar page by its key (19 Dec 2026): the bar's own button does the opening.
  const barRef = useRef(allTabs); barRef.current = allTabs
  useEffect(() => { const f = (e: Event) => { const k = String((e as CustomEvent).detail?.key ?? ''); const t = barRef.current.find(x => x.key === k); if (t) { window.dispatchEvent(new Event('close-team')); t.go() } }; window.addEventListener('open-bar-tab', f); return () => window.removeEventListener('open-bar-tab', f) }, [])
  const ownerOnly = new Set(bb?.ownerOnly ?? allTabs.filter(t => t.lock).map(t => t.key))
  const pos = (k: string, i: number) => { const j = bb?.order.indexOf(k) ?? -1; return j >= 0 ? j : 1000 + i }
  const tabs: Tab[] = areaTabs ?? allTabs.map((t, i) => ({ t: { ...t, lock: ownerOnly.has(t.key) }, i }))
    .filter(({ t }) => !hiddenTabs.includes(t.key) && (isOwnerOrJoe || !ownerOnly.has(t.key)))
    .sort((a, b) => pos(a.t.key, a.i) - pos(b.t.key, b.i)).map(({ t }) => (bb ? { ...t, line: false } : t))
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
    {isOwnerOrJoe && <BottomBarSettings all={allTabs} saved={bb} />}
    {isOwnerOrJoe && <CountCriteriaSettings />}
    {isOwnerOrJoe && <ColumnSettings />}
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

// Settings > Bottom bar: move each tab up or down, show or hide it, and keep it for the owner and Joe only (padlocked). Saved once for everyone.
// A tab still needs its role permission (Settings > Users & Roles): opening it to everyone here cannot show it to a role that may not use it.
function BottomBarSettings({ all, saved }: { all: { key: string; icon: string; label: string; lock?: boolean }[]; saved: { order: string[]; hidden: string[]; ownerOnly: string[] } | null }) {
  const [open, setOpen] = useState(false)
  const [order, setOrder] = useState<string[]>([])
  const [hidden, setHidden] = useState<string[]>([])
  const [owner, setOwner] = useState<string[]>([])
  useEffect(() => {
    const f = () => {
      const keys = all.map(t => t.key), pos = (k: string) => { const j = saved?.order.indexOf(k) ?? -1; return j >= 0 ? j : 1000 + keys.indexOf(k) }
      setOrder([...keys].sort((a, b) => pos(a) - pos(b))); setHidden(saved?.hidden ?? DEFAULT_HIDDEN_TABS); setOwner(saved?.ownerOnly ?? all.filter(t => t.lock).map(t => t.key)); setOpen(true)
    }
    window.addEventListener('open-bottom-bar-settings', f); return () => window.removeEventListener('open-bottom-bar-settings', f)
  }, [all, saved])
  if (!open) return null
  const byKey = new Map(all.map(t => [t.key, t]))
  const move = (i: number, d: number) => setOrder(o => { const n = [...o], j = i + d; if (j < 0 || j >= n.length) return o; [n[i], n[j]] = [n[j], n[i]]; return n })
  const flip = (list: string[], set: (v: string[]) => void, k: string) => set(list.includes(k) ? list.filter(x => x !== k) : [...list, k])
  return (
    <div className="fixed inset-0 z-[95] flex items-end bg-black/40" onClick={() => setOpen(false)}>
      <div role="dialog" aria-label="Bottom bar" className="mx-auto flex max-h-[85vh] w-full max-w-md flex-col rounded-t-2xl bg-white text-gray-900" onClick={e => e.stopPropagation()}>
        <div className="border-b border-gray-200 px-3 py-2">
          <p className="text-sm font-bold">Bottom bar</p>
          <p className="text-[11px] text-gray-500">The order of the tabs, which show, and which only you and Joe see (🔒). The same for everyone.</p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="sticky top-0 grid grid-cols-[1fr_auto_auto_auto] gap-2 bg-gray-50 px-3 py-0.5 text-[10px] font-bold uppercase text-gray-500"><span>Tab</span><span>Move</span><span>Show</span><span>🔒 Owner</span></div>
          {order.map((k, i) => { const t = byKey.get(k); if (!t) return null; return (
            <div key={k} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 border-b border-gray-100 px-3 py-1 text-[13px]">
              <span className={`truncate ${hidden.includes(k) ? 'text-gray-400 line-through' : ''}`}>{t.icon} {t.label}</span>
              <span className="flex gap-0.5"><button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded bg-gray-100 px-1.5 disabled:opacity-30" aria-label="Up">↑</button><button type="button" onClick={() => move(i, 1)} disabled={i === order.length - 1} className="rounded bg-gray-100 px-1.5 disabled:opacity-30" aria-label="Down">↓</button></span>
              <input type="checkbox" checked={!hidden.includes(k)} onChange={() => flip(hidden, setHidden, k)} aria-label={`Show ${t.label}`} />
              <input type="checkbox" checked={owner.includes(k)} onChange={() => flip(owner, setOwner, k)} aria-label={`${t.label}: owner and Joe only`} />
            </div>) })}
        </div>
        <div className="flex gap-2 border-t border-gray-200 p-3">
          <button type="button" onClick={async () => { if (await saveBottomBar({ order, hidden, ownerOnly: owner })) setOpen(false) }} className="flex-1 rounded-xl bg-[#14213D] py-2 text-sm font-bold text-white">Save</button>
          <button type="button" onClick={() => setOpen(false)} className="rounded-xl bg-gray-100 px-4 py-2 text-sm font-bold text-gray-700">Cancel</button>
        </div>
      </div>
    </div>
  )
}
