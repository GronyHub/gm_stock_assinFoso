'use client'
import { usePropertyTypes, propertyTypesNow, canEditPropertyTypesNow, addPropertyType, NEW_TYPE, propertyChecksNow, savePropertyChecks, propertyLeaveOutNow } from '@/lib/usePropertyTypes'
import { kindsFor, SPACE } from '@/lib/propertyKinds'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { c0, c2, dash, dropJson, how, useJson, InlineField, patchRecord } from './HubListKit'
import { useSession } from 'next-auth/react'
import { isOwnerLevel } from '@/lib/roles'
import PropertyCheckSheet from './PropertyCheckSheet'
import PropertyLeaveOutSheet from './PropertyLeaveOutSheet'
import { TypeFilterSheet, AccountsSheet, AddPropertySheet } from './PropertyFilterSheets'
import { byGroupOrName, isLeftOut } from '@/lib/propertyLeaveOut'
import PropertyTasks from './PropertyTasks'
import PropertyPhoto from './PropertyPhoto'
import ExpenseForm from '../../expenses/ExpenseForm'
import SplitParts from '../../expenses/SplitParts'
import ArchivedSheet from './ArchivedSheet'
import PropertyShopChecksSheet from './PropertyShopChecksSheet'
import SetGroupSheet, { type GroupRow } from './SetGroupSheet'

