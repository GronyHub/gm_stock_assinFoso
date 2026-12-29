'use client'
import { useEffect, useState } from 'react'
import { setTeamName, teamName } from './taskPage'
import { DEFAULT_LEAVE_OUT, type PropertyLeaveOut } from './propertyLeaveOut'
import { DEFAULT_PROPERTY_CHECKS, type PropertyChecks } from './propertyKinds'

// The shop's property types (Printer, Computer...): a shop setting the owner and Joe can add to from any Type picker. Loaded once and shared.
const DEFAULT = ['Printer', 'Computer', 'Banners', 'Seating', 'Tables', 'Lamination', 'Space']
let cached: { types: string[]; canEdit: boolean } | null = null
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()
function load() {
  if (!loading) loading = fetch('/api/shop-settings', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => {
    const d = j?.data ?? j
    setTeamName(d?.teamName)
    if (d?.propertyLeaveOut?.groups) leaveOut = d.propertyLeaveOut
    if (d?.propertyChecks?.kinds) checks = d.propertyChecks
    if (d?.topRow) topRow = { ...topRow, ...d.topRow }
    if (d?.bottomBar) bottomBar = d.bottomBar
    staffChips = Array.isArray(d?.teamStaffChips) ? d.teamStaffChips : staffChips
    cached = { types: Array.isArray(d?.propertyTypes) && d.propertyTypes.length ? d.propertyTypes : DEFAULT, canEdit: !!d?.canEditTypes }
    listeners.forEach(f => f())
  }).catch(() => { cached = { types: DEFAULT, canEdit: false } })
  return loading
}
// The item groups and names that are not properties (Properties > Left out).
let leaveOut: PropertyLeaveOut = DEFAULT_LEAVE_OUT
export const propertyLeaveOutNow = () => leaveOut
export async function savePropertyLeaveOut(v: PropertyLeaveOut): Promise<boolean> {
  const r = await fetch('/api/shop-settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ propertyLeaveOut: v }) }).catch(() => null)
  const j = await r?.json().catch(() => null)
  if (!r || !r.ok) { window.alert(j?.error ?? 'Could not save.'); return false }
  leaveOut = (j?.data ?? j).propertyLeaveOut; listeners.forEach(f => f()); return true
}
// The kinds of check and which each type gets (a shop setting, changed on a property by the owner and Joe). usePropertyTypes() re-draws when it changes.
let checks: PropertyChecks = DEFAULT_PROPERTY_CHECKS
export const propertyChecksNow = () => checks
export async function savePropertyChecks(v: PropertyChecks): Promise<boolean> {
  const r = await fetch('/api/shop-settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ propertyChecks: v }) }).catch(() => null)
  const j = await r?.json().catch(() => null)
  if (!r || !r.ok) { window.alert(j?.error ?? 'Could not save.'); return false }
  checks = (j?.data ?? j).propertyChecks; listeners.forEach(f => f()); return true
}
export const NEW_TYPE = '__new_type'
// Asks for the new type's name, saves it to the shop list and returns it (null when cancelled or refused).
export async function addPropertyType(): Promise<string | null> {
  const name = typeof window !== 'undefined' ? window.prompt('New property type (for example: Camera, Fan, Generator):')?.trim() : ''
  if (!name) return null
  const cur = cached?.types ?? DEFAULT
  if (cur.some(t => t.toLowerCase() === name.toLowerCase())) return cur.find(t => t.toLowerCase() === name.toLowerCase())!
  const r = await fetch('/api/shop-settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ propertyTypes: [...cur, name] }) }).catch(() => null)
  if (!r || !r.ok) { const j = await r?.json().catch(() => null); window.alert(j?.error ?? 'Could not add the type.'); return null }
  cached = { types: [...cur, name], canEdit: cached?.canEdit ?? true }
  listeners.forEach(f => f())
  return name
}
export function usePropertyTypes(): { types: string[]; canEdit: boolean } {
  const [, bump] = useState(0)
  useEffect(() => { const f = () => bump(n => n + 1); listeners.add(f); if (!cached) void load(); return () => { listeners.delete(f) } }, [])
  return cached ?? { types: DEFAULT, canEdit: false }
}
// For lists built outside a component (column renders): the current list.
export const propertyTypesNow = () => cached?.types ?? DEFAULT
export const canEditPropertyTypesNow = () => !!cached?.canEdit

// The Team box and page name (Settings > Team box name), from the same shop settings load.
export function useTeamName(): string {
  const [, bump] = useState(0)
  useEffect(() => { const f = () => bump(n => n + 1); listeners.add(f); if (!cached) void load(); return () => { listeners.delete(f) } }, [])
  return teamName()
}
// Asks the owner for the new name and saves it (Settings > Team box name).
export async function renameTeam(): Promise<void> {
  const name = window.prompt('Name of the Team box at the top and the Team page:', teamName())?.trim()
  if (!name) return
  const r = await fetch('/api/shop-settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ teamName: name }) }).catch(() => null)
  if (!r || !r.ok) { const j = await r?.json().catch(() => null); window.alert(j?.error ?? 'Could not save the name.'); return }
  setTeamName(name); listeners.forEach(f => f())
}

// The Team page chips staff see (Settings > Team page for staff). Default none: staff use the bottom-bar team pages.
let staffChips: string[] = []
export function useTeamStaffChips(): string[] {
  const [, bump] = useState(0)
  useEffect(() => { const f = () => bump(n => n + 1); listeners.add(f); if (!cached) void load(); return () => { listeners.delete(f) } }, [])
  return staffChips
}
export async function saveTeamStaffChips(list: string[]): Promise<boolean> {
  const r = await fetch('/api/shop-settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ teamStaffChips: list }) }).catch(() => null)
  if (!r || !r.ok) { const j = await r?.json().catch(() => null); window.alert(j?.error ?? 'Could not save.'); return false }
  staffChips = list; listeners.forEach(f => f()); return true
}

// What each box in the top photo row shows (Settings > Top row).
export type TopRow = { sales: boolean; points: boolean; timeBar: boolean; initials: boolean; waiting: boolean; names: boolean }
let topRow: TopRow = { sales: true, points: true, timeBar: true, initials: false, waiting: false, names: true }
export function useTopRow(): TopRow {
  const [, bump] = useState(0)
  useEffect(() => { const f = () => bump(n => n + 1); listeners.add(f); if (!cached) void load(); return () => { listeners.delete(f) } }, [])
  return topRow
}
export async function saveTopRow(v: TopRow): Promise<boolean> {
  const r = await fetch('/api/shop-settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topRow: v }) }).catch(() => null)
  if (!r || !r.ok) { const j = await r?.json().catch(() => null); window.alert(j?.error ?? 'Could not save.'); return false }
  topRow = v; listeners.forEach(f => f()); return true
}

// The bottom bar as the owner set it (Settings > Bottom bar); null until set, when the app's own order applies.
export type BottomBar = { order: string[]; hidden: string[]; ownerOnly: string[] }
let bottomBar: BottomBar | null = null
export function useBottomBar(): BottomBar | null {
  const [, bump] = useState(0)
  useEffect(() => { const f = () => bump(n => n + 1); listeners.add(f); if (!cached) void load(); return () => { listeners.delete(f) } }, [])
  return bottomBar
}
export async function saveBottomBar(v: BottomBar): Promise<boolean> {
  const r = await fetch('/api/shop-settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bottomBar: v }) }).catch(() => null)
  if (!r || !r.ok) { const j = await r?.json().catch(() => null); window.alert(j?.error ?? 'Could not save.'); return false }
  bottomBar = v; listeners.forEach(f => f()); return true
}
