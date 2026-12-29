import { requireAuth, getActorName, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { logActivity } from '@/lib/logger'
import { ensurePropertyChecks } from '@/lib/propertyChecks'
import { BASE_KIND } from '@/lib/propertyKinds'
import { NextRequest } from 'next/server'

type Ctx = { params: Promise<{ id: string }> }

// A property's history: what happened to it, newest first. Changes and Thursday confirmations are written automatically when its state is saved;
// anyone can add a note about something else that happened (sent for repair, repaired, moved, lost, found...).
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { error } = await requireAuth()
  if (error) return error
  const { id } = await params
  try {
    await ensurePropertyChecks()
    const rows = await sql`SELECT id, at, kind, note, by, result, photo_url, check_kind FROM property_events WHERE property_id = ${Number(id)} ORDER BY at DESC, id DESC LIMIT 200`
    return success(rows)
  } catch (e) {
    return handleError('GET /api/properties/[id]/events', e)
  }
}

const KINDS = ['note', 'repair_sent', 'repaired', 'moved', 'lost', 'found', 'sold', 'other', 'checked']
export async function POST(req: NextRequest, { params }: Ctx) {
  const { session, error } = await requireAuth()
  if (error) return error
  const { id } = await params
  const b = await req.json().catch(() => ({})) as { kind?: string; note?: string; result?: string; photo_url?: string; check_kind?: string; at?: string }
  let note = String(b.note ?? '').trim()
  const kind = KINDS.includes(String(b.kind)) ? String(b.kind) : 'note'
  const result = kind === 'checked' ? (b.result === 'faulty' ? 'faulty' : 'ok') : null
  const photo = typeof b.photo_url === 'string' && b.photo_url ? b.photo_url.slice(0, 500) : null
  // An entry can carry the date and time it happened (previous history). Without one it is now.
  const atRaw = String(b.at ?? '').trim()
  const at = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2})?$/.test(atRaw) ? atRaw.replace(' ', 'T') : null
  const checkKind = kind === 'checked' ? String(b.check_kind ?? '').trim().slice(0, 40) || BASE_KIND : null
  if (kind === 'checked' && result === 'ok' && !note) note = 'OK'
  if (note.length < (kind === 'checked' && result === 'ok' ? 2 : 3)) return badRequest(result === 'faulty' ? 'Say what is wrong with it.' : 'Write what happened (at least a few words).')
  try {
    const [p] = await sql`SELECT name FROM properties WHERE id = ${Number(id)}`
    if (!p) return badRequest('Property not found')
    await ensurePropertyChecks()
    const [row] = await sql`INSERT INTO property_events (property_id, kind, note, by, result, photo_url, check_kind, at) VALUES (${Number(id)}, ${kind}, ${note.slice(0, 1000)}, ${getActorName(session)}, ${result}, ${photo}, ${checkKind}, COALESCE(${at}::timestamptz, now())) RETURNING id, at, kind, note, by, result, photo_url`
    await logActivity(getActorName(session), kind === 'checked' ? `checked a property: ${result}` : 'noted a property', `${p.name}: ${note.slice(0, 80)}`, 300)
    return success(row)
  } catch (e) {
    return handleError('POST /api/properties/[id]/events', e)
  }
}