// Properties: the equipment the shop owns, on the shared list engine. Date bought first, then the property's name. Everyone can see it and keep its state up to date
// (status, available, working, where, why); what it cost is shown. The money side (the expense that bought it) lives in Expenses, so nothing is repeated here.
// Stock used up in the shop (envelopes, staple pins...) is kept out of the list: the "Stock use" pill in the title bar shows it.
type Prop = {
  id: number; acquired_date: string | null; name: string; acquired_via: 'external_expense' | 'gmc_stock' | 'owned_before'; date_precision?: string | null; expense_id: number | null; amount: string | null
  property_status: string | null; property_type: string | null; availability: string | null; working: string | null; location: string | null
  not_working_reason: string | null; not_available_reason: string | null; stock_use?: boolean; avail_checked_at?: string | null; working_checked_at?: string | null; expense_account?: string | null; expense_description?: string | null
  last_check_at?: string | null; last_check_by?: string | null; last_check_result?: string | null; last_check_photo?: string | null; last_check_note?: string | null
  open_tasks?: number; next_due?: string | null; next_task?: string | null; coming_back?: boolean
  item_group?: string | null; keep_in_list?: boolean
  photo_url?: string | null
  vendor_name?: string | null
  check_kinds?: string[] | null; kind_checks?: Record<string, { at: string; by: string | null; result: string | null }> | null
}
// An ordinary expense (not a property) on the same list: a row with isExp, its vendor, who entered it, where it came from and whether it is related.
type Exp = { id: number; expense_date: string; expense_account: string; description: string | null; vendor_name: string | null; amount: string | number | null; is_property?: boolean; is_related_expense?: boolean; related_to_property_id?: number | null; related_group?: string | null; entered_by?: string | null; source?: string | null; source_sheet?: string | null }
type Row = { isExp?: boolean; xraw?: Exp; group?: string; vendor?: string; by?: string; source?: string; related?: boolean; key: string; date: string; name: string; type: string; acct?: string; cost: number | null; via: Prop['acquired_via']; prec: string; status: string; avail: string; working: string; location: string; reason: string; stockUse: boolean; availDue: boolean; workDue: boolean; availChk: string; workChk: string; isTotal?: boolean; n?: number; raw?: Prop; chkAt?: string; chkBy?: string; chkRes?: string; chkLate?: boolean; out?: boolean; tasks?: number; nextDue?: string; nextTask?: string; kinds?: { k: string; at: string; bad: boolean; late: boolean }[] }
const xRow = (e: Exp): Row => ({ key: 'x' + e.id, isExp: true, xraw: e, group: e.related_group ?? '', date: String(e.expense_date).slice(0, 10), name: e.description?.trim() || e.expense_account, type: '', acct: e.expense_account || '', cost: e.amount == null ? null : Number(e.amount), via: 'external_expense', prec: 'exact', status: '', avail: '', working: '', location: '', reason: '', stockUse: false, availDue: false, workDue: false, availChk: '', workChk: '', out: false, tasks: 0, nextDue: '', nextTask: '', chkAt: '', chkBy: '', chkRes: '', kinds: [], chkLate: false, vendor: e.vendor_name ?? '', by: e.entered_by ?? '', source: e.source_sheet ?? e.source ?? '', related: !!e.is_related_expense })
const MON = ['Ja', 'Fe', 'Ma', 'Ap', 'My', 'Jn', 'Jl', 'Au', 'Se', 'Oc', 'No', 'De']   // two-letter months: the date column stays narrow
const dayLabel = (iso: string) => { if (!iso) return '—'; const d = new Date(iso.slice(0, 10) + 'T00:00:00Z'); return `${d.getUTCDate()} ${MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}` }
const dateLabel = (iso: string, prec?: string | null) => { if (!iso) return 'Unknown'; const d = new Date(iso.slice(0, 10) + 'T00:00:00Z'); return prec === 'year' ? `about ${d.getUTCFullYear()}` : prec === 'month' ? `about ${MON[d.getUTCMonth()]} '${String(d.getUTCFullYear()).slice(2)}` : dayLabel(iso) }
const owned = (iso: string) => { if (!iso) return ''; const days = Math.floor((Date.now() - new Date(iso.slice(0, 10) + 'T00:00:00Z').getTime()) / 86400000); return days < 60 ? `${days}d` : days < 730 ? `${Math.round(days / 30.4)}mo` : `${(days / 365).toFixed(1)}y` }
const STATUS: Record<string, string> = { at_shop: 'At shop', not_at_shop: 'Away', spoilt: 'Written off' }
const LOCATIONS = Array.from({ length: 10 }, (_, i) => `Grony ${i + 1}`)
const NOT_WORKING_REASONS = ['Faulty - Needs Repair', 'Condemned - Beyond Repairs']
const NOT_AVAILABLE_REASONS = ['At the repairer', 'Taken for collection', 'Stolen', "At Grony's House", 'Spoilt and thrown away']
const flagCell = (on: boolean, tone = 'text-red-600') => (on ? <span className={`font-bold ${tone}`}>⚠</span> : dash)
const savePropRow = (r: Row, body: Record<string, unknown>) => patchRecord(`/api/properties/${r.raw!.id}`, body, ['/api/properties', '/api/expenses'])
// The Type picker's choices: the shop's list (Settings first: a shop setting), plus "+ New type…" for the owner and Joe.
const typeOptions = (): [string, string][] => [...propertyTypesNow().map(t => [t, t] as [string, string]), ...(canEditPropertyTypesNow() ? [[NEW_TYPE, '+ New type…'] as [string, string]] : [])]
let setChkFor: (p: Prop) => void = () => {}   // set by the list: the Check it button opens the check sheet
// Amounts in the list carry no ₵ sign: the Cost heading shows it once for the whole column.
const num0 = (v: number) => Math.round(v).toLocaleString('en-GH')
const num2 = (v: number) => v.toLocaleString('en-GH', { maximumFractionDigits: 2 })
// Staff names are shown as two letters: the first letters of the first two words ("Grony Multimedia" → GM), or the first two letters of a single name.
const initials = (s?: string | null) => { const w = (s ?? '').trim().split(/\s+/).filter(Boolean); if (!w.length) return ''; return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase() }
const COLS: Record<string, EngineCol<Row>> = {
  name: { align: 'left', label: 'Property', w: 130, tip: 'What it is', render: r => (r.isTotal ? null : <span className="block break-words font-bold leading-tight text-gray-900">{r.name}{!r.isExp && <> <span className="inline-block align-middle"><StateDots avail={r.avail} working={r.working} status={r.status} /></span></>}</span>), sort: r => (r.isTotal ? null : r.name.toLowerCase()) },
  // The state at a glance (31 Dec 2026): one dot per fact. Red: not available (away). Yellow: faulty. Green: available and working. Grey: not recorded.
  dots: { label: 'State', w: 40, tip: 'Green: available and working. Yellow: faulty. Red: away. Red and yellow: away and faulty (at repairs somewhere else). Grey: state not recorded yet.', render: r => (r.isTotal || r.isExp ? null : <StateDots avail={r.avail} working={r.working} status={r.status} />), sort: r => (r.isTotal || r.isExp ? null : (r.avail === 'not_available' ? 0 : 1) + (r.working === 'not_working' ? 0 : 2)) },
  acct: { align: 'left', label: 'Account', w: 110, tip: 'The expense account this property was paid from (Expenses). Blank for one owned before the app.', render: r => (r.isTotal || !r.acct ? null : <span className="block truncate text-gray-600">{r.acct}</span>), sort: r => (r.isTotal ? null : (r.acct ?? '').toLowerCase()) },
  type: { align: 'left', label: 'Type', w: 80, tip: 'The kind of equipment', render: r => (r.isTotal || r.isExp ? null : r.type ? <span className="block truncate text-gray-700">{r.type}</span> : r.raw ? <InlineField kind="select" placeholder="kind?" options={typeOptions()} save={async v => { const t = v === NEW_TYPE ? await addPropertyType() : v; return t ? savePropRow(r, { property_type: t }) : 'No type added.' }} /> : null), sort: r => (r.isTotal || r.isExp ? null : r.type.toLowerCase()) },
  cost: { label: '₵ Cost', w: 70, tip: 'What it cost, in cedis (₵). The amounts in this column are in cedis.', render: r => (r.cost == null ? dash : <span className={r.isTotal ? 'font-semibold text-blue-700' : 'text-gray-800'}>{r.isTotal ? num0(r.cost) : num2(r.cost)}</span>), sort: r => r.cost },
  status: { label: 'Status', w: 74, tip: 'At the shop, not at the shop, or spoilt', render: r => (r.isTotal || r.isExp ? null : <span className={r.status === 'at_shop' ? 'text-gray-700' : 'font-semibold text-red-600'}>{STATUS[r.status] ?? r.status}</span>), sort: r => (r.isTotal || r.isExp ? null : r.status) },
  avail: { label: 'Avail.', w: 56, tip: 'Whether it is available', render: r => (r.isTotal || r.isExp ? null : r.avail ? (r.avail === 'available' ? <span className="font-semibold text-emerald-700">Yes</span> : <span className="font-semibold text-red-600">Away</span>) : r.raw ? <InlineField kind="select" placeholder="here?" options={[['available', 'Available'], ['not_available', 'Away']]} save={v => savePropRow(r, { availability: v })} /> : dash), sort: r => (r.isTotal || r.isExp ? null : r.avail) },
  working: { label: 'Works', w: 54, tip: 'Whether it works', render: r => (r.isTotal || r.isExp ? null : r.working ? (r.working === 'working' ? <span className="font-semibold text-emerald-700">Yes</span> : <span className="font-semibold text-red-600">No</span>) : dash), sort: r => (r.isTotal || r.isExp ? null : r.working) },
  location: { align: 'left', label: 'Location', w: 120, tip: 'Where it is kept', render: r => (r.isTotal || r.isExp ? null : r.location ? <span className="block truncate text-gray-700">{r.location}</span> : r.raw && r.avail === 'available' ? <InlineField placeholder="where?" save={v => savePropRow(r, { location: v })} /> : dash), sort: r => (r.isTotal || r.isExp ? null : r.location.toLowerCase()) },
  reason: { align: 'left', label: 'Reason', w: 170, tip: 'Why it is away or not working', render: r => (r.isTotal || r.isExp ? null : r.reason ? <span className="block truncate text-gray-700">{r.reason}</span> : r.raw && noReason(r) ? <InlineField placeholder="why?" save={v => savePropRow(r, r.working === 'not_working' ? { notWorkingReason: v } : { notAvailableReason: v })} /> : dash) },
  origin: { align: 'left', label: 'Origin', w: 90, tip: 'Bought with an expense, or taken from GMC stock', render: r => (r.isTotal || r.isExp ? null : r.via === 'gmc_stock' ? <span className="text-purple-700">GMC stock</span> : r.via === 'owned_before' ? <span className="text-gray-600">Owned before</span> : <span className="text-gray-700">Bought</span>), sort: r => (r.isTotal || r.isExp ? null : r.via) },
  owned: { label: 'Owned', w: 60, tip: 'How long we have had it', render: r => (r.isTotal || r.isExp ? null : <span className="text-gray-600">{owned(r.date)}</span>), sort: r => (r.isTotal || r.isExp ? null : r.date) },
  check: { label: 'Last check', w: 120, align: 'left', tip: 'The last check of this property: OK or Faulty, when and by whom. Tap to check it now, with a note and a photo.', render: r => (r.isTotal || r.isExp || !r.raw ? null : <button type="button" onClick={e => { e.stopPropagation(); r.raw && setChkFor(r.raw) }} className="!min-h-0 !min-w-0 block w-full truncate rounded px-0.5 text-left text-[11px] font-semibold">{r.chkAt ? <span className={r.chkRes === 'faulty' ? 'text-red-700' : 'text-emerald-700'}>{r.chkRes === 'faulty' ? '⚠ Faulty' : '✓ OK'} · {dayLabel(r.chkAt)}</span> : <span className="text-blue-700 underline">Check it</span>}</button>), sort: r => (r.isTotal || r.isExp ? null : r.chkAt ?? '') },
  kinds: { align: 'left', label: 'Checked for', w: 170, tip: 'The kinds of check it has. Green: checked in time. Red: not checked in time, or the last one was not OK.', render: r => (r.isTotal || r.isExp ? null : r.kinds?.length ? <span className="block truncate text-[11px] font-semibold">{r.kinds.map((x, i) => <span key={x.k} className={x.bad || x.late ? 'text-red-600' : 'text-emerald-700'}>{i ? ', ' : ''}{x.k}</span>)}</span> : dash), sort: r => (r.isTotal || r.isExp ? null : (r.kinds ?? []).filter(x => x.bad || x.late).length) },
  chkby: { align: 'left', label: 'Chk by', w: 50, tip: 'Who made the last check (two letters: the initials of the name)', render: r => (r.isTotal || r.isExp ? null : r.chkBy ? <span className="block truncate text-gray-700">{initials(r.chkBy)}</span> : dash), sort: r => (r.isTotal || r.isExp ? null : r.chkBy ?? '') },
  tasks: { label: 'Tasks', w: 64, tip: 'How many one-off tasks are open for this property. Tap the property to see them.', render: r => (r.isTotal || r.isExp ? null : r.tasks ? <span className={`font-bold ${taskLate(r.nextDue ?? '') ? 'text-red-600' : 'text-blue-700'}`}>{r.tasks}</span> : dash), sort: r => (r.isTotal || r.isExp ? null : r.tasks ?? 0) },
  nexttask: { align: 'left', label: 'Next task', w: 130, tip: 'The open task that is due first', render: r => (r.isTotal || r.isExp ? null : r.nextTask ? <span className="block truncate text-gray-800">{r.nextTask}</span> : dash), sort: r => (r.isTotal || r.isExp ? null : (r.nextTask ?? '').toLowerCase()) },
  taskdue: { label: 'Task due', w: 86, tip: 'When the next task is due. Red: late.', render: r => (r.isTotal || r.isExp ? null : r.nextDue ? <span className={taskLate(r.nextDue) ? 'font-bold text-red-600' : 'text-gray-700'}>{dayLabel(r.nextDue.slice(0, 10))}{r.nextDue.length > 10 ? ` ${r.nextDue.slice(11)}` : ''}</span> : dash), sort: r => (r.isTotal || r.isExp ? null : r.nextDue ?? '') },
  availdue: { label: 'Avail. due', w: 120, tip: 'Fix task: availability not confirmed since Thursday', render: r => (r.isTotal || r.isExp ? null : flagCell(r.availDue, 'text-orange-600')) },
  workdue: { label: 'Working due', w: 130, tip: 'Fix task: working / repair not confirmed since Thursday', render: r => (r.isTotal || r.isExp ? null : flagCell(r.workDue, 'text-orange-600')) },
  notype: { label: 'Type', w: 52, tip: 'Fix task: no type', render: r => (r.isTotal || r.isExp ? null : flagCell(!r.type)) },
  noloc: { label: 'No location', w: 110, tip: 'Fix task: available, but no location', render: r => (r.isTotal || r.isExp ? null : flagCell(r.avail === 'available' && !r.location, 'text-orange-600')) },
  noreason: { label: 'No reason', w: 110, tip: 'Fix task: away or not working, with no reason', render: r => (r.isTotal || r.isExp ? null : flagCell(noReason(r), 'text-orange-600')) },
  vendor: { align: 'left', label: 'Vendor', w: 160, tip: 'Who was paid. Tap to change it: for a property, the expense that bought it changes too.', render: r => (r.isTotal ? null : r.isExp ? (r.xraw ? <InlineField placeholder={r.vendor || 'who was paid?'} save={v => patchRecord(`/api/expenses/${r.xraw!.id}`, { vendor_name: v }, ['/api/expenses', '/api/properties'])} /> : dash) : r.raw ? <InlineField placeholder={r.vendor || 'who was paid?'} save={v => patchRecord(`/api/properties/${r.raw!.id}`, { vendor_name: v }, ['/api/properties', '/api/expenses'])} /> : dash), sort: r => (r.isTotal ? null : (r.vendor ?? '').toLowerCase()) },
  by: { label: 'By', w: 44, tip: 'Who entered the expense (two letters: the initials of the name)', render: r => (r.isTotal || !r.isExp ? null : <span className="text-gray-600">{initials(r.by) || '—'}</span>) },
  source: { label: 'Source', w: 120, tip: 'Where the expense record came from', render: r => (r.isTotal || !r.isExp ? null : <span className="block truncate text-gray-500">{r.source || '—'}</span>) },
  group: { align: 'left', label: 'Group', w: 140, tip: 'The group a related expense belongs to (for example Dampers). Every related expense has one.', render: r => (r.isTotal || !r.isExp ? null : r.group ? <span className="block truncate text-gray-800">{r.group}</span> : r.related ? <span className="font-bold text-red-600">none</span> : dash), sort: r => (r.isTotal || !r.isExp ? null : (r.group ?? '').toLowerCase()) },

}
// Every Thursday staff confirm whether each property is available, and whether it works or needs repair. The week starts on Thursday: a property is due until someone confirms it.
const thursdayStart = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - 4 + 7) % 7)); return d.getTime() }
const isDue = (chk: string | null | undefined, acquired: string | null) => { const t = thursdayStart(); if (acquired && new Date(String(acquired).slice(0, 10) + 'T00:00:00Z').getTime() >= t) return false; return !chk || new Date(chk).getTime() < t }
// Each kind of check of a property: when it was last done, whether it was not OK, and whether it is late (never checked counts from the day we got it).
const kindState = (p: Prop, s: ReturnType<typeof propertyChecksNow>, days: number) => kindsFor(s, p.property_type, p.check_kinds).map(k => { const c = p.kind_checks?.[k]; const t = new Date(c?.at ?? (p.acquired_date ? String(p.acquired_date).slice(0, 10) + 'T00:00:00Z' : 0)).getTime(); return { k, at: c?.at ?? '', bad: c?.result === 'faulty', late: Date.now() - t > days * 86400000 } })
const isSpace = (p: Prop) => p.property_type === SPACE   // a part of the shop: it cannot be away, so the Thursday checks, State and Location do not apply
const isOut = (p: Prop) => p.availability === 'not_available' && !!p.coming_back
const taskLate = (d: string) => { const n = new Date().toISOString(); return !!d && (d.slice(0, 10) < n.slice(0, 10) || (d.slice(0, 10) === n.slice(0, 10) && d.length > 10 && d.slice(11) <= n.slice(11, 16))) }
const chkLabel = (chk: string, due: boolean) => (!chk ? <span className="font-bold text-red-600">never</span> : <span className={due ? 'font-semibold text-orange-600' : 'text-emerald-700'}>{dayLabel(chk)}</span>)
const noReason = (r: Row) => (r.avail === 'not_available' || r.working === 'not_working') && !r.reason
// Every column stands on its own: the Pages and columns sheet lists each one, so each can be ticked and moved separately.
const PAGES: EnginePage[] = [
  // Three pages of about seven columns each, so every column is wide enough to read on a phone. Swipe sideways to move between them; the property name stays on each page.
  { title: 'Money', line: 'What it cost, who was paid, and who entered it. Tap a column heading to read what it is.', keys: ['name', 'cost', 'vendor', 'by', 'source'], how: [] },
  { title: 'Account and group', line: 'The expense account, the related group, where it came from and how long we have had it.', keys: ['name', 'acct', 'group', 'origin', 'owned'], how: [] },
  { title: 'Place', line: 'Where it is kept, and why it is away or not working.', keys: ['name', 'location', 'noloc', 'reason', 'noreason'], how: [] },
  { title: 'Checks', line: 'The last check, who made it, and the kinds of check.', keys: ['name', 'tasks', 'check', 'chkby', 'kinds'], how: [] },
  { title: 'Due this week', line: 'Thursday confirmations still due.', keys: ['name', 'availdue', 'workdue'], how: [] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const BASE_CHIPS: EngineChip<Row>[] = [
  { key: 'availdue', level: 'flag', kind: 'flag', label: 'Confirm available', test: r => !r.isTotal && !r.isExp && r.availDue, fix: fix('Confirm: is it still available?', 'Every Thursday. Tap a property and confirm it, or say it is away.', ['name', 'avail', 'location', 'availchk']) },
  { key: 'workdue', level: 'flag', kind: 'flag', label: 'Confirm working', test: r => !r.isTotal && !r.isExp && r.workDue, fix: fix('Confirm: does it work?', 'Every Thursday. Tap a property and confirm it works, or that it needs repair.', ['name', 'working', 'reason', 'workchk']) },
  { key: 'noavail', level: 'flag', kind: 'flag', label: 'No state', test: r => !r.isTotal && !r.isExp && !r.avail && r.type !== SPACE, fix: fix('Availability never recorded', 'Tap and say whether it is available.', ['name', 'avail', 'working', 'location']) },
  { key: 'noloc', level: 'flag', kind: 'flag', label: 'No location', test: r => !r.isTotal && !r.isExp && r.avail === 'available' && !r.location, fix: fix('Available, with no location', 'Tap and record where it is kept.', ['name', 'avail', 'location']) },
  { key: 'noreason', level: 'flag', kind: 'flag', label: 'No reason', test: r => !r.isTotal && !r.isExp && noReason(r), fix: fix('Away or not working, with no reason', 'Tap and record why.', ['name', 'avail', 'working', 'reason']) },
  { key: 'available', level: 'state', kind: 'info', label: 'Available', test: r => !r.isTotal && !r.isExp && r.avail === 'available', fix: fix('Available', 'At the shop and ready.', ['name', 'type', 'working', 'location']) },
  { key: 'away', level: 'state', kind: 'flag', label: 'Away', test: r => !r.isTotal && !r.isExp && r.avail === 'not_available' && !r.out, fix: fix('Away', 'Not available.', ['name', 'type', 'status', 'reason']) },
  { key: 'out', level: 'state', kind: 'info', label: 'Out, coming back', test: r => !r.isTotal && !r.isExp && !!r.out, fix: fix('Out, coming back', 'Away, with a task to bring it back.', ['name', 'reason', 'tasks', 'nexttask']) },
  { key: 'notworking', level: 'state', kind: 'flag', label: 'Not working', test: r => !r.isTotal && !r.isExp && r.working === 'not_working', fix: fix('Not working', 'Equipment that does not work.', ['name', 'type', 'location', 'reason']) },
  { key: 'notshop', level: 'state', kind: 'flag', label: 'Not at shop', test: r => !r.isTotal && !r.isExp && r.status !== 'at_shop' && !r.out, fix: fix('Not at the shop', 'Away from the shop or spoilt.', ['name', 'type', 'status', 'reason']) },
  { key: 'bought', level: 'origin', kind: 'info', label: 'Bought', test: r => !r.isTotal && !r.isExp && r.via === 'external_expense', fix: fix('Bought with an expense', 'Paid for with an expense.', ['name', 'type', 'cost', 'owned']) },
  { key: 'gmc', level: 'origin', kind: 'info', label: 'GMC stock', test: r => !r.isTotal && !r.isExp && r.via === 'gmc_stock', fix: fix('Taken from GMC stock', 'Shop stock kept as equipment.', ['name', 'type', 'cost', 'owned']) },
]

export default function HubPropertiesList() {
  usePropertyTypes()   // re-draws when the shop's list of types changes
  const { data, loading, failed, reload: reloadProps } = useJson<Prop[]>('/api/properties', [])
  const { data: expRaw, reload: reloadExp } = useJson<Exp[]>('/api/expenses', [])
  const reload = () => { reloadProps(); reloadExp() }   // one list: properties and expenses reload together
  const expRows = useMemo(() => (Array.isArray(expRaw) ? expRaw : []).filter(e => !e.is_property), [expRaw])
  const { data: fdRaw } = useJson<{ fixDays?: Record<string, number>; data?: { fixDays?: Record<string, number> } }>('/api/fix-howto', {})
  const notCheckedDays = (fdRaw?.fixDays ?? fdRaw?.data?.fixDays ?? {})['properties|notchecked'] ?? 30   // a setting, changed in the To do table's Days column
  const [showArchived, setShowArchived] = useState(false)
  const [showShopChecks, setShowShopChecks] = useState(false)   // Shop checks, opened from this page (step 1, 2 Jan 2027)
  const { data: goneRaw, reload: reloadGone } = useJson<unknown[]>('/api/properties?archived=1', [])
  const goneCount = Array.isArray(goneRaw) ? goneRaw.length : 0
  const [sel, setSel] = useState<Prop | null>(null)
  const [adding, setAdding] = useState(false)
  // One choice for the list, from the legend radios (only one is on at a time): everything, one kind of row, or one state.
  const [view, setView] = useState<'all' | 'prop' | 'exp' | 'rel' | StateKey>('all')
  const [groupF, setGroupF] = useState('')   // a related group: only the expenses in it
  const kindF: 'all' | 'prop' | 'exp' | 'rel' = view === 'prop' || view === 'exp' || view === 'rel' ? view : 'all'   // properties, ordinary expenses, related expenses
  const stateF: StateKey | '' = view === 'all' || view === 'prop' || view === 'exp' || view === 'rel' ? '' : view   // a property state: only the properties in it
  // One legend radio. The text is its colour: blue property, green expense, yellow related; states in their dot colours.
  const legendRadio = (k: 'all' | 'prop' | 'exp' | 'rel' | StateKey, label: string, tone: string) => (
    <label key={k} className={`inline-flex cursor-pointer items-center gap-0.5 whitespace-nowrap font-semibold ${tone}`}><input type="radio" name="prop-view" checked={view === k} onChange={() => setView(k)} className="h-3 w-3" />{label}</label>
  )
  const [acctEdit, setAcctEdit] = useState<string | null>(null)   // an account heading was tapped: its merge, rename and delete
  const [addChoice, setAddChoice] = useState(false), [editingExp, setEditingExp] = useState<Exp | null>(null), [creatingExp, setCreatingExp] = useState(false), [expAcct, setExpAcct] = useState('')   // the account a new expense starts under (from the account menu)
  const [chk, setChk] = useState<Prop | null>(null)
  setChkFor = setChk
  const set = propertyChecksNow()
  const all = useMemo(() => (Array.isArray(data) ? data : []), [data])
  const lo = propertyLeaveOutNow()
  const [picking, setPicking] = useState(false)
  const [settingGroups, setSettingGroups] = useState(false)   // the Set groups sheet: related expenses, ticked and grouped in bulk
  const groupRows: GroupRow[] = useMemo(() => expRows.filter(e => e.is_related_expense && e.related_to_property_id != null).map(e => ({ id: e.id, propId: Number(e.related_to_property_id), prop: e.expense_account || '(no account)', desc: e.description?.trim() || e.expense_account, date: String(e.expense_date), amount: e.amount == null ? null : Number(e.amount), group: e.related_group ?? '' })), [expRows])
  const noGroupCount = groupRows.filter(r => !r.group).length
  const [typeF, setTypeF] = useState(''), [acctF, setAcctF] = useState(''), [typeSheet, setTypeSheet] = useState(false), [acctSheet, setAcctSheet] = useState(false), [addFor, setAddFor] = useState<{ type: string; account: string } | null>(null)
  const [byAcct, setByAcct] = useState(true)
  // Property, Expense or Related: the list is always by account (the tick does not apply to these three).
  const grouped = byAcct || kindF === 'prop' || kindF === 'exp' || kindF === 'rel'
  // Written off (spoilt) properties are hidden unless the Written off radio is picked.   // grouped by account: each account is a heading with its properties under it (31 Dec 2026)
  // A property is 'related' when an expense is marked Related to it: its account holds the related costs.
  const relatedIds = useMemo(() => new Set(expRows.filter(e => e.is_related_expense && e.related_to_property_id != null).map(e => Number(e.related_to_property_id))), [expRows])
  const propRowsRaw: Row[] = useMemo(() => all.filter(p => !(relatedIds.has(p.id) && (p.expense_description?.trim() || p.name).trim().toLowerCase() === (p.expense_account ?? '').trim().toLowerCase()) && (kindF === 'all' || kindF === 'prop' || (kindF === 'rel' && relatedIds.has(p.id))) && (stateF === 'written' || p.property_status !== 'spoilt') && (!typeF || p.property_type === typeF) && (!acctF || (p.expense_account ?? '') === acctF) && (!stateF || stateOf(p) === stateF)).map((p): Row => ({
    key: 'p' + p.id, related: relatedIds.has(p.id), vendor: p.vendor_name ?? '', date: p.acquired_date ? String(p.acquired_date).slice(0, 10) : '', name: p.expense_description?.trim() || p.name, type: p.property_type ?? '', acct: p.expense_account ?? '', cost: p.amount == null ? null : Number(p.amount), via: p.acquired_via, prec: p.date_precision ?? 'exact',
    status: p.property_status ?? 'at_shop', avail: p.availability ?? '', working: p.working ?? '', location: p.location ?? '', reason: p.not_working_reason ?? p.not_available_reason ?? '', stockUse: isLeftOut(p, lo), raw: p,
    availChk: p.avail_checked_at ? String(p.avail_checked_at) : '', workChk: p.working_checked_at ? String(p.working_checked_at) : '',
    // Out of the shop with a task to bring it back: that task chases it, so the Thursday checks, Not checked and Away do not.
    out: isOut(p), tasks: p.open_tasks ?? 0, nextDue: p.next_due?.trim() ?? '', nextTask: p.next_task ?? '',
    availDue: !isOut(p) && !isSpace(p) && isDue(p.avail_checked_at, p.acquired_date), workDue: !isOut(p) && !isSpace(p) && isDue(p.working_checked_at, p.acquired_date),
    chkAt: p.last_check_at ? String(p.last_check_at) : '', chkBy: p.last_check_by ?? '', chkRes: p.last_check_result ?? '',
    kinds: kindState(p, set, notCheckedDays), chkLate: !isOut(p) && kindState(p, set, notCheckedDays).some(x => x.late),
  })), [all, notCheckedDays, set, lo, typeF, acctF, stateF, kindF, relatedIds])
  // Expenses that are not properties: shown with the properties, unless a type is picked (an expense has no type).
  // Expense: ordinary expenses not marked Related. Related: only those marked Related.
  const xRowsRaw: Row[] = useMemo(() => (typeF || stateF || kindF === 'prop' ? [] : expRows.filter(e => (kindF === 'all' || kindF === 'exp' || (kindF === 'rel' && !!e.is_related_expense)) && (!acctF || (e.expense_account ?? '') === acctF)).map(xRow)), [expRows, typeF, acctF, stateF, kindF])
  // Which accounts a radio shows: Property = the accounts that hold a property; Expense = the accounts that hold none;
  // Related = the related accounts. Every row in a shown account is kept.
  const propAccts = useMemo(() => new Set(all.map(p => (p.expense_account ?? '').trim()).filter(Boolean)), [all])
  const relAcct = useMemo(() => new Set(all.filter(p => relatedIds.has(p.id)).map(p => (p.expense_description?.trim() || p.name).trim())), [all, relatedIds])
  const rowsRaw: Row[] = useMemo(() => {
    const both = [...propRowsRaw, ...xRowsRaw]
    if (groupF) return both.filter(r => r.isExp && (r.group ?? '') === groupF)
    if (kindF === 'prop') return both.filter(r => propAccts.has((r.acct ?? '').trim()))
    if (kindF === 'exp') return both.filter(r => !propAccts.has((r.acct ?? '').trim()))
    if (kindF === 'rel') return both.filter(r => relAcct.has((r.acct ?? '').trim()))
    return both
  }, [propRowsRaw, xRowsRaw, kindF, propAccts, relAcct, groupF])
  // The heading's fill. Yellow: an account with a property AND expenses marked Related (filed under it). Blue: properties only.
  // Green: ordinary expenses, with no property and no Related expense.
  // Read from ALL the data (not the rows a radio shows), so a heading keeps its colour when the list is filtered.
  const acctKind = useMemo(() => { const m = new Map<string, Set<'p' | 'rel' | 'x'>>(); const add = (a: string, k: 'p' | 'rel' | 'x') => { const set = m.get(a) ?? new Set<'p' | 'rel' | 'x'>(); set.add(k); m.set(a, set) }; for (const p of all) if (p.expense_account) add(p.expense_account.trim(), 'p'); for (const e of expRows) if (e.expense_account) add(e.expense_account.trim(), e.is_related_expense ? 'rel' : 'x'); return m }, [all, expRows])
  // Yellow: the account of a related property (named after it), or a property account that also holds related expenses.
  const relatedNames = useMemo(() => new Set(all.filter(p => relatedIds.has(p.id)).map(p => (p.expense_description?.trim() || p.name).trim())), [all, relatedIds])
  const bandFill = (a: string | undefined) => { const k = acctKind.get(a ?? ''); return (a && relatedNames.has(a.trim())) || (k?.has('p') && k.has('rel')) ? 'bg-yellow-300 text-gray-900' : k?.has('p') ? 'bg-blue-600 text-white' : 'bg-green-600 text-white' }
  // An account named after its property (made its own account): the heading shows that property's price.
  const ownInfo = useMemo(() => { const m = new Map<string, { date: string; cost: number | null }>(); for (const p of all) { const label = (p.expense_description?.trim() || p.name).trim().toLowerCase(), acct = (p.expense_account ?? '').trim(); if (acct && label === acct.toLowerCase()) m.set(acct, { date: p.acquired_date ? String(p.acquired_date).slice(0, 10) : '', cost: p.amount == null ? null : Number(p.amount) }) } return m }, [all])
  // Grouped by account: rows sorted by account, then newest first, so each account's properties sit together under its heading.
  // Grouped by account: each account's rows together, newest first. Not grouped: every property and expense by date, newest first (no date last).
  const rows: Row[] = useMemo(() => (grouped
    ? [...rowsRaw].sort((a, b) => (a.acct ?? '').toLowerCase().localeCompare((b.acct ?? '').toLowerCase()) || b.date.localeCompare(a.date))
    : [...rowsRaw].sort((a, b) => (a.date ? 0 : 1) - (b.date ? 0 : 1) || b.date.localeCompare(a.date))), [rowsRaw, grouped])
  const chips = useMemo(() => {
    const kinds = new Map<string, number>()
    for (const p of all) if (p.property_type) kinds.set(p.property_type, (kinds.get(p.property_type) ?? 0) + 1)
    const types: EngineChip<Row>[] = []   // the Type filter is hidden on this page
    const late: EngineChip<Row> = { key: 'notchecked', level: 'flag', kind: 'flag', label: `Not checked ${notCheckedDays}d`, test: r => !r.isTotal && !r.isExp && !!r.chkLate, fix: fix(`Not checked in ${notCheckedDays} days`, 'Tap Check it: OK or Faulty, with a note and a photo.', ['name', 'check', 'chkby', 'kinds']) }
    const checks: EngineChip<Row>[] = propertyChecksNow().kinds.map(k => ({ key: 'chk:' + k, level: 'check', kind: 'info' as const, label: k, test: (r: Row) => !r.isTotal && !r.isExp && !!r.kinds?.some(x => x.k === k), fix: fix(`Checked for ${k.toLowerCase()}`, 'Tap Check it to record a check.', ['name', 'check', 'chkby', 'kinds']) })).filter(c => rows.some(c.test))
    const xChips: EngineChip<Row>[] = [
      { key: 'x-novendor', level: 'exp', kind: 'flag', label: 'No vendor', test: r => !!r.isExp && !r.vendor, fix: fix('Expenses with no vendor', 'Tap an expense and record who was paid.', ['name', 'amount', 'vendor']) },
      { key: 'x-related', level: 'exp', kind: 'info', label: 'Related', test: r => !!r.isExp && !!r.related, fix: fix('Related expenses', 'Costs that belong to a property. Each is in an account named after its property.', ['name', 'amount', 'related', 'acct']) },
    ]
    return [...BASE_CHIPS, late, ...checks, ...types, ...xChips]
  }, [all, rows, notCheckedDays, lo])
  const totalOf = (shown: Row[]): Row => {
    const known = shown.filter(r => r.cost != null)
    return { key: '__total', date: '', name: '', type: '', acct: '', status: '', avail: '', working: '', location: '', reason: '', via: 'external_expense', prec: 'exact', stockUse: false, availDue: false, workDue: false, availChk: '', workChk: '', isTotal: true, n: shown.length, cost: known.length ? known.reduce((s, r) => s + (r.cost ?? 0), 0) : null }
  }
  const leftCell = (r: Row): ReactNode => r.isTotal && r.key.startsWith('g:')
    ? <span className="relative z-10 flex items-center gap-1 whitespace-nowrap pl-1 pr-2 text-[12px] font-bold">{r.acct || '(no account)'} · {r.n}{ownInfo.get(r.acct ?? '') ? ` · ${dayLabel(ownInfo.get(r.acct ?? '')!.date)}${ownInfo.get(r.acct ?? '')!.cost != null ? ` · ${c2(ownInfo.get(r.acct ?? '')!.cost ?? 0)}` : ''}` : ''}</span>   // a heading may run past its narrow column: the cells beside it are empty on a heading row
    : r.isTotal
    ? <span className="min-w-0 truncate pl-1 pr-0.5 text-[12px] font-bold text-gray-900">Total · {r.n}</span>
    : <span className={`whitespace-nowrap pl-1 pr-0.5 text-[12px] ${r.stockUse ? 'text-gray-400' : 'text-blue-700'}`}>{dateLabel(r.date, r.prec)}</span>
  const groupsBtn = canEditPropertyTypesNow() ? <button type="button" onClick={() => setPicking(true)} aria-label="Choose what is not a property" title="Choose the item groups and names that are not properties" className="chip-sm shrink-0 rounded-full border border-white/60 px-2 text-[11px] font-bold text-white">⚙</button> : null
  const typeCounts = useMemo(() => { const m = new Map<string, number>(); for (const p of all) if (p.property_type) m.set(p.property_type, (m.get(p.property_type) ?? 0) + 1); return Array.from(m.entries()).sort((a, b) => a[0].localeCompare(b[0])) }, [all])
  const rowBtn = (on: boolean, label: string, onClick: () => void) => <button type="button" onClick={onClick} aria-pressed={on} className={`chip-xs shrink-0 whitespace-nowrap rounded-full border px-2 text-[11px] font-bold ${on ? 'border-slate-800 bg-slate-800 text-white' : 'border-gray-300 bg-white text-gray-800'}`}>{label}</button>
  const filterBtn = (on: boolean, label: string, onClick: () => void) => <button type="button" onClick={onClick} aria-pressed={on} className={`chip-sm shrink-0 rounded-full border border-white/60 px-2 text-[11px] font-bold ${on ? 'bg-white text-slate-800' : 'text-white'}`}>{label}</button>
  const shopChecksBtn = <button type="button" onClick={() => setShowShopChecks(true)} className="chip-sm shrink-0 rounded-full border border-white/60 px-2 text-[11px] font-bold text-white">Shop checks</button>
  const pastRecordsBtn = <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('open-shop-records'))} title="Repair, security, unfortunate-event and equipment histories" className="chip-sm shrink-0 rounded-full border border-white/60 px-2 text-[11px] font-bold text-white">Past records</button>
  const addBtn = <button type="button" onClick={() => setAddChoice(true)} className="chip-sm shrink-0 rounded-full bg-green-500 px-2.5 py-0.5 text-[11px] font-bold text-white">＋ Property</button>
  return (
    <>
      <div className="list-compact">{(typeF || acctF) && <div className="flex items-center gap-2 bg-green-50 px-2 py-1 text-[12px]"><span className="min-w-0 flex-1 truncate text-green-900">Showing {typeF ? `type ${typeF}` : ''}{typeF && acctF ? ' and ' : ''}{acctF ? `account ${acctF}` : ''}</span><button type="button" onClick={() => setAddFor({ type: typeF, account: acctF })} className="!min-h-0 shrink-0 rounded bg-green-600 px-2 py-1 font-bold text-white">＋ Add one</button></div>}<ListEngine<Row> stickyBelow={<div className="bg-white"><div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1 text-[11px] leading-none">
          {legendRadio('all', 'Everything', 'text-gray-900')}{legendRadio('prop', 'Property', 'text-blue-700')}{legendRadio('exp', 'Expense', 'text-green-700')}{legendRadio('rel', 'Related', 'text-amber-600')}
          {legendRadio('shop_working', 'Shop/Working', 'text-emerald-700')}{legendRadio('shop_faulty', 'Shop/Faulty', 'text-amber-600')}{legendRadio('away_working', 'Away/Working', 'text-red-600')}{legendRadio('away_faulty', 'Away/Faulty', 'text-orange-600')}{legendRadio('written', 'Written off', 'text-gray-900')}{legendRadio('none', 'Not recorded', 'text-gray-400')}
        </div></div>} lawsArea="properties" searchText={r => `${r.acct ?? ''} ${r.name} ${r.type} ${r.location} ${r.status} ${r.avail} ${r.working} ${r.reason}`} persistKey="properties" fixDays={k => (k === 'notchecked' ? { value: notCheckedDays, def: 30 } : undefined)} rows={rows} rowKey={r => r.key} leftHeader="Date" leftWidth={62} frozen={["name"]} leftSort={r => (r.isTotal ? '' : r.date)}
        showAll
        noFlagsColumn
        rowHeight={r => { if (r.isTotal) return 20; const lines = Math.max(1, Math.ceil(r.name.length / 26)); return lines > 1 ? lines * 13 + 4 : 19 }}   // compact: a single line is 19px; a long name takes only the lines it needs
        leftCell={leftCell} cols={COLS} pages={grouped ? PAGES.map(pg => ({ ...pg, keys: pg.keys.filter(k => k !== 'acct') })) : PAGES} chips={chips} levelLabels={{ flag: 'FLAGS', state: 'STATE', origin: 'ORIGIN', type: 'TYPE', check: 'CHECKED FOR', exp: 'EXPENSES' }} totalOf={totalOf} titleExtra={<span className="flex shrink-0 items-center gap-1">{shopChecksBtn}{pastRecordsBtn}{addBtn}</span>} chipTools={<span className="flex shrink-0 items-center gap-1"><input list="prop-groups" value={groupF} onChange={e => setGroupF(e.target.value)} placeholder="Group…" aria-label="Filter by related group" className="h-6 w-28 rounded-full border border-gray-300 bg-white px-2 text-[11px] text-gray-900" /><datalist id="prop-groups">{Array.from(new Set(expRows.filter(e => e.related_group).map(e => e.related_group as string))).sort((x, y) => x.localeCompare(y, 'en', { sensitivity: 'base' })).map(g => <option key={g} value={g} />)}</datalist>{rowBtn(!!acctF, acctF ? `Account: ${acctF.length > 14 ? acctF.slice(0, 13) + '…' : acctF}` : 'Accounts ▾', () => setAcctSheet(true))}{rowBtn(byAcct, byAcct ? 'Grouped by account ✓' : 'Group by account', () => setByAcct(v => !v))}{rowBtn(false, noGroupCount ? `Set groups (${noGroupCount} to do)` : 'Set groups', () => setSettingGroups(true))}{groupsBtn}</span>}
        onRowClick={r => { if (r.isTotal && r.key.startsWith('g:')) setAcctEdit(r.acct ?? ''); else if (!r.isTotal && r.isExp && r.xraw) setEditingExp(r.xraw); else if (!r.isTotal && r.raw) setSel(r.raw) }}
        groupKey={grouped ? (r => (r.isTotal ? '' : (r.acct || '(no account)'))) : undefined}
        groupRow={grouped ? ((f, n) => ({ ...f, key: 'g:' + (f.acct || '(no account)'), isTotal: true, n, cost: null, raw: undefined })) : undefined}
        bandFill={r => (r.isTotal && r.key.startsWith('g:') ? bandFill(r.acct) : undefined)}
        rowFill={r => (r.isTotal && r.key.startsWith('g:') ? bandFill(r.acct) : r.isTotal && !r.key.startsWith('g:') ? 'bg-amber-50 font-bold' : r.isExp ? '[&_*]:!text-green-800' : r.related ? '[&_*]:!text-amber-700' : r.stockUse ? 'bg-gray-50' : '[&_*]:!text-blue-800')}
        edgeClass={r => (r.isTotal ? 'border-l-transparent' : r.isExp ? (r.vendor ? 'border-l-transparent' : 'border-l-red-400') : !r.type || noReason(r) || r.availDue || r.workDue ? 'border-l-orange-400' : r.status !== 'at_shop' || r.avail === 'not_available' || r.working === 'not_working' ? 'border-l-red-400' : 'border-l-transparent')}
        emptyText={loading ? 'Loading…' : failed ? 'The list could not be loaded. Close the page and open it again; if it stays, tell Grony.' : 'No properties match.'} />
      </div>
      {addFor && <AddPropertySheet type={addFor.type} account={addFor.account} onClose={() => setAddFor(null)} onSaved={() => { setAddFor(null); dropJson('/api/properties'); reload() }} />}
      {typeSheet && <TypeFilterSheet counts={typeCounts} value={typeF} onPick={t => { setTypeF(t); setTypeSheet(false) }} onClose={() => setTypeSheet(false)} />}
      {acctSheet && <AccountsSheet value={acctF} onPick={a => { setAcctF(a); setAcctSheet(false) }} onChanged={() => { dropJson('/api/properties'); reload() }} onClose={() => setAcctSheet(false)} />}
      {showShopChecks && <PropertyShopChecksSheet onClose={() => setShowShopChecks(false)} />}
      {showArchived && <ArchivedSheet onClose={() => setShowArchived(false)} onChanged={() => { dropJson('/api/properties'); dropJson('/api/properties?archived=1'); reload(); reloadGone() }} />}
      {settingGroups && <SetGroupSheet rows={groupRows} onClose={() => setSettingGroups(false)} />}
      {picking && <PropertyLeaveOutSheet all={all} value={lo} movedCount={goneCount} onMoved={() => { setPicking(false); setShowArchived(true) }} onClose={() => { dropJson('/api/properties?left_out_expenses=1'); setPicking(false) }} />}
      {acctEdit !== null && <AccountsSheet only={acctEdit} value="" onPick={() => setAcctEdit(null)} onAddProperty={() => { setAddFor({ type: '', account: acctEdit }); setAcctEdit(null) }} onAddExpense={() => { setExpAcct(acctEdit); setCreatingExp(true); setAcctEdit(null) }} onChanged={() => { dropJson('/api/properties'); dropJson('/api/expenses'); reload() }} onClose={() => setAcctEdit(null)} />}
      {addChoice && (
        <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={() => setAddChoice(false)}>
          <div className="w-full rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <p className="mb-3 text-base font-bold text-gray-900">Add</p>
            <button type="button" onClick={() => { setAddChoice(false); setAdding(true) }} className="mb-2 w-full rounded-xl bg-green-600 py-3 text-base font-semibold text-white">A property (equipment the shop keeps)</button>
            <button type="button" onClick={() => { setAddChoice(false); setCreatingExp(true) }} className="w-full rounded-xl bg-blue-600 py-3 text-base font-semibold text-white">An expense (not a property)</button>
          </div>
        </div>
      )}
      {creatingExp && (
        <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={() => setCreatingExp(false)}>
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <ExpenseForm template={expAcct ? { expense_account: expAcct } : undefined} onCancel={() => { setCreatingExp(false); setExpAcct('') }} onSaved={() => { setCreatingExp(false); setExpAcct(''); dropJson('/api/expenses'); reload() }} />
          </div>
        </div>
      )}
      {editingExp && (
        <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={() => setEditingExp(null)}>
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <ExpenseForm expense={editingExp as never} onCancel={() => setEditingExp(null)} onSaved={() => { setEditingExp(null); dropJson('/api/expenses'); reload() }} />
          </div>
        </div>
      )}
      {adding && <NewPropertySheet onClose={() => setAdding(false)} onSaved={() => { dropJson('/api/properties'); dropJson('/api/expenses'); setAdding(false); reload() }} />}
      {chk && <PropertyCheckSheet kinds={kindsFor(set, chk.property_type, chk.check_kinds)} kindChecks={chk.kind_checks ?? {}} p={{ ...chk, name: chk.expense_description?.trim() || chk.name }} onClose={() => setChk(null)} onSaved={() => { dropJson('/api/properties'); setChk(null); reload() }} />}
      {sel && <PropertySheet key={sel.id} p={sel} onChanged={() => { dropJson('/api/properties'); reload() }} onClose={() => setSel(null)} onSaved={() => { dropJson('/api/properties'); dropJson('/api/expenses'); setSel(null); reload() }} />}
    </>
  )
}

