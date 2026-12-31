import { requireAuth, getActorName, badRequest, notFound, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { logActivity } from '@/lib/logger'
import { isOwnerLevel } from '@/lib/roles'
import { applyLeaveOut } from '@/lib/propertyApply'
import { ensurePropertyChecks } from '@/lib/propertyChecks'
import { NextRequest } from 'next/server'

type Ctx = { params: Promise<{ id: string }> }

const AVAILABILITY_VALUES = ['available', 'not_available']
const WORKING_VALUES = ['working', 'not_working']

function describeProperty(name: string, date: string | null) {
  return date ? `${name} on ${String(date).slice(0, 10)}` : name
}

// Updates a property's tracked-asset fields directly on the properties
// table -- these no longer live on expenses/expense_properties, so a
// GMC-drawn property (which never created an expense) can still be marked
// available/working/located same as an externally-bought one.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { session, error } = await requireAuth()
  if (error) return error

  const { id } = await params
  const body = await req.json() as {
    vendor_name?: string | null       // who was paid: the property's vendor, and its expense's vendor (owner and Joe)
    property_status?: string
    property_type?: string | null
    availability?: 'available' | 'not_available'
    working?: 'working' | 'not_working' | null
    location?: string | null
    notWorkingReason?: string | null
    notAvailableReason?: string | null
    stock_use?: boolean
    keep_in_list?: boolean            // show it whatever its item group or name says
    photo_url?: string | null         // a photo of the property (anyone who can see it)
    name?: string                     // the property's name (owner and Joe): on its expense when it has one
    account?: string | null           // the account: the expense's account, or the property's own when it has no expense (owner and Joe)
    check_kinds?: string[] | null     // the kinds of check of this one property; null = the ones of its type (owner and Joe)
    acquired_date?: string | null     // only for a property with no expense (owned before the app): its date can be corrected
    date_precision?: 'exact' | 'month' | 'year' | 'unknown'
    amount?: number | string | null   // what it cost: only for a property with no expense (owned before the app)
    confirm?: 'availability' | 'working' | 'both'   // the Thursday check: stamps when someone confirmed it
  }

  if (body.property_status !== undefined && !['at_shop', 'not_at_shop', 'spoilt'].includes(body.property_status)) {
    return badRequest('Invalid status')
  }
  if (body.availability !== undefined && !AVAILABILITY_VALUES.includes(body.availability)) {
    return badRequest('Invalid availability')
  }
  if (body.working != null && !WORKING_VALUES.includes(body.working)) {
    return badRequest('Invalid working status')
  }

  if ((body.account !== undefined || body.name !== undefined) && !isOwnerLevel(session.user as never)) return badRequest('Only the owner or Joe changes the name or the account.')
  if (body.check_kinds !== undefined && !isOwnerLevel(session.user as never)) return badRequest('Only the owner or Joe chooses what is checked.')

  try {
    if (body.photo_url !== undefined) {
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS photo_url TEXT`.catch(() => {})
      const u = typeof body.photo_url === 'string' && body.photo_url ? body.photo_url.slice(0, 500) : null
      await sql`UPDATE properties SET photo_url = ${u}, updated_at = NOW() WHERE id = ${Number(id)}`
      await sql`INSERT INTO property_events (property_id, kind, note, by) VALUES (${Number(id)}, 'note', ${u ? 'Photo added' : 'Photo removed'}, ${getActorName(session)})`
      return success({ ok: true })
    }
    if (body.vendor_name !== undefined) {
      if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner or Joe changes a vendor.')
      const v = typeof body.vendor_name === 'string' && body.vendor_name.trim() ? body.vendor_name.trim().slice(0, 120) : null
      await sql`UPDATE properties SET vendor_name = ${v}, updated_at = NOW() WHERE id = ${Number(id)}`
      await sql`UPDATE expenses SET vendor_name = ${v} WHERE id = (SELECT expense_id FROM properties WHERE id = ${Number(id)})`
      return success({ ok: true })
    }
    if (body.name !== undefined) {
      const nm = String(body.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 200)
      if (nm.length < 2) return badRequest('Write the name.')
      const [cur] = await sql`SELECT p.expense_id, COALESCE(NULLIF(TRIM(e.description), ''), p.name) AS label FROM properties p LEFT JOIN expenses e ON e.id = p.expense_id WHERE p.id = ${Number(id)}`
      if (!cur) return notFound()
      if (cur.expense_id != null) await sql`UPDATE expenses SET description = ${nm} WHERE id = ${cur.expense_id}`
      await sql`UPDATE properties SET name = ${nm}, updated_at = NOW() WHERE id = ${Number(id)}`
      if (cur.label !== nm) await sql`INSERT INTO property_events (property_id, kind, note, by) VALUES (${Number(id)}, 'change', ${`Name: ${cur.label} → ${nm}`}, ${getActorName(session)})`
      return success({ ok: true })
    }
    if (body.account !== undefined) {
      const acct = String(body.account ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
      if (acct.length < 2) return badRequest('Write the account name.')
      await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS account_name TEXT`.catch(() => {})
      const [cur] = await sql`SELECT expense_id FROM properties WHERE id = ${Number(id)}`
      if (!cur) return notFound()
      if (cur.expense_id != null) await sql`UPDATE expenses SET expense_account = ${acct} WHERE id = ${cur.expense_id}`
      else await sql`UPDATE properties SET account_name = ${acct}, updated_at = NOW() WHERE id = ${Number(id)}`
      await sql`INSERT INTO accounts (name) VALUES (${acct}) ON CONFLICT (name) DO NOTHING`.catch(() => {})
      await sql`INSERT INTO property_events (property_id, kind, note, by) VALUES (${Number(id)}, 'change', ${`Account: ${acct}`}, ${getActorName(session)})`
      return success({ ok: true })
    }
    if (body.check_kinds !== undefined) {
      await ensurePropertyChecks()
      const ks = Array.isArray(body.check_kinds) ? body.check_kinds.map(k => String(k).trim().slice(0, 40)).filter(Boolean).slice(0, 30) : null
      if (ks) await sql`UPDATE properties SET check_kinds = ${ks}::text[], updated_at = NOW() WHERE id = ${Number(id)}`
      else await sql`UPDATE properties SET check_kinds = NULL, updated_at = NOW() WHERE id = ${Number(id)}`
      await sql`INSERT INTO property_events (property_id, kind, note, by) VALUES (${Number(id)}, 'change', ${`Checked for: ${ks ? ks.join(', ') || 'nothing' : 'the same as its type'}`}, ${getActorName(session)})`
      return success({ ok: true })
    }
    const [before] = await sql`SELECT property_status, property_type, availability, working, location, not_working_reason, not_available_reason FROM properties WHERE id = ${Number(id)}`
    const [row] = await sql`
      UPDATE properties SET
        property_status = COALESCE(${body.property_status ?? null}, property_status),
        property_type = CASE WHEN ${body.property_type !== undefined} THEN ${body.property_type ?? null} ELSE property_type END,
        availability = CASE WHEN ${body.availability !== undefined} THEN ${body.availability ?? null} ELSE availability END,
        working = CASE WHEN ${body.working !== undefined} THEN ${body.working ?? null} ELSE working END,
        location = CASE WHEN ${body.location !== undefined} THEN ${body.location ?? null} ELSE location END,
        not_working_reason = CASE WHEN ${body.notWorkingReason !== undefined} THEN ${body.notWorkingReason ?? null} ELSE not_working_reason END,
        not_available_reason = CASE WHEN ${body.notAvailableReason !== undefined} THEN ${body.notAvailableReason ?? null} ELSE not_available_reason END,
        stock_use = CASE WHEN ${body.stock_use !== undefined} THEN ${body.stock_use ?? false} ELSE stock_use END,
        keep_in_list = CASE WHEN ${body.keep_in_list !== undefined} THEN ${body.keep_in_list ?? false} ELSE keep_in_list END,
        avail_checked_at = CASE WHEN ${body.confirm === 'availability' || body.confirm === 'both'} THEN NOW() ELSE avail_checked_at END,
        working_checked_at = CASE WHEN ${body.confirm === 'working' || body.confirm === 'both'} THEN NOW() ELSE working_checked_at END,
        updated_at = NOW()
      WHERE id = ${Number(id)}
      RETURNING id, name, acquired_date, property_status, property_type, availability, working, location, not_working_reason, not_available_reason
    `
    if (!row) return notFound()
    if (body.keep_in_list !== undefined || body.stock_use !== undefined) await applyLeaveOut()   // this one's expense follows its new place at once
    if (body.date_precision !== undefined || body.acquired_date !== undefined) {
      const prec = ['exact', 'month', 'year', 'unknown'].includes(String(body.date_precision)) ? String(body.date_precision) : 'exact'
      const raw = String(body.acquired_date ?? '')
      const date = prec === 'unknown' ? null : prec === 'month' ? raw.slice(0, 7) + '-01' : prec === 'year' ? raw.slice(0, 4) + '-01-01' : raw
      if (prec !== 'unknown' && !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return badRequest('Enter the date.')
      await sql`UPDATE properties SET acquired_date = ${date}, date_precision = ${prec}, updated_at = NOW() WHERE id = ${Number(id)} AND expense_id IS NULL`
      // A date known now: the task to fill it in is done.
      if (prec !== 'unknown') await sql`UPDATE custom_tasks SET done = true WHERE property_id = ${Number(id)} AND title LIKE 'Fill in the date bought%' AND NOT COALESCE(done, false)`.catch(() => {})
    }
    if (body.amount !== undefined) {
      const amt = body.amount === '' || body.amount == null ? null : Number(body.amount)
      if (amt != null && (!isFinite(amt) || amt < 0)) return badRequest('The cost is not a number.')
      await sql`UPDATE properties SET amount = ${amt}, updated_at = NOW() WHERE id = ${Number(id)} AND expense_id IS NULL`
    }

    const parts: string[] = []
    if (body.property_status !== undefined) parts.push(`status → ${body.property_status}`)
    if (body.availability !== undefined) parts.push(body.availability === 'available' ? 'Available' : 'Not Available')
    if (body.working) parts.push(body.working === 'working' ? 'Working' : 'Not Working')
    if (body.location) parts.push(body.location)
    await logActivity(getActorName(session), 'edited property', `${describeProperty(row.name, row.acquired_date)}${parts.length ? ' — ' + parts.join(', ') : ''}`, 600)

    // The lifecycle record: every change to the property's state, and every Thursday confirmation, is written to its history.
    try {
      const who = getActorName(session)
      const lab: Record<string, string> = { property_status: 'Status', property_type: 'Type', availability: 'Available', working: 'Working', location: 'Location', not_working_reason: 'Why not working', not_available_reason: 'Why not available' }
      const nice = (k: string, v: unknown) => (v == null || v === '' ? 'none' : k === 'property_status' ? ({ at_shop: 'at the shop', not_at_shop: 'not at the shop', spoilt: 'spoilt' } as Record<string, string>)[String(v)] ?? String(v) : k === 'availability' ? (v === 'available' ? 'available' : 'not available') : k === 'working' ? (v === 'working' ? 'working' : 'needs repair') : String(v))
      if (before) for (const k of Object.keys(lab)) {
        const a = (before as Record<string, unknown>)[k] ?? null, b = (row as Record<string, unknown>)[k] ?? null
        if (a !== b) await sql`INSERT INTO property_events (property_id, kind, note, by) VALUES (${Number(id)}, 'change', ${`${lab[k]}: ${nice(k, a)} → ${nice(k, b)}`}, ${who})`
      }
      if (body.confirm) await sql`INSERT INTO property_events (property_id, kind, note, by) VALUES (${Number(id)}, 'check', ${body.confirm === 'availability' ? 'Confirmed: ' + nice('availability', row.availability) : body.confirm === 'working' ? 'Confirmed: ' + nice('working', row.working) : 'Confirmed availability and working'}, ${who})`
    } catch (e) { console.error('property history write failed', e) }
    return success(row)
  } catch (e) {
    return handleError('PATCH /api/properties/[id]', e)
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { session, error } = await requireAuth()
  if (error) return error

  const { id } = await params
  try {
    const [row] = await sql`DELETE FROM properties WHERE id = ${Number(id)} RETURNING id, name, acquired_date`
    if (!row) return notFound()

    await logActivity(getActorName(session), 'deleted property', describeProperty(row.name, row.acquired_date))
    return success({ ok: true })
  } catch (e) {
    return handleError('DELETE /api/properties/[id]', e)
  }
}
