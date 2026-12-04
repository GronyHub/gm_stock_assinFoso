'use client'
import { ConfirmBankMenuItem } from '../_components/DayMoney'
import { isOwnerLevel } from '@/lib/roles'
import PageToolbar from '@/lib/pageToolbar'
import PageGuide, { LawsSheet } from '@/components/PageGuide'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useSlotEl } from '@/lib/engineSlots'
import { areaForGuide } from '@/lib/lawAreas'
import type { HubCtx } from './useHubState'
import HubLogAnalytics from './HubLogAnalytics'

export default function HubLogMode({ h }: { h: HubCtx }) {
  const [lawsOpen, setLawsOpen] = useState(false)   // the Sales Log's Laws sheet (Rules, Done, Not done)
  const { liveExpanded, setLiveExpanded, liveMode, items, salesFlagsCount, session, rcptSelect, setRcptSelect, setRcptSel, setMiOn, setMiDate, liveReconcilingTaps, setLiveNewEntryOpen, liveRootClassName, liveLogShowAnalytics, setLiveLogShowAnalytics, logPeriod, setLogPeriod, logShowW, setLogShowW, logShowG, setLogShowG, logBarsOnly, setLogBarsOnly, logFlag, setLogFlag, logFlagsData, logYears, reconcileUndoneTaps, renderModeToggleRow } = h
  const lead = useSlotEl('title')   // on a phone the controls sit at the right of the list's dark title strip, so the chips keep a whole row to themselves
  const compact = !!lead
  const [menu, setMenu] = useState<'add' | 'more' | null>(null)   // the + and ⋯ menus are drawn on the page itself (a portal), so the dark title strip can never hide them
  const closeMenu = () => setMenu(null)
  const menuCls = compact ? 'absolute inset-x-3 bottom-20 max-h-[65vh] overflow-y-auto rounded-xl border border-gray-200 bg-white text-[14px] shadow-xl' : 'absolute right-4 top-24 w-56 overflow-hidden rounded-xl border border-gray-200 bg-white text-[14px] shadow-xl'
  const menuPortal = (<>
    {menu && typeof document !== 'undefined' ? createPortal(
      <div className="fixed inset-0 z-[95] bg-black/20" onClick={closeMenu}>
        <div className={menuCls} onClick={e => e.stopPropagation()}>
          {menu === 'add' ? (<>
            {h.logLens === 'sales' && <button type="button" className="block w-full px-4 py-3 text-left hover:bg-gray-50" onClick={e => { closeMenu(); setMiDate(new Date(Date.now() - 86400000).toISOString().slice(0, 10)); setMiOn(true) }}>Sale for a past day</button>}
            {h.logLens === 'sales' && <button type="button" className="block w-full border-t border-gray-100 px-4 py-3 text-left hover:bg-gray-50" onClick={e => { closeMenu(); setLiveNewEntryOpen(true) }}>New log entry</button>}
            {h.logLens === 'sales' && <button type="button" className="block w-full border-t border-gray-100 px-4 py-3 text-left hover:bg-gray-50" onClick={e => { closeMenu(); setRcptSelect(v => !v); setRcptSel(new Set()) }}>{rcptSelect ? 'Cancel receipt' : 'Receipt from sales…'}</button>}
            <ConfirmBankMenuItem onPick={() => closeMenu()} />
            {areaForGuide('log') && <><button type="button" className="block w-full border-t border-gray-100 px-4 py-3 text-left hover:bg-gray-50" onClick={e => { closeMenu(); setLawsOpen(true) }}>📜 Laws for this page</button>{lawsOpen && <LawsSheet areaKey={areaForGuide('log')!.key} label={areaForGuide('log')!.label} onClose={() => setLawsOpen(false)} />}</>}
          </>) : (<>
            {h.logLens === 'sales' && <button type="button" className="block w-full px-4 py-3 text-left hover:bg-gray-50" onClick={e => { closeMenu(); setLogFlag(logFlag === 'history' ? '' : 'history') }}>{logFlag === 'history' ? 'Hide change history' : 'Change history'}</button>}
            <button type="button" className="block w-full border-t border-gray-100 px-4 py-3 text-left hover:bg-gray-50" onClick={e => { closeMenu(); setLiveLogShowAnalytics(a => !a) }}>{liveLogShowAnalytics ? 'Hide analytics' : 'Analytics'}</button>
          </>)}
        </div>
      </div>, document.body) : null}
    {lawsOpen && areaForGuide('log') && <LawsSheet areaKey={areaForGuide('log')!.key} label={areaForGuide('log')!.label} onClose={() => setLawsOpen(false)} />}
  </>)
  const controls = (
<div className={compact ? 'flex shrink-0 items-center gap-1' : 'flex w-full flex-col gap-2 sm:max-w-md sm:ml-auto'}>
      <div className={compact ? 'contents' : 'flex items-center gap-2'}>
        <select value={logPeriod.y ?? ''} onChange={e => setLogPeriod({ y: e.target.value ? Number(e.target.value) : null, m: null })} aria-label="Period"
          className={compact ? 'w-[86px] shrink-0 rounded-md border border-gray-300 bg-white py-1 pl-1 text-[12px] font-medium text-gray-800' : 'min-w-0 flex-1 rounded-lg border border-gray-300 bg-white p-2 text-[14px] font-medium text-gray-800'}>
          <option value="">{compact ? '90 days' : 'Last 90 days'}</option>
          {logYears.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
        {/* What kind of sales: customers' (WIC), internal use (GMC) or both. One choice instead of two switches. */}
        {h.logLens === 'sales' && <select value={logShowW && logShowG ? 'all' : logShowG ? 'gmc' : 'wic'} onChange={e => { const v = e.target.value; setLogShowW(v !== 'gmc'); setLogShowG(v !== 'wic') }} aria-label="Sales to show"
          className={compact ? 'w-[54px] shrink-0 rounded-md border border-gray-300 bg-white py-1 pl-1 text-[12px] font-semibold text-gray-800' : 'w-[86px] shrink-0 rounded-lg border border-gray-300 bg-white p-2 text-[14px] font-semibold text-gray-800'}>
          <option value="all">All</option>
          <option value="wic">WIC</option>
          <option value="gmc">GMC</option>
        </select>}
        {/* Totals (day bars only) is for the wide table; the phone list already shows each day as a total and has Expand / Collapse. */}
        <button type="button" aria-pressed={logBarsOnly} onClick={() => setLogBarsOnly(v => !v)} className={`hidden shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-[13px] font-semibold sm:block ${logBarsOnly ? 'bg-green-600 text-white' : 'bg-white text-gray-700'}`}>Totals</button>
        <button type="button" aria-label="Add" onClick={() => setMenu(m => (m === 'add' ? null : 'add'))} className={compact ? 'flex h-7 min-w-[28px] cursor-pointer list-none items-center justify-center rounded-md bg-green-100 px-2 text-[14px] font-bold text-green-800 [&::-webkit-details-marker]:hidden' : 'flex min-h-[40px] cursor-pointer list-none items-center rounded-lg bg-green-100 px-3 text-[13px] font-semibold text-green-800 [&::-webkit-details-marker]:hidden'}>{compact ? '＋' : '＋ Add'}</button>
        <button type="button" aria-label="More" onClick={() => setMenu(m => (m === 'more' ? null : 'more'))} className={compact ? 'flex h-7 min-w-[28px] cursor-pointer list-none items-center justify-center rounded-md bg-gray-100 text-base text-gray-700 [&::-webkit-details-marker]:hidden' : 'flex min-h-[40px] min-w-[40px] cursor-pointer list-none items-center justify-center rounded-lg bg-gray-100 text-lg text-gray-700 [&::-webkit-details-marker]:hidden'}>⋯</button>
      </div>
      {logPeriod.y && (
        <select value={logPeriod.m ?? ''} onChange={e => setLogPeriod(p => ({ ...p, m: e.target.value ? Number(e.target.value) : null }))} aria-label="Month"
          className={compact ? 'w-[84px] shrink-0 rounded-md border border-gray-300 bg-white py-1 pl-1 text-[12px] font-medium text-gray-800' : 'min-w-0 rounded-lg border border-gray-300 bg-white p-2 text-[14px] font-medium text-gray-800'}>
          <option value="">Whole year</option>
          {['January','February','March','April','May','June','July','August','September','October','November','December'].map((mn, i) => <option key={mn} value={i + 1}>{mn}</option>)}
        </select>
      )}
      {logFlag && logFlag !== 'history' && <button type="button" onClick={() => setLogFlag('')} className={compact ? 'shrink-0 rounded-md bg-red-600 px-2 py-1 text-[12px] font-bold text-white' : 'self-start rounded-lg bg-red-600 px-3 py-1.5 text-[13px] font-bold text-white'}>Flag filter on ✕</button>}
    </div>
  )
  return (<>{menuPortal}{liveMode === 'log' && (
            <div className={liveRootClassName}>
              {/* "Large screen" makes this root `fixed inset-0`, covering
                  this component's own top green bar/footer -- still mounted
                  underneath, just visually hidden. This floating button is
                  the actual way back out, reachable regardless of which mode
                  is showing or how far the content underneath has scrolled. */}
              {liveExpanded && (
                <button
                  type="button"
                  onClick={() => setLiveExpanded(false)}
                  title="Exit large screen"
                  className="fixed top-2 right-2 z-[60] w-8 h-8 rounded-full bg-gray-900/80 text-white text-sm font-bold flex items-center justify-center shadow-lg hover:bg-gray-900 transition"
                >
                  ✕
                </button>
              )}
              {renderModeToggleRow()}
              {lead ? createPortal(controls, lead) : (
                <PageToolbar inline={liveExpanded} grow={false} inlineClassName="flex items-center justify-end px-1.5 py-1 border-b border-gray-100 gap-2">
                  {controls}
                </PageToolbar>
              )}
              {<HubLogAnalytics h={h} />}
            </div>
          )}</>)
}