const box = 'w-full rounded-xl border border-gray-300 bg-white px-3 py-3 text-base text-gray-900 outline-none focus:ring-2 focus:ring-blue-400'
const lab = 'mb-1 block text-sm font-semibold text-gray-700'
type Ev = { id: number; at: string; kind: string; note: string | null; by: string | null; result?: string | null; photo_url?: string | null; check_kind?: string | null }
const KIND: Record<string, { label: string; tone: string }> = {
  change: { label: 'Changed', tone: 'bg-sky-100 text-sky-900' }, check: { label: 'Confirmed', tone: 'bg-emerald-100 text-emerald-900' }, checked: { label: 'Checked', tone: 'bg-indigo-100 text-indigo-900' }, note: { label: 'Note', tone: 'bg-gray-100 text-gray-800' },
  repair_sent: { label: 'Sent for repair', tone: 'bg-orange-100 text-orange-900' }, repaired: { label: 'Repaired', tone: 'bg-emerald-100 text-emerald-900' }, moved: { label: 'Moved', tone: 'bg-sky-100 text-sky-900' },
  task: { label: 'Task set', tone: 'bg-violet-100 text-violet-900' }, task_done: { label: 'Task done', tone: 'bg-emerald-100 text-emerald-900' },
  lost: { label: 'Lost', tone: 'bg-red-100 text-red-900' }, found: { label: 'Found', tone: 'bg-emerald-100 text-emerald-900' }, sold: { label: 'Sold or given away', tone: 'bg-gray-200 text-gray-800' }, other: { label: 'Other', tone: 'bg-gray-100 text-gray-800' },
}
const NOTE_KINDS = ['note', 'repair_sent', 'repaired', 'moved', 'lost', 'found', 'sold']
const when = (iso: string) => { const d = new Date(iso); return `${d.getDate()} ${MON[d.getMonth()]} '${String(d.getFullYear()).slice(2)}, ${d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(' ', '')}` }
// The dots of one property (see the State column's tip).
function StateDots({ avail, working, status }: { avail: string; working: string; status: string }) {
  // One dot: green working at the shop; yellow faulty at the shop; red away and working; orange away and faulty (to collect or repair); black written off; grey not recorded.
  const colour = status === 'spoilt' ? 'bg-gray-900'
    : !avail && !working && status !== 'not_at_shop' ? 'bg-gray-300'
    : (avail === 'not_available' || status === 'not_at_shop')
      ? (working === 'not_working' ? 'bg-orange-500' : 'bg-red-600')
      : working === 'not_working' ? 'bg-amber-400'
      : working === 'working' ? 'bg-emerald-500' : 'bg-gray-300'
  return <span className="inline-flex items-center gap-0.5"><span className={`inline-block h-2.5 w-2.5 rounded-full ${colour}`} /></span>
}
const rowIn = 'min-w-0 flex-1 rounded border border-gray-300 bg-white px-1.5 py-0.5 text-[12px] text-gray-900 disabled:bg-gray-50 disabled:text-gray-500'
// One setting per row: its name on the left, its box on the right, so all of them show at once.
function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex items-center gap-2 px-2 py-1"><span className="w-[84px] shrink-0 text-[12px] font-semibold text-gray-700">{label}</span><div className="flex min-w-0 flex-1 items-center gap-1.5">{children}</div></div>
}
// The one state of a property (the same choices as the legend): where it is, and whether it works. Written off is a place of its own.
type StateKey = 'shop_working' | 'shop_faulty' | 'away_working' | 'away_faulty' | 'written' | 'none'
const STATE_LABEL: Record<StateKey, string> = { shop_working: 'Shop / Working', shop_faulty: 'Shop / Faulty', away_working: 'Away / Working', away_faulty: 'Away / Faulty', written: 'Written off', none: 'Not recorded' }
function stateOf(p: Prop): StateKey {
  if (p.property_status === 'spoilt') return 'written'
  if (!p.availability && !p.working && (p.property_status ?? 'at_shop') === 'at_shop') return 'none'
  const away = p.availability === 'not_available' || p.property_status === 'not_at_shop'
  if (away) return p.working === 'not_working' ? 'away_faulty' : 'away_working'
  return p.working === 'not_working' ? 'shop_faulty' : 'shop_working'
}
// The fields one state sets (the server's own names). "none" is only what a property starts as: it cannot be chosen again.
function stateBody(st: StateKey, f: { place: string; fault: string; loc: string }): Record<string, unknown> {
  const place = f.place.trim() || null, fault = f.fault.trim() || null, loc = f.loc.trim() || null
  switch (st) {
    case 'shop_working': return { property_status: 'at_shop', availability: 'available', working: 'working', location: loc, notWorkingReason: null, notAvailableReason: null }
    case 'shop_faulty': return { property_status: 'at_shop', availability: 'available', working: 'not_working', location: loc, notWorkingReason: fault, notAvailableReason: null }
    case 'away_working': return { property_status: 'not_at_shop', availability: 'not_available', working: 'working', location: null, notWorkingReason: null, notAvailableReason: place }
    case 'away_faulty': return { property_status: 'not_at_shop', availability: 'not_available', working: 'not_working', location: null, notWorkingReason: fault, notAvailableReason: place }
    case 'written': return { property_status: 'spoilt', availability: 'not_available', working: null, location: null, notWorkingReason: null, notAvailableReason: place ?? 'Spoilt and thrown away' }
    default: return {}
  }
}
// One row of the settings table: the name small on the left, the box on the right.
function PropertySheet({ p, onClose, onSaved, onChanged }: { p: Prop; onClose: () => void; onSaved: () => void; onChanged: () => void }) {
  usePropertyTypes()   // re-draws when the shop's list of types changes
  const [type, setType] = useState(p.property_type ?? '')
  const [st, setSt] = useState<StateKey>(stateOf(p))
  const [place, setPlace] = useState(p.not_available_reason ?? '')
  const [fault, setFault] = useState(p.not_working_reason ?? '')
  const [loc, setLoc] = useState(p.location ?? '')
  const [stock, setStock] = useState(!!p.stock_use)
  const [keep, setKeep] = useState(!!p.keep_in_list)
  const [acct, setAcct] = useState(p.expense_account ?? '')
  const [nameVal, setNameVal] = useState(p.expense_description?.trim() || p.name)
  const [accountNames, setAccountNames] = useState<string[]>([])
  const [acctSheet, setAcctSheet] = useState(false)
  useEffect(() => { fetch('/api/property-accounts', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { if (j) setAccountNames(Array.from(new Set([...(j.accounts ?? []).map((x: { name: string }) => x.name), ...(j.listed ?? [])])).sort()) }).catch(() => {}) }, [])
  const groupOut = byGroupOrName(p, propertyLeaveOutNow())   // its group or name is left out of the list
  const [dPrec, setDPrec] = useState<'exact' | 'month' | 'year' | 'unknown'>((p.date_precision as 'exact') || 'exact')
  const [dAmt, setDAmt] = useState<string>(p.amount != null ? String(p.amount) : '')   // owned before the app: what it cost, when known
  const [dVal, setDVal] = useState(p.acquired_date ? String(p.acquired_date).slice(0, p.date_precision === 'month' ? 7 : p.date_precision === 'year' ? 4 : 10) : '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [events, setEvents] = useState<Ev[] | null>(null)
  const [noteKind, setNoteKind] = useState('note')
  const [note, setNote] = useState('')
  const [noteDate, setNoteDate] = useState(''), [noteTime, setNoteTime] = useState('')
  const [splitOn, setSplitOn] = useState(false)   // split the expense that bought it into parts
  const loadEvents = () => { fetch(`/api/properties/${p.id}/events`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : [])).then(d => setEvents(Array.isArray(d) ? d : [])).catch(() => setEvents([])) }
  useEffect(loadEvents, [p.id]) // eslint-disable-line react-hooks/exhaustive-deps
  async function patch(body: Record<string, unknown>, after: () => void) {
    setBusy(true); setErr('')
    const r = await fetch(`/api/properties/${p.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setErr(d.error || 'Could not save.'); return }
    after()
  }
  const f = { place, fault, loc }
  // Save writes the state, the type, the shop stock and the keep tick together. Saving counts as the Thursday check.
  async function moveOut() {
    if (!window.confirm(`Move "${p.expense_description?.trim() || p.name}" to Non Prop. Exp.? It leaves Properties. Its history is kept under Moved to Non Prop.`)) return
    setBusy(true); setErr('')
    const r = await fetch(`/api/properties/${p.id}/move`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to: 'nonprop' }) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setErr(d.error || 'Could not move it.'); return }
    dropJson('/api/expenses'); onSaved()
  }
  function save() { void patch({ property_type: type || null, stock_use: stock, keep_in_list: keep, confirm: 'both', ...stateBody(st, f) }, onSaved) }
  const space = type === SPACE
  const away = st === 'away_working' || st === 'away_faulty' || st === 'written'
  const faulty = st === 'shop_faulty' || st === 'away_faulty'
  const due = isDue(p.avail_checked_at, p.acquired_date) || isDue(p.working_checked_at, p.acquired_date)
  async function addNote() {
    setBusy(true); setErr('')
    const r = await fetch(`/api/properties/${p.id}/events`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: noteKind, note, at: noteDate ? (noteTime ? `${noteDate}T${noteTime}` : noteDate) : undefined }) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setErr(d.error || 'Could not add the note.'); return }
    setNote(''); setNoteKind('note'); setNoteDate(''); setNoteTime(''); loadEvents()
  }
  return (
    <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={onClose}>
      {acctSheet && <AccountsSheet value={acct} onPick={a => { setAcctSheet(false); if (a) { setAcct(a); void patch({ account: a }, onSaved) } }} onChanged={() => { dropJson('/api/properties'); onChanged() }} onClose={() => setAcctSheet(false)} />}
      <div className="max-h-[92vh] w-full space-y-2 overflow-y-auto rounded-t-2xl bg-white p-3 text-[13px] shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-[15px] font-bold text-gray-900">{p.expense_description?.trim() || p.name}</p>
            <p className="text-[12px] text-gray-600">{space ? 'A part of the shop' : p.acquired_via === 'gmc_stock' ? 'Taken from GMC stock' : p.acquired_via === 'owned_before' ? 'Owned before the app' : 'Bought'}{p.acquired_date ? ` on ${dayLabel(String(p.acquired_date))}` : ''}{p.amount != null ? ` · ${c2(Number(p.amount))}` : ''}</p>
            {p.expense_id != null && <p className="text-[11px] text-gray-500">Paid from the {p.expense_account || p.name} account. The money side is in Expenses.</p>}
          </div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-lg bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button>
        </div>
        {!space && p.expense_id == null && p.acquired_via === 'owned_before' && <div className="space-y-1.5 rounded-lg bg-gray-50 p-2">
          <p className="text-[13px] font-semibold text-gray-700">Date and cost: fill in when known</p>
          <div className="flex items-center gap-2 text-[12px]">
            <span className="w-[84px] shrink-0 font-semibold text-gray-700">Date bought</span>
            <select value={dPrec} onChange={e => { setDPrec(e.target.value as 'exact'); setDVal('') }} className={rowIn}><option value="exact">Date</option><option value="month">Month</option><option value="year">Year</option><option value="unknown">Not known</option></select>
            {dPrec !== 'unknown' && <input type={dPrec === 'exact' ? 'date' : dPrec === 'month' ? 'month' : 'number'} value={dVal} onChange={e => setDVal(e.target.value)} placeholder={dPrec === 'year' ? 'For example 2024' : undefined} className={rowIn} />}
          </div>
          <div className="flex items-center gap-2 text-[12px]">
            <span className="w-[84px] shrink-0 font-semibold text-gray-700">What it cost</span>
            <input type="number" inputMode="decimal" value={dAmt} onChange={e => setDAmt(e.target.value)} placeholder="₵, if known" className={rowIn} />
          </div>
          <button type="button" disabled={busy} onClick={() => void patch({ acquired_date: dVal, date_precision: dPrec, amount: dAmt === '' ? null : dAmt }, () => { dropJson('/api/properties'); onChanged() })} className="w-full rounded-lg bg-slate-800 py-2 text-[13px] font-bold text-white disabled:opacity-40">Save date and cost</button>
        </div>}
        <div className="divide-y divide-gray-200 overflow-hidden rounded-lg border border-gray-200 bg-white">
          <Row label="Name">
            <input value={nameVal} disabled={!canEditPropertyTypesNow()} onChange={e => setNameVal(e.target.value)} onBlur={() => { const v = nameVal.trim(); if (v.length >= 2 && v !== (p.expense_description?.trim() || p.name)) void patch({ name: v }, onSaved) }} className={rowIn} />
          </Row>
          <Row label="Account">
            <input value={acct} disabled={!canEditPropertyTypesNow()} onChange={e => setAcct(e.target.value)} onBlur={() => { if (acct.trim() && acct.trim() !== (p.expense_account ?? '')) void patch({ account: acct.trim() }, onSaved) }} list="pp-accts" placeholder="What it was bought under" className={rowIn} />
            <datalist id="pp-accts">{accountNames.map(x => <option key={x} value={x} />)}</datalist>
            {canEditPropertyTypesNow() && <button type="button" onClick={() => setAcctSheet(true)} aria-label="Open the accounts list" className="!min-h-0 !min-w-0 h-6 w-7 shrink-0 rounded border border-gray-300 bg-white text-[11px] text-gray-700">▼</button>}
          </Row>
          {!space && <>
          <Row label="State">
            <select value={st} onChange={e => setSt(e.target.value as StateKey)} className={rowIn}>
              {st === 'none' && <option value="none">Not recorded</option>}
              <option value="shop_working">Shop / Working</option>
              <option value="shop_faulty">Shop / Faulty</option>
              <option value="away_working">Away / Working</option>
              <option value="away_faulty">Away / Faulty</option>
              <option value="written">Written off</option>
            </select>
          </Row>
          <Row label={away ? 'Away at' : 'Kept at'}>
            {away
              ? <input value={place} onChange={e => setPlace(e.target.value)} list="pp-away" placeholder="Repairer, collection, Grony's house…" className={rowIn} />
              : <input value={loc} onChange={e => setLoc(e.target.value)} list="pp-loc" placeholder="Grony 1…" className={rowIn} />}
            <datalist id="pp-away">{NOT_AVAILABLE_REASONS.map(x => <option key={x} value={x} />)}</datalist>
            <datalist id="pp-loc">{LOCATIONS.map(x => <option key={x} value={x} />)}</datalist>
          </Row>
          {faulty && <Row label="Wrong with it">
            <input value={fault} onChange={e => setFault(e.target.value)} list="pp-nw" className={rowIn} />
            <datalist id="pp-nw">{NOT_WORKING_REASONS.map(x => <option key={x} value={x} />)}</datalist>
          </Row>}
          </>}
          <Row label="Shop stock">
            <label className="flex items-center gap-2 text-[12px] text-gray-800"><input type="checkbox" checked={stock} onChange={e => { setStock(e.target.checked); if (e.target.checked) setKeep(false) }} className="h-4 w-4" />Used up in the shop, not equipment</label>
          </Row>
          {groupOut && <Row label="Keep in list">
            <label className="flex items-center gap-2 text-[12px] text-gray-800"><input type="checkbox" checked={keep} onChange={e => { setKeep(e.target.checked); if (e.target.checked) setStock(false) }} className="h-4 w-4" />Show it even though its group or name is left out</label>
          </Row>}
        </div>
        {!space && <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-gray-600">
          <span>Thursday: <b className={due ? 'text-orange-700' : 'text-emerald-700'}>{due ? 'due' : 'done'}</b> · available {p.avail_checked_at ? when(p.avail_checked_at) : 'never'} · works {p.working_checked_at ? when(p.working_checked_at) : 'never'}</span>
          <button type="button" disabled={busy || st === 'none'} onClick={() => patch({ confirm: 'both', ...stateBody(st, f) }, onSaved)} className="!min-h-0 shrink-0 rounded border border-emerald-600 px-2 py-0.5 text-[11px] font-bold text-emerald-700 disabled:opacity-40">Confirm now</button>
        </div>}
        {err && <p className="text-center text-[12px] font-medium text-red-600">{err}</p>}
        <button type="button" disabled={busy} onClick={save} className="w-full rounded-lg bg-purple-600 py-2.5 text-[14px] font-semibold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save'}</button>
        {canEditPropertyTypesNow() && p.expense_id != null && !splitOn && <button type="button" onClick={() => setSplitOn(true)} className="w-full rounded-lg bg-white py-2.5 text-[14px] font-semibold text-gray-800 ring-1 ring-gray-300">Split its expense into parts</button>}
        {splitOn && p.expense_id != null && <SplitParts expenseId={p.expense_id} amount={p.amount} description={p.expense_description ?? ''} account={p.expense_account ?? ''} onDone={() => { setSplitOn(false); onSaved() }} onCancel={() => setSplitOn(false)} />}
        {canEditPropertyTypesNow() && <button type="button" disabled={busy} onClick={() => void moveOut()} className="w-full rounded-lg bg-white py-2.5 text-[14px] font-semibold text-gray-800 ring-1 ring-gray-300 disabled:opacity-40">Move to Non Prop. Exp.</button>}
        <PropertyKinds p={p} type={type} onChanged={() => { loadEvents(); onChanged() }} />
        <PropertyTasks id={p.id} name={p.expense_description?.trim() || p.name} onChanged={() => { loadEvents(); onChanged() }} onStateChanged={onSaved} />
        <div className="space-y-2 border-t border-gray-200 pt-3">
          <p className="text-sm font-bold text-gray-900">History</p>
          <div className="space-y-2 rounded-xl bg-gray-50 p-3">
            <PropertyPhoto id={p.id} url={p.photo_url ?? null} onChanged={() => { loadEvents(); onChanged() }} />
            <div className="flex flex-wrap gap-1.5">
              {NOTE_KINDS.map(k => <button key={k} type="button" onClick={() => setNoteKind(k)} aria-pressed={noteKind === k} className={`chip-sm rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${noteKind === k ? 'border-slate-800 bg-slate-800 text-white' : 'border-gray-300 bg-white text-gray-700'}`}>{KIND[k].label}</button>)}
            </div>
            <textarea value={note} onChange={e => setNote(e.target.value)} rows={2} placeholder="What happened to it? For example: sent to the repair shop, ink tank replaced…" className={box} />
            <div className="grid grid-cols-2 gap-2"><input type="date" value={noteDate} onChange={e => setNoteDate(e.target.value)} aria-label="When it happened (date, optional)" className={box} /><input type="time" value={noteTime} onChange={e => setNoteTime(e.target.value)} aria-label="When it happened (time, optional)" disabled={!noteDate} className={box} /></div>
            <p className="text-[12px] text-gray-500">Leave the date empty to record it as now. Pick a date (and time) for something that happened earlier.</p>
            <button type="button" disabled={busy || note.trim().length < 3} onClick={() => void addNote()} className="w-full rounded-xl bg-slate-800 py-2.5 text-[15px] font-bold text-white disabled:opacity-40">Add to its history</button>
          </div>
          <ul className="space-y-1.5">
            {events === null && <li className="text-sm text-gray-400">Loading…</li>}
            {events?.map(e => (
              <li key={e.id} className="rounded-lg border border-gray-200 p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${(KIND[e.kind] ?? KIND.other).tone}`}>{(KIND[e.kind] ?? KIND.other).label}{e.kind === 'checked' && e.check_kind ? `: ${e.check_kind}` : ''}</span>
                  <span className="text-[11px] text-gray-500">{when(e.at)}{e.by ? ` · ${e.by}` : ''}</span>
                </div>
                <p className="mt-1 text-[13px] text-gray-800">{e.kind === 'checked' ? <b className={e.result === 'faulty' ? 'text-red-700' : 'text-emerald-700'}>{e.result === 'faulty' ? 'Not OK: ' : 'OK '}</b> : null}{e.kind === 'checked' && e.result !== 'faulty' && e.note === 'OK' ? '' : e.note}</p>
                {e.photo_url && <img src={e.photo_url} alt="" className="mt-1 h-20 w-20 rounded-lg border border-gray-200 object-cover" />}
              </li>
            ))}
            <li className="rounded-lg border border-dashed border-gray-300 p-2 text-[13px] text-gray-600">{p.acquired_via === 'gmc_stock' ? 'Taken from GMC stock' : 'Bought'}{p.acquired_date ? ` on ${dayLabel(String(p.acquired_date))}` : ''}{p.amount != null ? ` for ${c2(Number(p.amount))}` : ''}. The start of its history.</li>
          </ul>
        </div>
      </div>
    </div>
  )
}

