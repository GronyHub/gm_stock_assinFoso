import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { ensureTrainings, canRecord, meOf, SKILLS } from '@/lib/trainings'
import { NextRequest } from 'next/server'

// GET ?staff= -- one person's skills (0 not yet, 1 learning, 2 can do it, 3 can teach it). POST { staff, skill, level } -- the owner and Joe set one.
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensureTrainings()
    const mgr = canRecord(session.user as never), me = meOf(session.user as never)
    const staff = mgr ? String(req.nextUrl.searchParams.get('staff') ?? '').toLowerCase() : me
    const rows = await sql`SELECT skill, level FROM staff_skills WHERE staff = ${staff}` as unknown as { skill: string; level: number }[]
    const levels: Record<string, number> = {}; for (const r of rows) levels[r.skill] = r.level
    return success({ skills: SKILLS, levels })
  } catch (e) { return handleError('staff-skills GET', e) }
}
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!canRecord(session.user as never)) return badRequest('Only the owner and Joe set skills.')
  try {
    await ensureTrainings()
    const b = await req.json().catch(() => ({}))
    const staff = String(b.staff ?? '').toLowerCase(), skill = String(b.skill ?? ''), level = Math.max(0, Math.min(3, Number(b.level) || 0))
    if (!staff || !SKILLS.includes(skill)) return badRequest('Unknown person or skill.')
    await sql`INSERT INTO staff_skills (staff, skill, level, updated_by, updated_at) VALUES (${staff}, ${skill}, ${level}, ${meOf(session.user as never)}, now()) ON CONFLICT (staff, skill) DO UPDATE SET level = ${level}, updated_by = ${meOf(session.user as never)}, updated_at = now()`
    return success({ ok: true })
  } catch (e) { return handleError('staff-skills POST', e) }
}
