import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting, timesDisplay } from '@/lib/shopSettings'
import { EVER_STAFF } from '@/lib/staffList'
import { NextRequest } from 'next/server'

// The kinds of property (equipment) the shop has: owner-editable, with the original six as the default.
export const DEFAULT_PROPERTY_TYPES = ['Printer', 'Computer', 'Banners', 'Seating', 'Tables', 'Lamination']

// GET -- the shop-wide display settings everyone's pages follow. PATCH { times: { hidden: [names], hideEmpty } } -- the owner and Joe set them.
export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  try { return success({ times: await timesDisplay(), propertiesSeparate: await getSetting<boolean>('properties_separate', true), teamName: await getSetting<string>('team_name', 'Team'), propertyTypes: await getSetting<string[]>('property_types', DEFAULT_PROPERTY_TYPES), timesMissingFrom: await getSetting<string>('times_missing_from', '2025-05-14'), canEditTypes: isOwnerLevel(session.user as never) }) } catch (e) { return handleError('shop-settings GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe change what the team sees.')
  try {
    const b = await req.json().catch(() => ({}))
    // The name of the Team box at the top and the Team page (default "Team"; it was "Shop" until 14 Dec 2026).
    if (typeof b.teamName === 'string') {
      const n = b.teamName.trim().slice(0, 20)
      if (!n) return badRequest('Give the Team box a name.')
      await setSetting('team_name', n, actorKey(session.user as never))
      return success({ teamName: n })
    }
    // From which day "times missing" is counted (default 14 May 2025, the first day times were recorded).
    if (typeof b.timesMissingFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.timesMissingFrom)) {
      await setSetting('times_missing_from', b.timesMissingFrom, actorKey(session.user as never))
      return success({ timesMissingFrom: b.timesMissingFrom })
    }
    // The list of property types (Settings first: the owner and Joe add one straight from the Type picker).
    if (Array.isArray(b.propertyTypes)) {
      const list = Array.from(new Set((b.propertyTypes as unknown[]).map(x => String(x).trim().slice(0, 40)).filter(Boolean)))
      if (!list.length) return badRequest('Keep at least one type.')
      await setSetting('property_types', list, actorKey(session.user as never))
      return success({ propertyTypes: list })
    }
    // Properties are entered on the Properties page and kept out of the Expenses list (default on). Off: one combined list, as before.
    if (typeof b.propertiesSeparate === 'boolean') {
      await setSetting('properties_separate', b.propertiesSeparate, actorKey(session.user as never))
      return success({ times: await timesDisplay(), propertiesSeparate: b.propertiesSeparate })
    }
    const hidden = (Array.isArray(b.times?.hidden) ? b.times.hidden : []).map((x: unknown) => String(x).toLowerCase()).filter((x: string) => EVER_STAFF.includes(x))
    await setSetting('times_display', { hidden, hideEmpty: !!b.times?.hideEmpty }, actorKey(session.user as never))
    return success({ times: await timesDisplay() })
  } catch (e) { return handleError('shop-settings PATCH', e) }
}
