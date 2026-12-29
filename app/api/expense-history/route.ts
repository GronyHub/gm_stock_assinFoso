import { NextRequest } from 'next/server'
import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { ensurePropertyChecks } from '@/lib/propertyChecks'

// GET ?expense=ID: the property an expense bought (if any), its photo, and its whole history (30 Dec 2026, for the expense sheet).
export async function GET(req: NextRequest) {
  const { error } = await requireAuth()
  if (error) return error
  const expense = Number(req.nextUrl.searchParams.get('expense'))
  if (!expense) return badRequest('Which expense?')
  try {
    await ensurePropertyChecks()
    await sql`ALTER TABLE properties ADD COLUMN IF NOT EXISTS photo_url TEXT`.catch(() => {})
    const [p] = await sql`SELECT id, photo_url FROM properties WHERE expense_id = ${expense}`
    if (!p) return success({ property: null, events: [] })
    const events = await sql`SELECT id, at, kind, note, by, result, photo_url, check_kind FROM property_events WHERE property_id = ${p.id} ORDER BY at DESC, id DESC LIMIT 300`
    return success({ property: { id: p.id, photo_url: p.photo_url ?? null }, events })
  } catch (e) { return handleError('expense-history GET', e) }
}
