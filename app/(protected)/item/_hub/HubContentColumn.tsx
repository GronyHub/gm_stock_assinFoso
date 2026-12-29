'use client'
import HubAreaTopMenu from './HubAreaTopMenu'
import { ListOrClassic } from './HubListKit'
import HubBillsList from './HubBillsList'
import HubPOList from './HubPOList'
import HubPropertiesList from './HubPropertiesList'
import HubPropCosts from './HubPropCosts'
import { HubVendorsList, HubCustomersList } from './HubPartiesList'
import FlagQuotaLine from '../_components/FlagQuotaLine'
import { MyAssignmentsSummary } from '../_components/MyAssignmentsSummary'
import PageToolbar from '@/lib/pageToolbar'
import PageGuide from '@/components/PageGuide'
import { MANAGE_LIST_ITEMS, type ManageView } from '../_components/manageViewData'
import { STAFF_TEAM_ITEMS, type StaffView } from '../_components/staffViewData'
import { type CHView } from '../_components/chViewData'
import SettingsHome from '../_components/SettingsHome'
import { STAFF_ADMIN_TEAM_ITEMS } from '../_components/staffViewData'
import { isOwnerLevel } from '@/lib/roles'
import { TabErrorBoundary, ExpenseOrdersPanel, ItemsTab, CABTab, TodayContent, NewItemForm, ItemsAnalyticsSection, ViolationsAnalyticsSection, LossTab, ProfitLossTab, DailySummaryTab, GronyManageContent, VendorsPage, CustomersPage, PurchaseOrdersPage, AliasWidePage, ServiceMatchesPage, GmcPacksPage, ViewPortalAsButton, StaffContent, StaffMemberPersonalTab, UKTab, CHTab, ReorderListsPanel, ActivityDurationsPanel, SalesTab, CountsTab, STAFF_ROSTER, MANAGE_VIEW_KEYS, isStaffView, type LossView, type Tap } from './hubShared'
import type { HubCtx } from './useHubState'
import HubScrollArea from './HubScrollArea'
import { renameTeam, addPropertyType } from '@/lib/usePropertyTypes'

