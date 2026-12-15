'use client'
import HubHome, { HubTeamPanel } from './HubHome'
import HubAnalytics from './HubAnalytics'
import HubStatusStrip from './HubStatusStrip'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import PresentStaffBar, { TopRowSettings } from '../_components/PresentStaffBar'
import { setPageToolbarEl } from '@/lib/pageToolbar'
import { TabErrorBoundary, GronyManageContent, StaffContent, MANAGE_VIEW_KEYS, TodayContent, ShopTeamTimes, StaffMemberPersonalTab, STAFF_ROSTER, formatPrice, type ShopTab } from './hubShared'
import type { HubCtx } from './useHubState'
import HubTeamPage from './HubTeamPage'
import WaitingForTeam, { type WaitingSection } from '@/components/WaitingForTeam'
import PersonSummary from '@/components/PersonSummary'
import HrRecords from './HrRecords'
import TrainingRecords from './TrainingRecords'
import HubTrainingList from './HubTrainingList'
import HubTeamList from './HubTeamList'
import HubPersonPage, { ChipLine } from './HubPersonPage'
import { RotaMonth } from './HubTeamReadOnly'
import PersonProfileView from '../_components/PersonProfileView'
import DressCodeFlagsPanel from '../_components/DressCodeFlagsPanel'
import StaffMeetingPanel from '../_components/StaffMeetingPanel'
import { ACTIVE_STAFF_ORDERED, staffLabel } from '@/lib/staffList'
import { requestSection } from '@/lib/pendingSection'
import HubAdvertsList from './HubAdvertsList'
import HubRulesList from './HubRulesList'
import ShopRota from '../_components/ShopRota'
import PersonWaiting from '@/components/PersonWaiting'
import TeamTaskTools from '@/components/TeamTaskTools'
import SubPages from './SubPages'
import RulebookList from './RulebookList'
import AppTasksList from '@/components/AppTasksList'
import { PersonContract, ContractsOverview } from '@/components/ContractPage'
import AdvertFilesPage from '@/components/AdvertFilesPage'
import LawSearch from '@/components/LawSearch'
import ActivityDurationsPanel from '../_components/ActivityDurationsPanel'
import HubFilterBar from './HubFilterBar'
import { PartyOpener } from './HubPartyLink'
import HubGridItemEditor from './HubGridItemEditor'
import HubContentColumn from './HubContentColumn'
import { STAFF_TEAM_ITEMS, type StaffView } from '../_components/staffViewData'
import { ADVERT_ITEMS, GRONY_CHECKS_ITEMS, type ManageView } from '../_components/manageViewData'

// Manage's tiles, under headings. A tile goes in the first heading that matches it; any tile that matches none lands under
// "Other", so every tile shows.
const MANAGE_SECTIONS: { heading: string; test: (k: string, label: string) => boolean }[] = [
  { heading: 'Staff', test: k => ['team', 'times', 'rota', 'penalties', 'm:staff_rules', 'm:prompt_joe', 'm:opener', 'm:closer'].includes(k) },
  { heading: 'Team', test: (_k, label) => /\bTeam\b/.test(label) },
  { heading: 'Shop checks', test: k => ['m:cleanliness', 'm:arrangement', 'm:customer_display', 'm:repair_works', 'm:security_chk', 'm:unfortunate_events', 'm:quality_assurance', 'm:customer_service', 'm:grony_checks', 'm:properties', 'm:future'].includes(k) },
  { heading: 'Adverts', test: k => ['m:advert', 'm:cuttings', 'm:audio', 'm:audio_status', 'm:equipment', 'm:photoshop', 'm:facebook', 'm:tiktok', 'm:whatsapp', 'm:youtube', 'm:video', 'm:item_photos', 'm:advert_log'].includes(k) },
  { heading: 'Money and tasks and rules', test: k => ['m:cuttings', 'm:question_groups', 'm:drafts', 'm:law_search', 'm:activity_times'].includes(k) },
  { heading: 'Information', test: k => ['tasks', 'guide', 'm:app_info'].includes(k) },
  { heading: 'Other', test: () => true },
]

// The three Manage buttons on the bottom row each show their own tiles. A tile that is in none of them lands under Rules.
const SHOP_TILES = ['m:opener', 'm:closer', 'm:cleanliness', 'm:arrangement', 'm:customer_display', 'm:repair_works', 'm:security_chk', 'm:unfortunate_events', 'm:quality_assurance', 'm:customer_service', 'm:grony_checks', 'm:future', 'm:equipment', 'm:properties']
const ADVERT_TILES = ['m:advert', 'm:audio', 'm:audio_status', 'm:photoshop', 'm:facebook', 'm:tiktok', 'm:whatsapp', 'm:youtube', 'm:video', 'm:item_photos', 'm:advert_log']
const TEAM_TILES = ['team', 'times', 'rota', 'penalties']   // now in Waiting
const GROUP_SECTIONS: Record<string, { heading: string; test: (k: string, label: string) => boolean }[]> = {
  shop: [{ heading: 'Opening and closing', test: k => ['m:opener', 'm:closer'].includes(k) }, { heading: 'Shop checks', test: k => SHOP_TILES.includes(k) }],
  adverts: [{ heading: 'Adverts', test: k => ADVERT_TILES.includes(k) }],
  rules: [{ heading: 'Tasks and rules', test: k => ['m:question_groups', 'm:drafts', 'm:law_search'].includes(k) }, { heading: 'Information', test: k => ['tasks', 'guide', 'm:app_info'].includes(k) }, { heading: 'Other', test: k => !SHOP_TILES.includes(k) && !ADVERT_TILES.includes(k) && !TEAM_TILES.includes(k) && !['m:staff_rules', 'm:prompt_joe', 'm:activity_times'].includes(k) }],
}

