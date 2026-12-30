import { NextRequest } from 'next/server'
import { requireAuth, getActorName, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { archiveProperty, restoreProperty } from '@/lib/propertyMove'
import sql from '@/lib/db'

// POST { to: 'nonprop' | 'property', account?: string }: the owner and Joe move a property between Properties and Non Prop. Exp.
// Moving out keeps the record as history (its expense becomes ordinary). Moving back takes it out of history under a property account.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner or Joe moves a property between Properties and Non Prop. Exp.')
  const { id } = await params
  const b = await req.json().catch(() => ({})) as { to?: string; account?: string }
  const actor = getActorName(session)
  try {
    const [p] = await sql`SELECT id FROM properties WHERE id = ${Number(id)}`
    if (!p) return badRequest('That property is not there any more.')
    if (b.to === 'nonprop') {
      const ok = await archiveProperty(Number(id), actor, 'manual', 'Moved to Non Prop. Exp. It is kept here as history.')
      return ok ? success({ ok: true }) : badRequest('It is already on Non Prop. Exp.')
    }
    if (b.to === 'property') {
      const account = String(b.account ?? '').trim().slice(0, 120)
      if (!account) return badRequest('Choose the property account it goes under.')
      const ok = await restoreProperty(Number(id), actor, account, `Moved back to Properties, under ${account}.`)
      return ok ? success({ ok: true }) : badRequest('It is already on Properties.')
    }
    return badRequest('Say where it goes: to Non Prop. Exp. or back to Properties.')
  } catch (e) {
    return handleError('POST /api/properties/[id]/move', e)
  }
}
