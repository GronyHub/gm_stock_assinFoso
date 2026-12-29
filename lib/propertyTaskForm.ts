import type { FField } from '@/app/(protected)/item/_hub/ListEngine'
import { staffLabel } from '@/lib/staffList'

// The one form of a property's task, used on the property and in the To do table, so both always have the same settings.
export type PropTask = { id: number; property_id?: number; prop?: string; title: string; notes: string | null; assigned_to: string | null; due: string | null; due_time: string | null; remind_min: number | null; vendor: string | null; after_done: string | null; back_on: string | null; canEdit: boolean; canTick: boolean }
export type PropTaskData = { tasks: PropTask[]; staff: string[]; vendors: string[]; properties?: { id: number; name: string }[] }
export const REMIND: [string, string][] = [['0', 'At the time'], ['15', '15 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before'], ['120', '2 hours before'], ['-1', 'No reminder']]
export const AFTER: [string, string][] = [['', 'Nothing changes'], ['away', 'It has left the shop: mark it Away'], ['back', 'It is back: mark it Available']]
export function propTaskFields(d: PropTaskData, t: PropTask | null, pick = false): FField[] {
  return [
    ...(pick ? [{ key: 'property', label: 'Which property', kind: 'select' as const, value: '', options: [['', 'Choose'], ...(d.properties ?? []).map(p => [String(p.id), p.name] as [string, string])] as [string, string][] }] : []),
    { key: 'title', label: 'What to do', kind: 'text', value: t?.title ?? '', hint: 'For example: Call Dela to come and fix it' },
    { key: 'who', label: 'Who does it', kind: 'select', value: t?.assigned_to ?? '', options: [['', 'Choose'], ...d.staff.map(n => [n, staffLabel(n)] as [string, string])] },
    { key: 'day', label: 'Day', kind: 'date', value: t?.due ?? new Date().toISOString().slice(0, 10) },
    { key: 'time', label: 'Time (optional)', kind: 'time', value: t?.due_time ?? '' },
    { key: 'remind', label: 'Remind them', kind: 'select', value: String(t?.remind_min ?? 0), options: REMIND, hint: 'A card on their screen while the app is open. It needs a time.' },
    { key: 'vendor', label: 'Vendor or repairer (optional)', kind: 'text', value: t?.vendor ?? '', list: d.vendors, hint: 'Pick a vendor or type a name.' },
    { key: 'after', label: 'When it is done', kind: 'select', value: t?.after_done ?? '', options: AFTER },
    { key: 'back', label: 'Bring it back on (if it leaves the shop)', kind: 'date', value: t?.back_on ?? '', hint: 'A task to bring it back is made for this day. Empty: 7 days after it left.' },
    { key: 'notes', label: 'Notes (optional)', kind: 'area', value: t?.notes ?? '' },
  ]
}
// Saves, and tells the open lists to read themselves again. Returns the message when it is refused.
export async function sendPropTask(method: 'POST' | 'PATCH' | 'DELETE', body?: unknown, q = ''): Promise<string | null> {
  const r = await fetch('/api/property-tasks' + q, { method, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }).catch(() => null)
  if (!r || !r.ok) return (await r?.json().catch(() => null))?.error ?? 'Could not save.'
  window.dispatchEvent(new Event('my-day-changed'))
  window.dispatchEvent(new CustomEvent('json-reload', { detail: '/api/properties' }))
  return null
}
export const propTaskLate = (t: { due: string | null; due_time: string | null }) => { const n = new Date().toISOString(); return !!t.due && (t.due < n.slice(0, 10) || (t.due === n.slice(0, 10) && !!t.due_time && t.due_time <= n.slice(11, 16))) }
