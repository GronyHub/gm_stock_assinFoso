import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { canRecord, meOf } from '@/lib/trainings'
import { starterStatus, starterMandatory, STARTER_DEFAULT_MANDATORY, ensureStarter } from '@/lib/starter'
import sql from '@/lib/db'
import { setSetting } from '@/lib/shopSettings'
import { INDUCTION } from '@/lib/hr'
import { NextRequest } from 'next/server'

// GET ?staff= -- the Starter checklist for one person: enrolled, the first-shift items, what is still missing. A person sees only their own.
// POST { mandatory: string[] } -- the owner and Joe choose which induction items are "first shift" (shop setting starter_mandatory).
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const mgr = canRecord(session.user as never), me = meOf(session.user as never)
    // ?all=1 (owner and Joe): every person enrolled in the Starter checklist, with what is still to tick (279).
    if (mgr && req.nextUrl.searchParams.get('all') === '1') {
      await ensureStarter()
      const people = await sql`SELECT staff, enrolled_at::text AS enrolled_at FROM starter_enrol ORDER BY enrolled_at` as unknown as { staff: string; enrolled_at: string }[]
      const rows = []
      for (const p of people) { const st = await starterStatus(p.staff); rows.push({ staff: p.staff, enrolled_at: p.enrolled_at, missing: st.missing, done: st.mandatory.length - st.missing.length, of: st.mandatory.length }) }
      return success({ mgr, rows })
    }
    const staff = mgr ? String(req.nextUrl.searchParams.get('staff') ?? '').toLowerCase() : me

    if (!staff) return badRequest('Choose a person.')
    return success({ ...(await starterStatus(staff)), mgr, all: INDUCTION, defaults: STARTER_DEFAULT_MANDATORY })
  } catch (e) { return handleError('starter GET', e) }
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!canRecord(session.user as never)) return badRequest('Only the owner and Joe change the Starter checklist.')
  try {
    const b = await req.json().catch(() => ({})) as { mandatory?: unknown }
    if (!Array.isArray(b.mandatory)) return badRequest('Send the list of first-shift items.')
    const list = (b.mandatory as unknown[]).map(String).filter(t => INDUCTION.includes(t))
    await setSetting('starter_mandatory', list, meOf(session.user as never))
    return success({ ok: true, mandatory: await starterMandatory() })
  } catch (e) { return handleError('starter POST', e) }
}