export default function HubStaffBarAndOverlays({ h }: { h: HubCtx }) {
  const [teamTab, setTeamTab] = useState<string | undefined>(undefined)   // the Team page tab a link asked for (Settings > Contract conditions)
  const [pickedWho, setPickedWho] = useState('')   // the person a bottom-bar page (Tasks, Time, Points...) is showing: their photo is lit in the top row
  useEffect(() => { const f = (e: Event) => setPickedWho(String((e as CustomEvent).detail ?? '')); window.addEventListener('who-picked', f); return () => window.removeEventListener('who-picked', f) }, [])
  const [pickTick, bump] = useState(0)   // re-opens the Tasks page on another person when a photo is tapped
  const [viewPerson, setViewPerson] = useState<string | null>(null)   // an owner or manager has tapped someone else's photo in the top row
  const [teamOpen, setTeamOpen] = useState(false)   // the owner's Team page (the bottom bar's Team tab opens it with this event)
  useEffect(() => { window.dispatchEvent(new CustomEvent('team-state', { detail: teamOpen || !!viewPerson })) }, [teamOpen, viewPerson])   // a page opened from the top row (a person, Team): the bottom bar shows nothing selected
  useEffect(() => { const f = (e: Event) => { setTeamTab(String((e as CustomEvent).detail ?? '') || undefined); setTeamOpen(true) }; const c = () => { setTeamOpen(false); setViewPerson(null) }; window.addEventListener('open-team', f); window.addEventListener('close-team', c); return () => { window.removeEventListener('open-team', f); window.removeEventListener('close-team', c) } }, [])
  useEffect(() => { const f = (e: Event) => { const n = String((e as CustomEvent).detail ?? ''); if (n) { pendingWho['b:tasks'] = n.toLowerCase(); openShop('b:tasks'); bump(x => x + 1) } }; window.addEventListener('open-person', f); return () => window.removeEventListener('open-person', f) })
  const { initialTab, outerTab, lossView, search, setLiveManageSection, manageSideOptions, fixedCategoryIds, activeStaff, items, waitingBy, embedRef, embedUrl, personal, setPersonal, barH, barRef, shop, setShop, openShop, openPersonal, navSlotEl, isDesktop, role, username, isOwnerOrJoe, canManage, canSeeManage, canSeeTeam, routablePages, liveTapsStatus, liveTodaySalesTotal, salesByStaff, pickItemsMode, renderSectionFlags, goItemsMode, renderTabSwitcher } = h
  const { canSeeUsers, openerViolations, assignments, deadlines, assignedBy, assignedOn, vSettings, goToViolation, globalFlags, propertiesInitialTab, myStaffName, viewingName, staffTimeSignal } = h as any
  // The row's height, so the full-screen pages (Team, Item 360) start just under it.
  useEffect(() => {
    if (isDesktop) { document.documentElement.style.removeProperty('--toprow-h'); return }
    const el = document.getElementById('top-who-row'); if (!el) return
    const set = () => document.documentElement.style.setProperty('--toprow-h', `${el.offsetHeight}px`); set()
    const ro = new ResizeObserver(set); ro.observe(el); return () => { ro.disconnect(); document.documentElement.style.removeProperty('--toprow-h') }
  }, [isDesktop, outerTab])
  // One page for one person: my own opens as Me (with the chip asked for); someone else's opens the same chip page, for owners and managers only.
  useEffect(() => {
    if (!personal) return
    const mine = personal.name.toLowerCase() === String(username ?? '').toLowerCase()
    // Time and Rota are bottom-bar pages now: a link to someone's times opens the Time page on that person.
    if (personal.tab === 'times' || personal.tab === 'rota') { if (personal.tab === 'times') timesWho = personal.name.toLowerCase(); setPersonal(null); openShop(personal.tab); return }
    // Done, Points, Tasks and rules and Training are bottom-bar pages too: open that page on the person.
    const moved = ({ done: 'b:done', violations: 'b:points', laws: 'b:rules', training: 'b:training' } as Record<string, string>)[personal.tab ?? '']
    if (moved) { pendingWho[moved] = personal.name.toLowerCase(); setPersonal(null); openShop(moved as ShopTab); return }
    if (mine) { requestSection(personal.tab ?? 'tasks'); setPersonal(null); openShop('todo') }
    else if (!(isOwnerOrJoe || canManage)) setPersonal(null)
  }, [personal])   // eslint-disable-line react-hooks/exhaustive-deps
  // The phone's back button closes the person page or the Team page (they are not Close-button pages any more: tap the lit photo or the Team box again, or go back).
  const overlayOpen = !!viewPerson || teamOpen
  const pushedRef = useRef(false)
  useEffect(() => {
    if (overlayOpen && !pushedRef.current) { try { window.history.pushState({ gmOverlay: 1 }, '', window.location.href); pushedRef.current = true } catch { /* ignore */ } }
    else if (!overlayOpen && pushedRef.current) { pushedRef.current = false; try { if ((window.history.state as { gmOverlay?: number } | null)?.gmOverlay) window.history.back() } catch { /* ignore */ } }
  }, [overlayOpen])
  useEffect(() => {
    const f = () => { if (pushedRef.current) { pushedRef.current = false; setViewPerson(null); setTeamOpen(false) } }
    window.addEventListener('popstate', f); return () => window.removeEventListener('popstate', f)
  }, [])
  const mgr = !!isOwnerOrJoe && !!(canSeeManage || canSeeTeam)
  // The Waiting page's sections for one person (their summary, times, points, dress code, meeting, payslips and profile on their own page), or the team list for Everyone.
  const waitingSections = ({ person, self, canManage: cm }: { person: string; self: string; canManage: boolean }): WaitingSection[] => {
    const tab = (key: string, label: string, who: string = person): WaitingSection => ({ key, label, node: <StaffMemberPersonalTab key={who + key} hideTabs staffName={who} initialTab={key as never} username={h.username} role={h.role} canManage={h.canManage} staffRoster={STAFF_ROSTER} routablePages={h.routablePages} categoryIds={h.fixedCategoryIds} /> })
    const staff = (view: string) => (myStaffName
      ? <StaffContent key={view} view={view as StaffView} viewingName={viewingName} role={role} username={username} canSeeTeam={canSeeTeam} canSeeUsers={canSeeUsers} canSeeRoles={canManage} canManage={canManage} staffRoster={STAFF_ROSTER} routablePages={routablePages} categoryIds={fixedCategoryIds} openAddSignal={staffTimeSignal} />
      : <p className="py-10 text-center text-sm text-gray-400">No staff profile is set up for your account.</p>)
    if (!person) return cm ? [
      // Same names and order as each person's page (14 Dec 2026; Rota and Time moved to the bottom bar the same day): a person's page is their slice of these. Merged 14 Dec 2026: Display into Dress, HR into Profile,
      // Notices and Questions into Tasks and rules, App info into Guide, Prompt Joe onto Tasks; Task times is in Settings > Activity times.
      { key: 'tasks', label: 'Tasks', node: <PersonWaiting everyone tools={<TeamTaskTools owner={role === 'owner'} />} /> },   // everyone's tasks: the same table as a person's Tasks, with a Who column (14 Dec 2026)
      { key: 'summary', label: 'Summary', node: <HubTeamList /> },
      { key: 'dress', label: 'Dress and display', node: <><DressCodeFlagsPanel />{canSeeTeam && staff('staff_display')}</> },
      { key: 'meeting', label: 'Meeting', node: <div className="p-3"><StaffMeetingPanel staffRoster={STAFF_ROSTER} routablePages={routablePages} /></div> },
      ...(canSeeTeam ? [{ key: 'pay', label: 'Pay', node: staff('team_payments') }] : []),
      ...(isOwnerOrJoe ? [{ key: 'profile', label: 'Profile', node: <EachPerson render={n => <><PersonProfileView who={n} /><HrRecords person={n} /></>} /> }] : []),
      { key: 'guide', label: 'Guide', node: <SubPages pages={[{ key: 'guide', label: 'Guide', node: <iframe key="og" src="/owner-guide" title="Owner Guide" className="h-[75vh] w-full border-0" /> }, { key: 'appinfo', label: 'App info', node: <div className="p-2"><GronyManageContent view={'app_info' as ManageView} canManage={canManage} categoryIds={fixedCategoryIds} openerViolations={openerViolations} assignments={assignments} deadlines={deadlines} assignedBy={assignedBy} assignedOn={assignedOn} vSettings={vSettings} onGoToViolation={goToViolation} missingClosingReportsCount={0} onOpenStaff={() => openShop('times')} propertiesInitialTab={propertiesInitialTab} /></div> }, { key: 'apptasks', label: 'App tasks', node: <AppTasksList /> }]} /> },
    ] : []
    const isSelf = person === self
    return [
      ...(cm && !isSelf ? [tab('waiting', 'Tasks')] : []),   // their list, read only: what is on them today
      ...(cm || isSelf ? [{ key: 'summary', label: 'Summary', node: <PersonSummary who={person} /> }] : []),
      tab('dressCode', 'Dress and display'),   // Points, Training, Tasks and rules and Done are bottom-bar pages (14 Dec 2026)
      ...(isSelf ? [tab('payslips', 'Pay'), { key: 'profile', label: 'Profile', node: <>{tab('profile', 'Profile').node}<HrRecords key={person + 'hr'} person={person} /></> }] : cm && isOwnerOrJoe ? [tab('payslips', 'Pay'), { key: 'profile', label: 'Profile', node: <><PersonProfileView who={person} /><HrRecords key={person + 'hr'} person={person} /></> }] : []),   // HR record under the profile (merged 14 Dec 2026)   // the owner and Joe see anyone's pay and profile, read only
      ...(cm && !isSelf ? [{ key: 'more', label: 'PIN', node: (
        <div className="space-y-2 p-3">
          <p className="text-[13px] text-gray-600">If {person.charAt(0).toUpperCase() + person.slice(1)} has forgotten their PIN, reset it. They choose a new one the next time they open their account.</p>
          <button type="button" onClick={async () => {
            if (!confirm(`Reset ${person.charAt(0).toUpperCase() + person.slice(1)}'s PIN? They will choose a new one next time they open their account.`)) return
            const r = await fetch('/api/profile-pin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reset', username: person }) }).catch(() => null)
            alert(r && r.ok ? 'The PIN is reset.' : 'Could not reset the PIN.')
          }} className="w-full rounded-xl bg-amber-100 py-2.5 text-[14px] font-bold text-amber-900">🔑 Reset PIN</button>
        </div>) }] : []),
    ]
  }
  const inGroup = ['dashboard', 'todo', 'home'].includes(shop?.tab ?? '') || (!mgr && shop?.tab === 'laws')
  const bottomPage = shop?.tab === 'rota' || shop?.tab === 'times' || !!shop?.tab.startsWith('b:')   // Rota and Time: bottom-bar pages of their own (14 Dec 2026), with their own head line
  const rowItems = shop ? ([...(inGroup ? [['todo', '🙋 Me'], ['home', '✔ Done']] : []), ...(inGroup ? [] : [...['times', '🕐 Times'], ...(isOwnerOrJoe ? [['rota', '🗓 Rota']] : [])]), ...(!inGroup && mgr ? [['penalties', '⚖ Penalty Points'], ...manageSideOptions().map(o => [`m:${o.key}`, o.label, o.badge] as const), ...(canSeeManage ? [...ADVERT_ITEMS.map(a => [`m:${a.key}`, `${a.icon} ${a.label}`]), ...GRONY_CHECKS_ITEMS.map(a => [`m:${a.key}`, `${a.icon} ${a.label}`])] : []), ['tasks', '📣 Tasks & notices'], ['guide', '🧭 Owner Guide']] : [])] as unknown as [ShopTab, string, number?][]) : []
  // A figure made on another page links to it: any list asks with window.dispatchEvent(new CustomEvent('goto-page', { detail: { page } })).
  useEffect(() => {
    const f = (e: Event) => {
      const page = String((e as CustomEvent).detail?.page ?? '')
      h.setShop(null); h.setPersonal(null); h.setEmbedUrl(null)
      if (page === 'sales') { h.setLogLens('sales'); h.goItemsMode('log') }
      else if (page === 'bills') { h.goItemsMode('bills'); h.selectLiveBillsRadio('all') }
      else if (page === 'expenses') h.goItemsMode('expenses')
      else if (page === 'loss') h.goLossSubView('loss_by_date')
    }
    window.addEventListener('goto-page', f)
    return () => window.removeEventListener('goto-page', f)
  }) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { window.dispatchEvent(new CustomEvent('waiting-view', { detail: personal?.tab === 'waiting' || shop?.tab === 'todo' })) }, [personal, shop])
  // The Team page (15 Dec 2026): Dress and display, Pay, Profile and Contract, each with a Who line (Everyone, then each person; staff see only Me).
  const teamTabs = () => {
    const me = String(username ?? '').toLowerCase(), boss = !!isOwnerOrJoe
    const team = (k: string) => waitingSections({ person: '', self: me, canManage: true }).find(x => x.key === k)?.node ?? null
    const one = (w: string, k: string) => waitingSections({ person: w, self: me, canManage: boss || !!canManage }).find(x => x.key === k)?.node ?? <p className="p-3 text-sm text-gray-500">Nothing to show here.</p>
    return [
      { key: 'dress', label: 'Dress and display', node: <WhoPage key="dr" id="t:dress" title="Who" me={me} boss={boss} everyone={boss ? team('dress') : null} person={w => one(w, 'dressCode')} /> },
      { key: 'pay', label: 'Pay', node: <WhoPage key="pa" id="t:pay" title="Who" me={me} boss={boss} everyone={canSeeTeam ? team('pay') : null} person={w => one(w, 'payslips')} /> },
      { key: 'profile', label: 'Profile', node: <WhoPage key="pr" id="t:profile" title="Who" me={me} boss={boss} everyone={boss ? team('profile') : null} person={w => <>{one(w, 'profile')}{w !== me && boss ? one(w, 'more') : null}</>} /> },
      { key: 'contract', label: 'Contract', node: <WhoPage key="ct" id="t:contract" title="Who" me={me} boss={boss} everyone={boss ? <ContractsOverview /> : null} person={w => <PersonContract key={w} staff={w} me={me} boss={boss} />} /> },   // contracts of employment (15 Dec 2026)
    ]
  }
  return (<><TopRowSettings />{teamOpen && <HubTeamPage key={teamTab ?? 'team'} startKey={teamTab} h={h} sections={teamTabs()} onClose={() => setTeamOpen(false)} />}<div className="relative flex-1 min-w-0 min-h-0 flex flex-col">
          {/* Staff time bar + tab switcher: on desktop these portal into
              Nav's own top strip (see lib/navSlot.ts) instead of rendering
              here, reclaiming the two rows they used to occupy so
              everything below starts higher up the page. Mobile is
              unchanged -- Nav is hidden entirely below the md breakpoint
              (nothing to portal into), so both render in place exactly as
              before. */}
          {/* The thin who-is-in row at the very top of the phone app, on every page: photo ring, what each person recorded, worked / time in the shop, and the Shop total. Penalty points only for owners and managers. */}
          {!isDesktop && (
            <>
              <div ref={barRef} id="top-who-row" className="sticky top-0 z-[75]"><PresentStaffBar activeStaff={personal?.name ?? viewPerson ?? (pickedWho && (teamOpen || shop?.tab?.startsWith('b:') || shop?.tab === 'times') ? pickedWho : null) ?? (shop?.tab === 'todo' ? String(username ?? '') : null)} shopActive={teamOpen && !pickedWho} waitingBy={{ ...(waitingBy ?? {}), [String(username ?? '').toLowerCase()]: { total: Number((h as any).myDayBadge ?? 0), now: Number((h as any).myDayUrgent ?? 0) } }} onOpenShop={() => { if (teamOpen) setTeamOpen(false); else window.dispatchEvent(new CustomEvent('open-team')) }} roster={activeStaff} salesTotal={liveTapsStatus === 'ok' ? `₵${formatPrice(liveTodaySalesTotal)}` : '₵…'}
                selfName={username} onOpenStaff={(n: string) => { const k = n.toLowerCase(); if (k === String(username ?? '').toLowerCase()) { setViewPerson(null); setTeamOpen(false); if (shop?.tab === 'todo') h.setShop(null); else openShop('todo') } else if (isOwnerOrJoe || canManage) { if (shop?.tab === 'b:tasks' && pickedWho === k) h.setShop(null); else { pendingWho['b:tasks'] = k; openShop('b:tasks'); bump(n => n + 1) } } }} salesBy={salesByStaff} includeSelf showPoints={!!isOwnerOrJoe} /></div>
              {viewPerson && <HubPersonPage canSeeAs={!!isOwnerOrJoe} key={viewPerson} name={viewPerson} onClose={() => setViewPerson(null)} sections={waitingSections({ person: viewPerson, self: String(username ?? '').toLowerCase(), canManage: true })} />}
            </>
          )}
          {outerTab === 'loss' && isDesktop && navSlotEl && createPortal(
            <div className="flex items-center gap-3">
              <div className="flex min-w-0 max-w-[55%] shrink items-center gap-3 overflow-x-auto">
              <PresentStaffBar activeStaff={personal?.name ?? null} shopActive={!!shop} waitingBy={waitingBy} onOpenShop={() => openShop('home')} embedded roster={activeStaff} selfName={username} onOpenStaff={openPersonal} salesBy={salesByStaff} salesTotal={liveTapsStatus === 'ok' ? `₵${formatPrice(liveTodaySalesTotal)}` : '₵…'} />
              </div>
              {/* The open page's own controls (filters, search, columns) land here -- see lib/pageToolbar.tsx.
                  Outside the scrolling staff row so their drop-down panels are not clipped. Empty for pages
                  that don't use it. */}
              <div ref={setPageToolbarEl} className="flex min-w-[16rem] max-h-8 flex-1 flex-nowrap items-center justify-end gap-1.5 overflow-x-auto overflow-y-hidden empty:hidden" />
            </div>,
            navSlotEl
          )}

          {/* Stage 1 of removing the overlay: an open page takes the place of the Live screen, in the normal layout (not on top of it). */}
          {(embedUrl || personal || shop) && (
            <div className={isDesktop ? 'absolute inset-x-0 bottom-0 z-30 flex flex-col bg-white' : 'flex min-h-0 flex-1 flex-col bg-white'} style={isDesktop ? { top: 0 } : undefined}>
              {shop ? (<>
                {/* Desktop keeps its "‹ Manage" bar above a Manage page; the phone uses the page's own name instead (below). */}
                {isDesktop && mgr && !inGroup && !bottomPage && shop.tab !== 'analytics' && shop.tab !== 'manage' && (
                  <div className="flex shrink-0 items-center gap-2 border-b border-gray-200 px-2 py-1.5">
                    <button type="button" onClick={() => setShop({ tab: 'manage' })} className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-semibold text-gray-700">‹ Manage</button>
                    <p className="min-w-0 flex-1 truncate text-[14px] text-gray-900">{(rowItems.find(r => r[0] === shop.tab)?.[1] as string | undefined) ?? ''}</p>
                  </div>
                )}
                {/* The page's name, at the top of the page (Manage tiles, Waiting for team and the rest). Waiting, Done and the Manage grid have their own heads. */}
                {!isDesktop && !bottomPage && shop.tab !== 'todo' && shop.tab !== 'home' && shop.tab !== 'manage' && (rowItems.find(r => r[0] === shop.tab)?.[1] as string | undefined) && (
                  <p className="shrink-0 border-b border-gray-200 px-3 py-2 text-[15px] font-bold text-gray-900">{rowItems.find(r => r[0] === shop.tab)?.[1] as string}</p>
                )}
                {/* Waiting and Done are full pages of their own (bottom bar), so they carry no tab row; the row is for the Manage pages. */}
                {!(inGroup || bottomPage || shop.tab === 'analytics' || (shop.tab === 'record' && !mgr) || (shop.tab === 'laws' && !mgr) || mgr) && (
                <div className="flex shrink-0 items-center gap-1 border-b border-gray-200 px-2 py-1.5">
                  <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
                    {rowItems.map(([k, label, badge]) => (
                      <button key={k} type="button" onClick={() => setShop({ tab: k })} className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12px] font-semibold ${(shop.tab === 'manage' ? `m:${manageSideOptions()[0]?.key}` : shop.tab) === k ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600'}`}>{label}{badge ? <span className="ml-1 rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white">{badge}</span> : null}</button>
                    ))}
                  </div>
                </div>
                )}
                <div className="min-h-0 flex-1 overflow-y-auto">
                  {shop.tab === 'todo' && (shop.src && shop.src !== '/todo'
                    ? <iframe key={'t' + shop.src} src={shop.src} title="Me" className="h-full w-full border-0" />
                    : <div className="h-full overflow-y-auto px-2 pt-3"><WaitingForTeam meOnly canManage={!!isOwnerOrJoe} noPeople roster={activeStaff} counts={{ ...waitingBy, ...(h.username ? { [String(h.username).toLowerCase()]: { total: Number((h as any).myDayBadge ?? 0), now: Number((h as any).myDayUrgent ?? 0) } } : {}) }} below={<HubHome h={h} />} sections={waitingSections} /></div>)}
                  {shop.tab === 'laws' && <iframe key={'l' + (shop.src ?? '')} src={shop.src ?? '/laws'} title="Tasks and rules" className="h-full w-full border-0" />}
                  {shop.tab === 'home' && <TodayContent />}
                  {shop.tab === 'team' && <HubTeamPanel h={h} />}
                  {shop.tab === 'training' && <HubTrainingList mgr={!!isOwnerOrJoe} me={String(username ?? '').toLowerCase()} />}
                  {shop.tab === 'analytics' && <div className="h-full"><HubAnalytics h={h} /></div>}
                  {shop.tab === 'rota' && <RotaPage boss={!!isOwnerOrJoe} week={<RotaMonth />} plan={<div className="p-2"><ShopRota canManage /></div>} />}   {/* the compact week for everyone; the owner and Joe plan it under Plan */}
                  {shop.tab === 'times' && <TimesPage who={String(username ?? '').toLowerCase()} boss={!!isOwnerOrJoe} team={<ShopTeamTimes username={username} role={role} canManage={isOwnerOrJoe} toolbarSlot="time-tools" />} person={p => <StaffMemberPersonalTab key={p + 'times'} hideTabs staffName={p} initialTab={'times' as never} username={h.username} role={h.role} canManage={h.canManage} staffRoster={STAFF_ROSTER} routablePages={h.routablePages} categoryIds={h.fixedCategoryIds} />} />}
                  {shop.tab.startsWith('b:') && (() => {
                    // The Team's shared pages on the bottom bar (14 Dec 2026): Everyone, then each person (the owner and Joe), or the person themselves (staff).
                    const me = String(username ?? '').toLowerCase(), boss = !!isOwnerOrJoe
                    const pt = (key: string) => (w: string) => <StaffMemberPersonalTab key={w + key} hideTabs staffName={w} initialTab={key as never} username={h.username} role={h.role} canManage={h.canManage} staffRoster={STAFF_ROSTER} routablePages={h.routablePages} categoryIds={h.fixedCategoryIds} />
                    if (shop.tab === 'b:done') return <WhoPage key="d" id="b:done" title="Done" me={me} boss={boss} everyone={<TodayContent />} person={pt('done')} />
                    if (shop.tab === 'b:points') return <WhoPage key="p" id="b:points" title="Points" me={me} boss={boss} everyone={boss ? <iframe key="pen" src="/penalties" title="Penalty Points" className="h-[75vh] w-full border-0" /> : null} person={pt('violations')} />
                    // Rules only (15 Dec 2026): the 97 rules that are kept or broken, never done. Tasks are on Tasks; to-dos are rows there too.
                    if (shop.tab === 'b:rules') {
                      const ruleTools = boss ? <>
                        <button type="button" onClick={() => setShop({ tab: 'laws', src: '/laws' })} title="Add or change a rule (the rulebook by topic)" aria-label="Add a rule" className="chip-xs flex h-5 shrink-0 items-center rounded-full border border-white/50 px-1 text-[10px]">＋</button>
                        <button type="button" onClick={() => setShop({ tab: 'laws', src: '/laws/groups' })} title="Question groups: rules turned into quiz questions for staff" aria-label="Question groups" className="chip-xs flex h-5 shrink-0 items-center rounded-full border border-white/50 px-1 text-[10px]">❓</button>
                      </> : null
                      return <WhoPage key="r" id="b:rules" title="Rules" me={me} boss={boss} everyone={<RulebookList mode="rules" boss={boss} tools={ruleTools} />} person={w => <RulebookList key={w} mode="rules" person={w} boss={boss} />} />
                    }
                    // The rest of the old Team page (14 Dec 2026): the same contents, now each a bottom-bar page with a Who line.
                    const team = (k: string) => waitingSections({ person: '', self: me, canManage: true }).find(x => x.key === k)?.node ?? null
                    const one = (w: string, k: string) => waitingSections({ person: w, self: me, canManage: boss || !!canManage }).find(x => x.key === k)?.node ?? <p className="p-3 text-sm text-gray-500">Nothing to show here.</p>
                    const seeAs = (w: string) => (boss && w !== me ? <button type="button" title={`See the app as ${staffLabel(w)}`} aria-label={`See the app as ${staffLabel(w)}`} onClick={() => { void fetch('/api/impersonate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: w }) }).then(r => { if (r.ok) window.location.href = '/item' }) }} className="shrink-0 rounded-full bg-amber-100 px-1.5 text-[12px] leading-5">👁</button> : null)
                    if (shop.tab === 'b:tasks') return <WhoPage key={'k' + pickTick} id="b:tasks" title="Tasks" me={me} boss={boss} end={seeAs} extra={boss ? [{ key: '__set', label: 'All set tasks', node: <RulebookList mode="tasks" boss={boss} /> }] : undefined} everyone={boss ? team('tasks') : null} person={w => (w === me ? <PersonWaiting /> : <PersonWaiting forName={w} />)} />
                    if (shop.tab === 'b:summary') return <WhoPage key="s" id="b:summary" title="Summary" me={me} boss={boss} everyone={boss ? team('summary') : null} person={w => <PersonSummary key={w} who={w} />} />
                    if (shop.tab === 'b:dress') return <WhoPage key="dr" id="b:dress" title="Dress and display" me={me} boss={boss} everyone={boss ? team('dress') : null} person={w => one(w, 'dressCode')} />
                    if (shop.tab === 'b:meeting') return <WhoPage key="m" id="b:meeting" title="Meeting" me={me} boss={boss} everyone={boss ? team('meeting') : null} person={pt('meeting')} />
                    if (shop.tab === 'b:pay') return <WhoPage key="pa" id="b:pay" title="Pay" me={me} boss={boss} everyone={canSeeTeam ? team('pay') : null} person={w => one(w, 'payslips')} />
                    if (shop.tab === 'b:profile') return <WhoPage key="pr" id="b:profile" title="Profile" me={me} boss={boss} everyone={boss ? team('profile') : null} person={w => <>{one(w, 'profile')}{w !== me && boss ? one(w, 'more') : null}</>} />
                    if (shop.tab === 'b:advertfiles') return <><ChipLine title="Advert files" items={[]} cur="" onPick={() => {}} /><AdvertFilesPage /></>
                    if (shop.tab === 'b:guide' && boss) return <><ChipLine title="Guide" items={[]} cur="" onPick={() => {}} />{team('guide')}</>
                    // Rules and tasks (15 Dec 2026): every rule (R) and task (T) in one list, grouped by the app page it belongs to.
                    if (shop.tab === 'b:rulestasks') return <WhoPage key="rt" id="b:rulestasks" title="Rules and tasks" me={me} boss={boss} everyone={<RulebookList mode="both" boss={boss} />} person={w => <RulebookList key={w} mode="both" person={w} boss={boss} />} />
                    if (shop.tab === 'b:training') return <WhoPage key="t" id="b:training" title="Training" me={me} boss={boss} everyone={<HubTrainingList mgr={boss} me={me} />} person={w => <TrainingRecords key={w + 'tr'} person={w} canRecord={boss} />} />
                    return null
                  })()}
                  {shop.tab === 'penalties' && <iframe key="v" src="/penalties" title="Penalty Points" className="h-full w-full border-0" />}
                  {shop.tab === 'tasks' && <iframe key="t" src="/handbook-announcements" title="Tasks and notices" className="h-full w-full border-0" />}
                  {shop.tab === 'guide' && <iframe key="g" src="/owner-guide" title="Owner Guide" className="h-full w-full border-0" />}
                  {shop.tab === 'manage' && mgr && (() => {
                    const taken = new Set<string>()
                    const groups = (isDesktop ? [{ heading: '', test: () => true }] : h.manageGroup ? GROUP_SECTIONS[h.manageGroup] : MANAGE_SECTIONS).map(s => ({ heading: s.heading, items: rowItems.filter(([k, label]) => { const key = String(k); if (taken.has(key) || !s.test(key, String(label))) return false; taken.add(key); return true }) })).filter(g => g.items.length > 0)
                    const listed = (h.manageGroup === 'adverts' || h.manageGroup === 'shop' || h.manageGroup === 'rules') && !isDesktop   // the Adverts and Shop checks buttons show their pages as one list; the tiles that are not in it stay below
                    const LISTED = h.manageGroup === 'rules' ? ['m:question_groups', 'm:drafts', 'm:law_search', 'tasks', 'guide', 'm:app_info'] : h.manageGroup === 'shop' ? ['m:opener', 'm:closer', 'm:cleanliness', 'm:arrangement', 'm:customer_display', 'm:repair_works', 'm:security_chk', 'm:unfortunate_events', 'm:quality_assurance', 'm:customer_service', 'm:equipment'] : ['m:audio', 'm:audio_status', 'm:photoshop', 'm:facebook', 'm:tiktok', 'm:whatsapp', 'm:youtube', 'm:video', 'm:item_photos']
                    return (
                      <div className="space-y-3 px-3 pb-28 pt-3">
                        {listed && <div className="-mx-3">{h.manageGroup === 'rules' ? <HubRulesList h={h} /> : <HubAdvertsList h={h} group={h.manageGroup === 'shop' ? 'shop' : 'adverts'} />}</div>}
                        {groups.filter(g => g.items.some(([k]) => !(listed && LISTED.includes(String(k))))).map(g => (
                          <section key={g.heading}>
                            {g.heading && <p className="mb-1 text-[12px] font-extrabold uppercase tracking-wide text-gray-500">{g.heading}</p>}
                            <div className="grid grid-cols-5 gap-1.5">
                              {g.items.filter(([k]) => !(listed && LISTED.includes(String(k)))).map(([k, label, badge]) => {
                                const [icon, ...rest] = String(label).split(' ')
                                return (
                                  <button key={String(k)} type="button" onClick={() => setShop({ tab: k as ShopTab })}
                                    className="relative flex min-w-0 flex-col items-start gap-0.5 rounded-xl border border-gray-200 bg-white px-1.5 py-1.5 text-left active:opacity-80">
                                    <span aria-hidden="true" className="text-lg leading-none">{icon}</span>
                                    <span className="line-clamp-2 break-words text-[11px] leading-tight tracking-tight text-gray-700">{rest.join(' ')}</span>
                                    {badge ? <span className="absolute right-1 top-1 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[11px] font-semibold leading-[18px] text-white">{badge}</span> : null}
                                  </button>
                                )
                              })}
                            </div>
                          </section>
                        ))}
                      </div>
                    )
                  })()}
                  {((shop.tab === 'manage' && !mgr) || shop.tab.startsWith('m:')) && (() => {
                    const key = shop.tab === 'manage' ? String(manageSideOptions()[0]?.key ?? '') : shop.tab.slice(2)
                    const mv = { canManage, categoryIds: fixedCategoryIds, openerViolations, assignments, deadlines, assignedBy, assignedOn, vSettings, onGoToViolation: goToViolation, missingClosingReportsCount: globalFlags?.missingClosingReports?.length ?? 0, onOpenStaff: () => openShop('times'), propertiesInitialTab }
                    return (
                      <div className="p-2">
                        <TabErrorBoundary>
                          {(MANAGE_VIEW_KEYS.has(key as never) || key === 'advert' || key === 'grony_checks') && canSeeManage && (GRONY_CHECKS_ITEMS.some(a => a.key === key)
                            ? <GronyManageContent key={key} view="grony_checks" checksSub={key as ManageView} {...mv} />
                            : ADVERT_ITEMS.some(a => a.key === key)
                            ? <GronyManageContent key={key} view="advert" advertSub={key as ManageView} {...mv} />
                            : <GronyManageContent key={key} view={key as ManageView} {...mv} />)}
                          {canSeeTeam && STAFF_TEAM_ITEMS.some(t => t.key === key) && (myStaffName
                            ? <StaffContent key={key} view={key as StaffView} viewingName={viewingName} role={role} username={username} canSeeTeam={canSeeTeam} canSeeUsers={canSeeUsers} canSeeRoles={canManage} canManage={canManage} staffRoster={STAFF_ROSTER} routablePages={routablePages} categoryIds={fixedCategoryIds} openAddSignal={staffTimeSignal} />
                            : <p className="py-10 text-center text-sm text-gray-400">No staff profile is set up for your account.</p>)}
                        </TabErrorBoundary>
                      </div>)
                  })()}
                </div>
              </>) : personal ? (<>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  {(isOwnerOrJoe || canManage) && personal.name.toLowerCase() !== String(username ?? '').toLowerCase() && <HubPersonPage canSeeAs={!!isOwnerOrJoe} key={personal.name} name={personal.name} initial={personal.tab} onClose={() => setPersonal(null)} sections={waitingSections({ person: personal.name.toLowerCase(), self: String(username ?? '').toLowerCase(), canManage: true })} />}
                </div>
              </>) : (<>
                {!isDesktop && (
                  <div className="flex shrink-0 items-center gap-2 border-b border-gray-200 bg-white px-2 py-1.5">
                    <button type="button" onClick={() => window.postMessage({ type: 'close-embed' }, window.location.origin)} className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-semibold text-gray-700">‹ Back</button>
                    <p className="min-w-0 flex-1 truncate text-[13px] font-semibold text-gray-700">{embedUrl?.startsWith('/pending-jobs') ? 'Pending jobs' : ''}</p>
                  </div>
                )}
                <iframe ref={embedRef} key={embedUrl} src={embedUrl ?? ''} title="Page" className="min-h-0 w-full flex-1 border-0" />
              </>)}
            </div>
          )}

          {renderSectionFlags()}

          {/* This row (and the staff bar/portal above) shows for Items
              (lossView 'items' -- the sidebar row), 'sales' (the same
              screen's default landing view), and now also 'pl'/'cab' --
              P&L and CAB are full-screen reports rather than a mode within
              the Items/Sales grid (see pickItemsMode/renderTabSwitcher
              above), but still belong to this same tab row so switching
              back to Sale/Log/etc. from either is one tap. Every other
              lossView (Vendors, Expenses, Opener, etc.) still has nothing
              to do with this switcher and doesn't show it. */}
          {(isDesktop || !(embedUrl || personal || shop)) && <>
          {isDesktop && <HubStatusStrip h={h} />}
          {<HubFilterBar h={h} />}
          {/* ── Content ── */}
          <HubContentColumn h={h} />
          </>}
          {/* Mounted on every page: a vendor or customer name opens their sheet, an item name opens the item's own page (Ledger, Count, Details). */}
          <PartyOpener />
          <HubGridItemEditor h={h} />
        </div></>)
}

// One block per person working here now, for a Team page that shows everyone's copy of a person-page section (HR, Profile).
function EachPerson({ render }: { render: (who: string) => React.ReactNode }) {
  return <div className="divide-y divide-gray-200">{ACTIVE_STAFF_ORDERED.map(n => (
    <section key={n}><h3 className="bg-[#14213D] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white">{staffLabel(n)}</h3>{render(n)}</section>
  ))}</div>
}

// The Time page on the bottom bar (14 Dec 2026): Everyone is the team's times day by day; a name is that person's own times (with the supervisor's
// clock-in, break and clock-out tools when it is someone else). Staff see Everyone and themselves; the owner and Joe see each person.
let timesWho: string | null = null   // a link asked for this person's times
function TimesPage({ who, boss, team, person }: { who: string; boss: boolean; team: React.ReactNode; person: (p: string) => React.ReactNode }) {
  // Staff land on their own times (where they clock in); the owner and Joe on Everyone.
  const [sel, setSel] = useState(() => { const w = timesWho; timesWho = null; return w && (boss || w === who) ? w : boss ? '' : who })
  useEffect(() => { window.dispatchEvent(new CustomEvent('who-picked', { detail: sel.startsWith('__') ? '' : sel })); return () => { window.dispatchEvent(new CustomEvent('who-picked', { detail: '' })) } }, [sel])
  const people = boss ? ACTIVE_STAFF_ORDERED : [who]
  return (<>
    <ChipLine title="Time" items={[{ key: '', label: 'Everyone' }, ...people.map(p => ({ key: p, label: p === who ? 'Me' : staffLabel(p) }))]} cur={sel} onPick={setSel} end={!sel ? <span id="time-tools" className="flex shrink-0 items-center gap-0.5" /> : undefined} />
    {sel ? person(sel) : team}
  </>)
}


// The Rota page on the bottom bar: the compact week (each person by day, with earlier and later weeks) for everyone. The owner and Joe also get Plan:
// the standard week, re-generating the month and absences.
function RotaPage({ boss, week, plan }: { boss: boolean; week: React.ReactNode; plan: React.ReactNode }) {
  const [sel, setSel] = useState('week')
  return (<>
    <ChipLine title="Rota" items={boss ? [{ key: 'week', label: 'Month' }, { key: 'plan', label: 'Plan' }] : []} cur={sel} onPick={setSel} end={sel === 'week' || !boss ? <span id="rota-tools" className="flex shrink-0 items-center gap-0.5" /> : undefined} />
    {sel === 'plan' && boss ? plan : week}
  </>)
}

// A bottom-bar page with a Who line: Everyone (when there is a whole-team view) and then each person (the owner and Joe) or Me (staff).
const pendingWho: Record<string, string> = {}   // a link asked for this person on that page
// extra: more chips after the people, each with its own page (Tasks: All set tasks).
function WhoPage({ id, title, me, boss, everyone, person, end, extra }: { id: string; title: string; me: string; boss: boolean; everyone: React.ReactNode | null; person: (p: string) => React.ReactNode; end?: (p: string) => React.ReactNode; extra?: { key: string; label: string; node: React.ReactNode }[] }) {
  const people = boss ? ACTIVE_STAFF_ORDERED : [me]
  const [sel, setSel] = useState(() => { const w = pendingWho[id]; delete pendingWho[id]; return w && people.includes(w) ? w : everyone ? '' : me })
  useEffect(() => { window.dispatchEvent(new CustomEvent('who-picked', { detail: sel.startsWith('__') ? '' : sel })); return () => { window.dispatchEvent(new CustomEvent('who-picked', { detail: '' })) } }, [sel])
  return (<>
    <ChipLine title={title} items={[...(everyone ? [{ key: '', label: 'Everyone' }] : []), ...people.map(p => ({ key: p, label: p === me ? 'Me' : staffLabel(p) })), ...(extra ?? []).map(x => ({ key: x.key, label: x.label }))]} cur={sel} onPick={setSel} end={sel && end && !sel.startsWith('__') ? end(sel) : undefined} />
    {extra?.find(x => x.key === sel)?.node ?? (sel ? person(sel) : everyone)}
  </>)
}
