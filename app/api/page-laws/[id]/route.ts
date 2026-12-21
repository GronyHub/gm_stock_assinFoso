import { requireAuth, badRequest, notFound, success } from '@/lib/api'
import { getIdParam } from '@/lib/api/params'
import sql from '@/lib/db'
import { ensureCompanyLaws, cleanLawBody } from '@/lib/pageLaws'
import { LAW_CATEGORIES, LAW_TYPES, DAY_CODES, LAW_FREQUENCIES } from '@/lib/lawCategories'
import { isOwnerLevel } from '@/lib/roles'
import { syncLawTile } from '@/lib/lawTiles'
import { deleteLaw } from '@/lib/lawDelete'
import { NextRequest } from 'next/server'
import { clearMyDayCache } from '@/lib/myDay'

const denied = 'Only the owner and manager can change tasks and rules.'

// PUT { text } (the old inline edit) or the full law from the Company Laws screen.
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session?.user as any)) return badRequest(denied)

  const lawId = await getIdParam(params)
  const b = await req.json()
  await ensureCompanyLaws()
  if (b.category === undefined && b.law_type === undefined) {
    const trimmed = typeof b.text === 'string' ? b.text.trim() : ''
    if (!trimmed) return badRequest('text is required')
    const [row] = await sql`UPDATE page_laws SET text = ${trimmed} WHERE id = ${lawId} RETURNING id, text, created_at`
    if (!row) return notFound()
    clearMyDayCache()
    return success(row)
  }
  const law = cleanLawBody(b, { categories: LAW_CATEGORIES.map(c => c.key), types: LAW_TYPES.map(t => t.key as string), days: [...DAY_CODES] as string[], freqs: [...LAW_FREQUENCIES] as string[] })
  if (!law.text) return badRequest('The task or rule needs its wording.')
  if (!law.category) return badRequest('Choose a category.')
  if (!law.violations.length) return badRequest('Add at least one violation: what exactly breaks this task or rule, and its points.')
  const [row] = await sql`UPDATE page_laws SET text = ${law.text}, category = ${law.category}, subcategory = ${law.subcategory}, law_type = ${law.law_type},
    days = ${law.days}, law_time = ${law.law_time}, frequency = ${law.frequency}, minutes = ${law.minutes}, dos = ${law.dos}, donts = ${law.donts}, proof = ${law.proof}, points = ${law.points}, assignment = ${law.assignment}, month_day = ${law.month_day}, needs_confirm = ${law.needs_confirm}, flag_key = ${law.flag_key}, flag_per_day = ${law.flag_per_day}, target_measure = ${law.target_measure}, target_n = ${law.target_n}, target_scale = ${law.target_scale}, target_from = ${law.target_from}, target_items = ${law.target_items}, target_ref = ${law.target_ref}, violations = ${JSON.stringify(law.violations)}, not_violation = ${law.not_violation}, title = ${law.title}, audience = ${law.audience}, reminder = ${law.reminder} WHERE id = ${lawId} RETURNING id`
  if (!row) return notFound()
  await syncLawTile(lawId).catch(e => console.error('task or rule tile sync failed:', e instanceof Error ? e.message : String(e)))
  clearMyDayCache()
  return success(row)
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session?.user as any)) return badRequest(denied)

  const lawId = await getIdParam(params)
  await deleteLaw(lawId)
  clearMyDayCache()
  return success({ ok: true })
}