// What is checked on this property: its type's kinds, or its own. The owner and Joe tap to change them; staff read them.
function PropertyKinds({ p, type, onChanged }: { p: Prop; type: string; onChanged: () => void }) {
  usePropertyTypes()
  const set = propertyChecksNow(), edit = canEditPropertyTypesNow()
  const [own, setOwn] = useState<string[] | null>(p.check_kinds ?? null), [busy, setBusy] = useState(false)
  const now = kindsFor(set, type, own), tn = type || 'property with no type'
  const save = async (v: string[] | null) => { setBusy(true); const e = await patchRecord(`/api/properties/${p.id}`, { check_kinds: v }, ['/api/properties']); setBusy(false); if (e) { window.alert(e); return false } setOwn(v); onChanged(); return true }
  const addKind = async () => { const n = window.prompt('New kind of check (for example: Fire safety):')?.trim().slice(0, 40); if (!n) return; if (!set.kinds.some(k => k.toLowerCase() === n.toLowerCase()) && !(await savePropertyChecks({ ...set, kinds: [...set.kinds, n] }))) return; await save([...now, n]) }
  return (
    <div className="space-y-2 border-t border-gray-200 pt-3">
      <p className="text-sm font-bold text-gray-900">Checked for <span className="font-normal text-gray-500">{own ? '(its own choice)' : `(the same as every ${tn})`}</span></p>
      <div className="flex flex-wrap gap-1.5">
        {(edit ? set.kinds : now).map(k => { const on = now.includes(k), c = p.kind_checks?.[k]; return (
          <button key={k} type="button" disabled={!edit || busy} aria-pressed={on} onClick={() => void save(on ? now.filter(x => x !== k) : [...now, k])} className={`rounded-xl border px-3 py-1 text-left text-[13px] font-semibold ${on ? 'border-emerald-600 bg-emerald-50 text-emerald-900' : 'border-gray-300 bg-white text-gray-500'}`}>{on ? '✓ ' : ''}{k}{on && <span className="block text-[11px] font-normal text-gray-600">{c ? `${c.result === 'faulty' ? 'Not OK' : 'OK'} · ${when(c.at)}` : 'never checked'}</span>}</button>) })}
        {edit && <button type="button" disabled={busy} onClick={() => void addKind()} className="rounded-xl border border-dashed border-gray-400 px-3 py-1 text-[13px] font-semibold text-gray-700">＋ New kind</button>}
        {!edit && now.length === 0 && <span className="text-[13px] text-gray-500">Nothing.</span>}
      </div>
      {edit && own && <div className="flex flex-wrap gap-1.5">
        <button type="button" disabled={busy} onClick={async () => { if (!confirm(`Use ${now.join(', ') || 'no checks'} for every ${tn}? A property with its own choice keeps it.`)) return; if (await savePropertyChecks({ ...set, byType: { ...set.byType, [type]: now } })) await save(null) }} className="rounded-lg bg-[#14213D] px-3 py-1.5 text-[13px] font-bold text-white">Use for every {tn}</button>
        <button type="button" disabled={busy} onClick={() => void save(null)} className="rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-semibold text-gray-800">Same as its type</button>
      </div>}
    </div>
  )
}
function NewPropertySheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  usePropertyTypes()   // re-draws when the shop's list of types changes
  const { data: session } = useSession()
  const mgr = isOwnerLevel(session?.user as never)
  const { data: shopSet, reload: reloadSet } = useJson<{ propertiesSeparate?: boolean; data?: { propertiesSeparate?: boolean } }>('/api/shop-settings', {})
  const separate = shopSet?.propertiesSeparate ?? shopSet?.data?.propertiesSeparate ?? true
  const [name, setName] = useState('')
  const [type, setType] = useState('')   // the Type is hidden on this page (kept in the data); a new property has no type
  const [acct, setAcct] = useState('')   // the account it goes under (a property account)
  const { data: accRaw } = useJson<{ accounts?: { name: string; properties: number }[]; listed?: string[] }>('/api/property-accounts', {})
  const propAccounts = Array.from(new Set([...(accRaw?.accounts ?? []).filter(a => a.properties > 0).map(a => a.name), ...(accRaw?.listed ?? [])])).sort((x, y) => x.localeCompare(y))
  const [ownedBefore, setOwnedBefore] = useState(false)
  const [prec, setPrec] = useState<'exact' | 'month' | 'year' | 'unknown'>('exact')
  const [date, setDate] = useState('')
  const [amount, setAmount] = useState('')
  const [vendor, setVendor] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function save() {
    setBusy(true); setErr('')
    const r = await fetch('/api/properties', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'new', name, account_name: acct || null, property_type: type || null, owned_before: ownedBefore, date_precision: ownedBefore ? 'unknown' : prec, acquired_date: ownedBefore ? '' : date, amount: amount === '' ? null : amount, vendor_name: vendor || null }) })
    const d = await r.json().catch(() => ({}))
    setBusy(false)
    if (!r.ok) { setErr(d.error || 'Could not save.'); return }
    onSaved()
  }
  async function setSeparate(v: boolean) { await fetch('/api/shop-settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ propertiesSeparate: v }) }); dropJson('/api/shop-settings'); reloadSet() }
  const dateType = prec === 'exact' ? 'date' : prec === 'month' ? 'month' : 'number'
  return (
    <div className="fixed inset-0 z-[85] flex items-end bg-black/40" onClick={onClose}>
      <div className="max-h-[92vh] w-full space-y-3 overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2"><p className="text-[17px] font-bold text-gray-900">＋ New property</p><button type="button" onClick={onClose} className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-semibold text-gray-700">Close</button></div>
        <div><label className={lab}>What is it?</label><input value={name} onChange={e => setName(e.target.value)} placeholder={type === SPACE ? 'For example: Front counter' : 'For example: HP LaserJet printer'} className={box} /></div>
        <div><label className={lab}>Account (the property goes under it)</label><select value={acct} onChange={e => setAcct(e.target.value)} className={box}><option value="">Its own name (the account is named after it)</option>{propAccounts.map(a => <option key={a} value={a}>{a}</option>)}</select></div>
        {type === SPACE ? <p className="rounded-xl bg-gray-50 p-3 text-[13px] text-gray-700">A space is a part of the shop. It needs only a name: no date and no cost.</p> : <>
        <label className="flex items-start gap-3 rounded-xl bg-gray-50 p-3 text-base font-semibold text-gray-800"><input type="checkbox" checked={ownedBefore} onChange={e => { setOwnedBefore(e.target.checked); if (e.target.checked) { setPrec('unknown'); setDate('') } else if (prec === 'unknown') setPrec('exact') }} className="mt-0.5 h-5 w-5" /><span>Owned before the app<span className="block text-[12px] font-normal text-gray-500">Records the property only. No money entry, so no account balance changes.</span></span></label>
        {!ownedBefore && <div>
          <label className={lab}>When did we get it?</label>
          <div className="mb-1.5 flex flex-wrap gap-1.5">
            {([['exact', 'Exact date'], ['month', 'About a month'], ['year', 'About a year'], ...(ownedBefore ? [['unknown', "Don't know"]] : [])] as [typeof prec, string][]).map(([k, l]) => <button key={k} type="button" onClick={() => { setPrec(k); setDate('') }} aria-pressed={prec === k} className={`rounded-full px-3 py-1 text-[13px] font-semibold ${prec === k ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700'}`}>{l}</button>)}
          </div>
          {prec !== 'unknown' && <input type={dateType} value={date} onChange={e => setDate(e.target.value)} placeholder={prec === 'year' ? 'For example 2024' : undefined} className={box} />}
          {prec !== 'exact' && prec !== 'unknown' && <p className="mt-1 text-[12px] text-gray-500">It shows as &quot;about&quot; in the list, and you can correct it later.</p>}
        </div>}
        <div><label className={lab}>{ownedBefore ? 'What it cost (optional)' : 'What it cost (₵)'}</label><input type="number" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} className={box} /></div>
        <div><label className={lab}>Bought from (optional)</label><input value={vendor} onChange={e => setVendor(e.target.value)} className={box} /></div>
        </>}
        {err && <p className="text-center text-sm font-medium text-red-600">{err}</p>}
        <button type="button" disabled={busy} onClick={() => void save()} className="w-full rounded-xl bg-green-600 py-4 text-base font-semibold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save property'}</button>
        {mgr && <label className="flex items-start gap-3 border-t border-gray-200 pt-3 text-[13px] text-gray-700"><input type="checkbox" checked={separate} onChange={e => void setSeparate(e.target.checked)} className="mt-0.5 h-5 w-5" /><span><b>Enter properties here, not in Expenses</b><span className="block text-gray-500">On: Expenses lists running costs only and has no property tick. Off: one combined list, as before.</span></span></label>}
      </div>
    </div>
  )
}