// Settings > Missing times counted from: the first day a missing staff time is counted (shop setting times_missing_from).
async function setTimesFrom() {
  const cur = await fetch('/api/shop-settings', { cache: 'no-store' }).then(r => r.json()).then(j => (j?.data ?? j)?.timesMissingFrom ?? '').catch(() => '')
  const v = window.prompt('Count missing staff times from which day? (YYYY-MM-DD)', cur)?.trim()
  if (!v) return
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { window.alert('Write the day as YYYY-MM-DD, for example 2025-05-14.'); return }
  const r = await fetch('/api/shop-settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ timesMissingFrom: v }) }).catch(() => null)
  window.alert(r?.ok ? 'Saved.' : 'Could not save.')
}

// The Laws button shown above each Losses & Analytics view (opens this page's embedded laws, see PageGuide).
const lossLawsBar = <PageToolbar grow={false} inlineClassName="flex justify-end px-2 py-1"><PageGuide page="losses" /></PageToolbar>

export default function HubContentColumn({ h }: { h: HubCtx }) {
  const { outerTab, lossView, itemsExtraView, search, violation, addForm, setAddForm, cabConfirmSignal, staffTimeSignal, vendorSignal, propertiesInitialTab, jumpToCountId, setJumpToCountId, liveGroupFilter, liveEmbeddedSearch, plSubView, jumpToLiveSaleTab, jumpToCustomersTab, customerSearchText, vendorSearchText, fixedCategoryIds, uk, ch, showAnalytics, items, loadItems, globalFlags, violationCounts, openerViolations, assignments, deadlines, assignedBy, assignedOn, vSettings, cabFlagsCount, staffTimesFlagsCount, dressFlagsCount, lossByDateFlagsCount, expensesFlagsCount, customersFlagsCount, setCustomersFlagsCount, vendorsFlagsCount, setVendorsFlagsCount, personal, pickLossView, goToViolation, groups, role, username, showFlags, canManage, rolePermissions, paneOrder, setPaneOrder, paneLabels, setPaneLabels, paneGroups, setPaneGroups, paneHidden, setPaneHidden, combinedCashItems, canSeeTeam, canSeeUsers, canViewPortalAs, myStaffName, viewingName, routablePages, liveCountRecords, liveCountsItems, liveViewingCountRecords, liveSaleFlagList, pickLiveFlag, pickPL, goItemsMode, goCountMode, goLossSubView, renderLossesByDateTable, renderLossesByItemsTable, renderCostGteSpTable, renderSoldBelowCostTable } = h
  return (<><div className="relative flex-1 min-h-0 overflow-y-auto">
        {<HubScrollArea h={h} />}
        {addForm === 'item'    && outerTab === 'loss' && lossView === 'items'    && <div className="px-4"><NewItemForm    onSuccess={() => { setAddForm(null); loadItems() }} /></div>}
        {outerTab === 'loss' && lossView === 'pl' && (
          <TabErrorBoundary>
            <div className="flex-1 min-h-0 flex flex-col">
              {/* P&L's own small sub-nav -- the actual report, plus Loss by
                  Date/Loss by Items/Net Loss moved here from the Count tab
                  (see pickPL/plSubView) since they're a financial-loss
                  concern, not a counting one. Reuses the same
                  renderLossesByDateTable/renderLossesByItemsTable Count used
                  to call -- these two functions don't depend on anything
                  Sale-mode-specific, just liveCountRecords (fetched via
                  liveViewingCountRecords, which already covers this case).
                  Cost >= Selling Price/Sold Below Cost moved here from the
                  Sales tab's own violations row for the same reason -- both
                  are an actual per-sale loss rather than a data-hygiene gap
                  (see renderCostGteSpTable/renderSoldBelowCostTable). */}
              {plSubView !== 'pl' && (
                <div className="flex gap-1.5 overflow-x-auto border-b border-gray-200 bg-white px-2 py-1.5" role="tablist" aria-label="Goods loss">
                  {([['loss_by_date', 'By date'], ['loss_by_items', 'By items'], ['net_loss', 'Net loss'], ['cost_gte_sp', 'ACP above SP'], ['sold_below_cost', 'Sold below cost']] as const).map(([k, l]) => (
                    <button key={k} type="button" role="tab" aria-selected={plSubView === k} onClick={() => h.goLossSubView(k as never)} className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[12px] font-bold ${plSubView === k ? 'bg-[#14213D] text-white' : 'bg-gray-100 text-gray-700'}`}>{l}</button>
                  ))}
                </div>
              )}
              {plSubView === 'pl' ? <><PageToolbar grow={false} inlineClassName="flex justify-end px-2 py-1"><PageGuide page="pl" /></PageToolbar><ProfitLossTab /></> :
                plSubView === 'loss_by_date' ? <>{lossLawsBar}{renderLossesByDateTable()}</> :
                plSubView === 'loss_by_items' ? <>{lossLawsBar}{renderLossesByItemsTable()}</> :
                plSubView === 'net_loss' ? <>{lossLawsBar}{renderLossesByItemsTable(true)}</> :
                plSubView === 'cost_gte_sp' ? <>{lossLawsBar}{renderCostGteSpTable()}</> :
                <>{lossLawsBar}{renderSoldBelowCostTable()}</>}
            </div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'vendors' && (
          <TabErrorBoundary>
            <div className="px-4 pt-2 space-y-2"><ListOrClassic id="vendors" list={openClassic => <HubVendorsList onClassic={openClassic} />} classic={q => <VendorsPage openAddSignal={vendorSignal} initialSearch={q || vendorSearchText} onFlagCountChange={setVendorsFlagsCount} />} /></div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'customers' && (
          <TabErrorBoundary>
            <div className="px-4 pt-2 space-y-2">
              <ListOrClassic id="customers" list={openClassic => <HubCustomersList onClassic={openClassic} />} classic={q => <CustomersPage initialSearch={q || customerSearchText} onFlagCountChange={setCustomersFlagsCount} />} />
            </div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'counts' && (
          <TabErrorBoundary>
            <div className="px-4 pt-2 space-y-2">
              <CountsTab items={liveCountsItems} groupFilter={liveGroupFilter} search={liveEmbeddedSearch} violation={null}
                onFixRecords={(view) => { if (view === 'sales') jumpToLiveSaleTab('sales'); else if (view === 'bills') jumpToLiveSaleTab('bills') }}
                jumpToCountId={jumpToCountId} onJumpDone={() => setJumpToCountId(null)}
                onClearFilters={() => { h.setLiveGroupFilter(null); h.setLiveEmbeddedSearch('') }} />
            </div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'home' && (
          <TabErrorBoundary>
            <div className="px-4 pt-2"><TodayContent /></div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'dailySummary' && (
          <TabErrorBoundary>
            <DailySummaryTab />
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'purchaseOrders' && (
          <TabErrorBoundary>
            <div className="px-4 pt-4 space-y-2"><div className="flex justify-end gap-2"><button type="button" onClick={() => window.dispatchEvent(new CustomEvent('po-new'))} className="rounded-md bg-blue-600 px-3 py-1 text-[13px] font-bold text-white">＋ Order</button><button type="button" onClick={() => window.dispatchEvent(new CustomEvent('po-reconcile'))} className="rounded-md bg-gray-100 px-3 py-1 text-[13px] font-bold text-gray-700">Check vs Bills</button></div><HubBillsList h={h} mode="orders" onClassic={() => {}} /></div>
          </TabErrorBoundary>
        )}
        {/* Settings' own non-navigation row (see SettingsPane.tsx) -- now a
            real content destination like everything else in Settings,
            rather than an inline widget crammed into the narrow pane itself. */}
        {outerTab === 'loss' && lossView === 'settings' && (
          <TabErrorBoundary>
            <SettingsHome canEdit={isOwnerLevel(h.session?.user as never)}
              viewing={h.myStaffName ? { names: [h.myStaffName, ...STAFF_ROSTER.filter(n => n.toLowerCase() !== h.myStaffName!.toLowerCase())], current: h.viewingName, pick: h.pickViewing } : undefined}
              pages={[
                ...(((h as never as { canSeeUK?: boolean }).canSeeUK) ? [{ icon: '🇬🇧', label: 'UK', detail: 'Open the UK section', onClick: () => h.changeTab('uk') }] : []),
                ...(((h as never as { canSeeCHTab?: boolean }).canSeeCHTab) ? [{ icon: '🏢', label: 'C&H', detail: 'Open the C&H section', onClick: () => h.changeTab('ch') }] : []),
                ...(h.canManage ? STAFF_ADMIN_TEAM_ITEMS.map(t => ({ icon: t.icon, label: t.label.replace('Private ', ''), detail: t.key === 'teamPayslips' ? 'Every staff member\'s pay' : 'Every staff member\'s bio and bank details', onClick: () => h.pickLossView(t.key) })) : []),
                ...(h.canSeeUsers || h.canManage ? [{ icon: '🔐', label: 'Users & Roles', detail: 'Logins and what each role may open', onClick: () => h.pickLossView('users' as never) }] : []),
                ...(h.canViewPortalAs ? [{ icon: '👁', label: 'View Portal As', detail: 'See the app as a staff member sees it', onClick: () => h.pickLossView('viewPortalAs') }] : []),
                ...(h.canManage ? [{ icon: '↕️', label: 'Reorder & Rename Lists', detail: 'The order and names of the sidebar lists', onClick: () => h.pickLossView('reorderLists') },
                ] : []),
                // Every shop-wide setting the owner and Joe change, in one place (15 Dec 2026). Each one applies to everyone.
                ...(isOwnerLevel(h.session?.user as never) ? [
                  { icon: '📱', label: 'Bottom bar', detail: 'The order of the tabs, which show, and which only the owner and Joe see (padlock)', onClick: () => { window.dispatchEvent(new CustomEvent('open-bottom-bar-settings')) } },
                  { icon: '🔢', label: 'Automatic counting', detail: 'What Automatic means for Count every: dormant, shop use, steady items, and the usual days', onClick: () => { window.dispatchEvent(new CustomEvent('open-count-criteria')) } },
                  { icon: '📆', label: 'Today strip on Live', detail: 'The strip of today\'s tasks above the list on Live (off by default: they are in To do and Waiting)', onClick: () => { void (async () => { const on = window.confirm('Show the Today strip on Live?\n\nOK = show it, Cancel = hide it.'); const r = await fetch('/api/shop-settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ liveTodayStrip: on }) }).catch(() => null); if (!r || !r.ok) { window.alert('Could not save.'); return } window.dispatchEvent(new CustomEvent('live-today-strip-changed')) })() } },
                  { icon: '📝', label: 'Contract: conditions of service', detail: 'The conditions in every contract, and the employer line (Team > Contract)', onClick: () => { window.dispatchEvent(new CustomEvent('open-team', { detail: 'contract' })) } },
                  { icon: '🗂️', label: 'Adverts: Drive folders', detail: 'The Google Drive folders listed under Adverts > On Drive', onClick: () => { h.setShop({ tab: 'b:advertfiles' }) } },
                  { icon: '🏷️', label: 'Property types', detail: 'Add a kind of property (Printer, Computer...)', onClick: () => { void addPropertyType() } },
                  { icon: '📅', label: 'Missing times counted from', detail: 'The first day the Time page counts missing staff times from', onClick: () => { void setTimesFrom() } },
                ] : []),
                ...(isOwnerLevel(h.session?.user as never) ? [{ icon: '🧑‍🤝‍🧑', label: 'Top row', detail: 'What each photo box at the top shows: sales, points, time bar, initials, waiting count', onClick: () => { window.dispatchEvent(new CustomEvent('open-top-row-settings')) } }] : []),
                ...(isOwnerLevel(h.session?.user as never) ? [{ icon: '👥', label: 'Team box name', detail: 'The name of the box at the end of the top row and of the Team page (default Team)', onClick: () => { void renameTeam() } }] : []),
                ...(isOwnerLevel(h.session?.user as never) ? [{ icon: '⏱️', label: 'Activity times', detail: 'The minutes each activity counts for in everyone\'s worked time', onClick: () => h.pickLossView('activityDurations') }] : []),
                ...(isOwnerLevel(h.session?.user as never) ? [{ icon: '🔔', label: 'Push devices', detail: 'Which phones and computers get notifications', onClick: () => h.openEmbed('/notifications') }] : []),
                ...(h.canSeeCash && h.isOwnerOrJoe ? [{ icon: '🏷️', label: 'Barcode labels', detail: 'Print item barcode labels', onClick: () => h.openEmbed('/barcode-labels') }] : []),
              ]} />
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'viewPortalAs' && (
          <TabErrorBoundary>
            <div className="px-4 pt-4 max-w-sm space-y-3">
              <h1 className="text-lg font-bold text-gray-900">View Portal As</h1>
              <ViewPortalAsButton extraAllowed={canViewPortalAs} />
            </div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'reorderLists' && (
          <TabErrorBoundary>
            <div className="px-4 pt-4 max-w-sm space-y-2">
              <ReorderListsPanel cashItems={combinedCashItems} manageItems={MANAGE_LIST_ITEMS} staffItems={STAFF_TEAM_ITEMS}
                paneOrder={paneOrder} setPaneOrder={setPaneOrder} paneLabels={paneLabels} setPaneLabels={setPaneLabels}
                paneGroups={paneGroups} setPaneGroups={setPaneGroups} paneHidden={paneHidden} setPaneHidden={setPaneHidden} />
            </div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'activityDurations' && (
          <TabErrorBoundary>
            <div className="px-4 pt-4 max-w-sm">
              <ActivityDurationsPanel group="cash" />
            </div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'propCosts' && (
          <TabErrorBoundary>
            <div className="pt-1 sm:px-4 sm:pt-2"><HubPropCosts /></div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'properties' && (
          <TabErrorBoundary>
            <div className="pt-1 sm:px-4 sm:pt-2"><HubPropertiesList /></div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && MANAGE_VIEW_KEYS.has(lossView) && lossView !== 'properties' && (
          <TabErrorBoundary>
            <GronyManageContent view={lossView as ManageView}
              canManage={canManage} categoryIds={fixedCategoryIds}
              openerViolations={openerViolations}
              assignments={assignments} deadlines={deadlines} assignedBy={assignedBy} assignedOn={assignedOn} vSettings={vSettings}
              onGoToViolation={goToViolation}
              onSelectCheckType={(key) => pickLossView(key)}
              missingClosingReportsCount={globalFlags?.missingClosingReports?.length ?? 0}
              onOpenStaff={() => pickLossView('teamTimes')}
              propertiesInitialTab={propertiesInitialTab} />
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && isStaffView(lossView) && (
          <TabErrorBoundary>
            {lossView.startsWith('staffMember_') ? (
              // Individual staff member personal page
              (() => {
                const staffName = lossView.substring('staffMember_'.length)
                return (
                  <StaffMemberPersonalTab
                    staffName={staffName} username={username} role={role}
                    canManage={canManage} staffRoster={STAFF_ROSTER}
                    routablePages={routablePages} categoryIds={fixedCategoryIds} />
                )
              })()
            ) : myStaffName ? (
              // key forces a full remount whenever the logged-in identity
              // changes (e.g. an admin switching "View as" between staff
              // without leaving this tab) -- a stale identity could
              // otherwise leak into TimesTab/PayslipsTab's own local
              // state across accounts.
              <>
                <StaffContent key={myStaffName} view={lossView as StaffView}
                  viewingName={viewingName} role={role} username={username}
                  canSeeTeam={canSeeTeam || lossView === 'teamTimes'} canSeeUsers={canSeeUsers} canSeeRoles={canManage} canManage={canManage}
                  staffRoster={STAFF_ROSTER} routablePages={routablePages} categoryIds={fixedCategoryIds}
                  openAddSignal={staffTimeSignal} />
              </>
            ) : (
              <p className="py-10 text-center text-gray-400 text-sm px-4">No staff profile is set up for your account.</p>
            )}
          </TabErrorBoundary>
        )}
        {(outerTab === 'uk' || outerTab === 'ch') && <HubAreaTopMenu h={h} />}
        {outerTab === 'uk' && (
          <TabErrorBoundary><UKTab uk={uk} rolePermissions={rolePermissions} /></TabErrorBoundary>
        )}
        {outerTab === 'ch' && (
          <TabErrorBoundary><CHTab view={lossView as CHView} childData={ch} rolePermissions={rolePermissions} /></TabErrorBoundary>
        )}
        {outerTab === 'today' && addForm !== 'expense' && (
          <TabErrorBoundary>
            <div className="h-full overflow-y-auto px-4 space-y-2 pt-2">
              <MyAssignmentsSummary assignments={assignments} deadlines={deadlines} />
              <TodayContent />
            </div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'expenseOrders' && (
          <TabErrorBoundary>
            <div className="flex-1 overflow-y-auto min-h-0"><ExpenseOrdersPanel /></div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'cab' && <>
          <PageToolbar grow={false} inlineClassName="flex justify-end px-2 py-1"><PageGuide page="cab" /></PageToolbar><CABTab openConfirmSignal={cabConfirmSignal} /></>}
        {/* Items pill selected -> ItemsTab's filtered fix view; otherwise the
            submenu's normal content (LossTab). Same swap pattern for
            Sales/Counts/Feed below -- each of those already knows how to
            render its own filtered view when handed a matching violation
            key (SalesTab/CountsTab), or via the kind prop (LossFeedTab). */}
        {outerTab === 'loss' && lossView === 'items' && itemsExtraView === 'aliasWide' && (
          <TabErrorBoundary>
            <div className="px-4 pt-4 space-y-2"><AliasWidePage /></div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'items' && itemsExtraView === 'serviceMatches' && (
          <TabErrorBoundary>
            <div className="px-4 pt-4 space-y-2"><ServiceMatchesPage /></div>
          </TabErrorBoundary>
        )}
        {outerTab === 'loss' && lossView === 'items' && itemsExtraView === 'gmcPacks' && (
          <TabErrorBoundary>
            <GmcPacksPage />
          </TabErrorBoundary>
        )}
        {showAnalytics && outerTab === 'loss' && lossView === 'items' && itemsExtraView === 'none' && (
          <TabErrorBoundary>
            <div className="px-3 pt-3">
              <ItemsAnalyticsSection />
              <ViolationsAnalyticsSection />
            </div>
          </TabErrorBoundary>
        )}
          </div></>)
}
