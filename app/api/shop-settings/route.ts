import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting, timesDisplay } from '@/lib/shopSettings'
import { EVER_STAFF } from '@/lib/staffList'
import { NextRequest } from 'next/server'

// The kinds of property (equipment) the shop has: owner-editable, with the original six as the default.
import { DEFAULT_LEAVE_OUT, cleanLeaveOut } from '@/lib/propertyLeaveOut'
import { DEFAULT_PROPERTY_CHECKS, cleanPropertyChecks } from '@/lib/propertyKinds'
export const DEFAULT_PROPERTY_TYPES = ['Printer', 'Computer', 'Banners', 'Seating', 'Tables', 'Lamination', 'Space']

// The Team page chips staff may open (the owner and Joe see them all). Pay, Profile and Logs are never offered to staff.
export const TEAM_STAFF_CHOICES = ['tasks', 'summary', 'dress', 'meeting', 'guide']   // Done, Points, Tasks and rules, Training, Rota and Time are bottom-bar pages for everyone
export const DEFAULT_TEAM_STAFF_CHIPS: string[] = []

// What each box in the top photo row shows (Settings > Top row). Default (14 Dec 2026): sales, points (owner and Joe only) and a thin time bar;
// no initials and no count of waiting tasks.
export const DEFAULT_TOP_ROW = { sales: true, points: true, timeBar: true, initials: false, waiting: false, names: true }

// GET -- the shop-wide display settings everyone's pages follow. PATCH { times: { hidden: [names], hideEmpty } } -- the owner and Joe set them.
export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  try { return success({ liveTodayStrip: await getSetting<boolean>('live_today_strip', false), times: await timesDisplay(), propertiesSeparate: await getSetting<boolean>('properties_separate', true), teamName: await getSetting<string>('team_name', 'Team'), bottomBar: await getSetting<{ order: string[]; hidden: string[]; ownerOnly: string[] } | null>('bottom_bar', null), topRow: { ...DEFAULT_TOP_ROW, ...(await getSetting<Partial<typeof DEFAULT_TOP_ROW>>('top_row', {})) }, teamStaffChips: (await getSetting<string[]>('team_staff_chips', DEFAULT_TEAM_STAFF_CHIPS)).filter(k => TEAM_STAFF_CHOICES.includes(k)), propertyTypes: await getSetting<string[]>('property_types', DEFAULT_PROPERTY_TYPES), propertyLeaveOut: await getSetting('property_leave_out', DEFAULT_LEAVE_OUT), propertyChecks: await getSetting('property_checks', DEFAULT_PROPERTY_CHECKS), timesMissingFrom: await getSetting<string>('times_missing_from', '2025-05-14'), canEditTypes: isOwnerLevel(session.user as never) }) } catch (e) { return handleError('shop-settings GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe change what the team sees.')
  try {
    const b = await req.json().catch(() => ({}))
    // The Today strip on Live (off by default since 16 Dec 2026: its tasks are in To do and Waiting).
    if (typeof b.liveTodayStrip === 'boolean') { await setSetting('live_today_strip', b.liveTodayStrip, actorKey(session.user as never)); return success({ liveTodayStrip: b.liveTodayStrip }) }
    // Which Team page chips staff see (Settings > Team page for staff).
    if (Array.isArray(b.teamStaffChips)) {
      const list = (b.teamStaffChips as unknown[]).map(String).filter(k => TEAM_STAFF_CHOICES.includes(k))
      await setSetting('team_staff_chips', list, actorKey(session.user as never))
      return success({ teamStaffChips: list })
    }
    // The bottom bar (Settings > Bottom bar): the order of the tabs, which are hidden for everyone, and which only the owner and Joe see (padlocked).
    if (b.bottomBar && typeof b.bottomBar === 'object') {
      const list = (x: unknown) => (Array.isArray(x) ? x.map(String).filter(k => /^[a-z0-9:_-]{1,40}$/i.test(k)).slice(0, 80) : [])
      const v = { order: list(b.bottomBar.order), hidden: list(b.bottomBar.hidden), ownerOnly: list(b.bottomBar.ownerOnly) }
      await setSetting('bottom_bar', v, actorKey(session.user as never))
      return success({ bottomBar: v })
    }
    // What the top row shows.
    if (b.topRow && typeof b.topRow === 'object') {
      const v = Object.fromEntries(Object.keys(DEFAULT_TOP_ROW).map(k => [k, !!(b.topRow as Record<string, unknown>)[k]]))
      await setSetting('top_row', v, actorKey(session.user as never))
      return success({ topRow: v })
    }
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
    // The item groups and names that are not properties.
    if (b.propertyLeaveOut !== undefined) {
      const v = cleanLeaveOut(b.propertyLeaveOut)
      if (!v) return badRequest('Could not read the list.')
      await setSetting('property_leave_out', v, actorKey(session.user as never))
      return success({ propertyLeaveOut: v })
    }
    // The kinds of check, and which each type of property gets.
    if (b.propertyChecks !== undefined) {
      const v = cleanPropertyChecks(b.propertyChecks)
      if (!v) return badRequest('Could not read the kinds of check.')
      await setSetting('property_checks', v, actorKey(session.user as never))
      return success({ propertyChecks: v })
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
