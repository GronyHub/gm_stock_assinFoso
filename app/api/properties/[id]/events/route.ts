import { requireAuth, getActorName, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { logActivity } from '@/lib/logger'
import { NextRequest } from 'next/server'

type Ctx = { params: Promise<{ id: string }> }

// A property's history: what happened to it, newest first. Changes and Thursday confirmations are written automatically when its state is saved;
// anyone can add a note about something else that happened (sent for repair, repaired, moved, lost, found...).
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { error } = await requireAuth()
  if (error) return error
  const { id } = await params
  try {
    const rows = await sql`SELECT id, at, kind, note, by FROM property_events WHERE property_id = ${Number(id)} ORDER BY at DESC, id DESC LIMIT 200`
    return success(rows)
  } catch (e) {
    return handleError('GET /api/properties/[id]/events', e)
  }
}

const KINDS = ['note', 'repair_sent', 'repaired', 'moved', 'lost', 'found', 'sold', 'other']
export async function POST(req: NextRequest, { params }: Ctx) {
  const { session, error } = await requireAuth()
  if (error) return error
  const { id } = await params
  const b = await req.json().catch(() => ({})) as { kind?: string; note?: string }
  const note = String(b.note ?? '').trim()
  const kind = KINDS.includes(String(b.kind)) ? String(b.kind) : 'note'
  if (note.length < 3) return badRequest('Write what happened (at least a few words).')
  try {
    const [p] = await sql`SELECT name FROM properties WHERE id = ${Number(id)}`
    if (!p) return badRequest('Property not found')
    const [row] = await sql`INSERT INTO property_events (property_id, kind, note, by) VALUES (${Number(id)}, ${kind}, ${note.slice(0, 1000)}, ${getActorName(session)}) RETURNING id, at, kind, note, by`
    await logActivity(getActorName(session), 'noted a property', `${p.name}: ${note.slice(0, 80)}`, 300)
    return success(row)
  } catch (e) {
    return handleError('POST /api/properties/[id]/events', e)
  }
}
