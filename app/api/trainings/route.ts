import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { ensureTrainings, canRecord, meOf, SKILLS } from '@/lib/trainings'
import { recordActivity } from '@/lib/logger'
import { NextRequest } from 'next/server'

type Row = { id: string; staff: string; day: string; topic: string; kind: string; law_id: number | null; trainer: string | null; hours: number | null; result: string | null; notes: string | null; auto: boolean }

// GET ?staff=name -- one person's training: the records entered by hand plus their quiz results (and ?law=id narrows it to one law).
// GET ?summary=1 -- one line per person (owner and Joe): trainings, hours, last training, quiz pass rate, skills known.
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensureTrainings()
    const me = meOf(session.user as never), mgr = canRecord(session.user as never)
    const sp = req.nextUrl.searchParams
    if (sp.get('summary') === '1') {
      if (!mgr) return success({ people: [] })
      const [users, tr, qz, sk] = await Promise.all([
        sql`SELECT LOWER(username) AS u FROM app_users WHERE active IS NOT FALSE AND role NOT IN ('owner', 'children_manager') ORDER BY username`,
        sql`SELECT staff, COUNT(*)::int AS n, COALESCE(SUM(hours), 0)::float AS hours, MAX(day) AS last FROM staff_trainings GROUP BY staff`,
        sql`SELECT staff, COUNT(*)::int AS tried, COUNT(*) FILTER (WHERE passed)::int AS passed FROM law_quiz_results GROUP BY staff`.catch(() => []),
        sql`SELECT staff, COUNT(*) FILTER (WHERE level >= 2)::int AS known, COALESCE(json_object_agg(skill, level), '{}'::json) AS levels FROM staff_skills GROUP BY staff`,
      ])
      const people = (users as { u: string }[]).map(({ u }) => {
        const t = (tr as { staff: string; n: number; hours: number; last: string }[]).find(x => x.staff === u), q = (qz as { staff: string; tried: number; passed: number }[]).find(x => x.staff.toLowerCase() === u), s = (sk as { staff: string; known: number; levels: Record<string, number> }[]).find(x => x.staff === u)
        return { name: u, n: t?.n ?? 0, hours: t?.hours ?? 0, last: t?.last ?? null, tried: q?.tried ?? 0, passed: q?.passed ?? 0, known: s?.known ?? 0, levels: s?.levels ?? {} }
      })
      return success({ people, skills: SKILLS })
    }
    if (sp.get('bylaw') === '1') {
      if (!mgr) return success({ counts: {}, who: {}, total: 0 })
      const [tot, a, b] = await Promise.all([
        sql`SELECT COUNT(*)::int AS n FROM app_users WHERE active IS NOT FALSE AND role NOT IN ('owner', 'children_manager')`,
        sql`SELECT law_id, ARRAY_AGG(DISTINCT staff) AS who FROM staff_trainings WHERE law_id IS NOT NULL GROUP BY law_id`,
        sql`SELECT law_id, ARRAY_AGG(DISTINCT LOWER(staff)) AS who FROM law_quiz_marks WHERE score >= total * 0.7 GROUP BY law_id`.catch(() => []),
      ])
      const m: Record<number, Set<string>> = {}
      for (const r of [...(a as { law_id: number; who: string[] }[]), ...(b as { law_id: number; who: string[] }[])]) { const set = (m[r.law_id] ??= new Set<string>()); r.who.forEach(w => set.add(w)) }
      const counts: Record<number, number> = {}; const who: Record<number, string[]> = {}; for (const k of Object.keys(m)) { counts[Number(k)] = m[Number(k)].size; who[Number(k)] = Array.from(m[Number(k)]) }
      return success({ counts, who, total: Number((tot as { n: number }[])[0]?.n ?? 0) })
    }
    const staff = mgr ? String(sp.get('staff') ?? '').toLowerCase() : me
    if (!staff) return success({ rows: [] })
    const lawId = Number(sp.get('law')) || null
    const hand = await sql`SELECT t.id, t.staff, t.day, t.topic, t.kind, t.law_id, t.trainer, t.hours::float8 AS hours, t.result, t.notes FROM staff_trainings t WHERE t.staff = ${staff} ${lawId ? sql`AND t.law_id = ${lawId}` : sql``} ORDER BY t.day DESC, t.id DESC`
    const quiz = lawId ? [] : await sql`SELECT id, staff, taken_at::date::text AS day, category AS topic, score, total, passed FROM law_quiz_results WHERE LOWER(staff) = ${staff} ORDER BY taken_at DESC LIMIT 200`.catch(() => [])
    const lawQuiz = await sql`SELECT m.law_id, m.staff, m.taken_at::date::text AS day, COALESCE(l.title, LEFT(l.text, 60)) AS topic, m.score, m.total FROM law_quiz_marks m LEFT JOIN page_laws l ON l.id = m.law_id WHERE LOWER(m.staff) = ${staff} ${lawId ? sql`AND m.law_id = ${lawId}` : sql``} ORDER BY m.taken_at DESC LIMIT 200`.catch(() => [])
    const rows: Row[] = [
      ...(hand as unknown as (Omit<Row, 'id' | 'auto'> & { id: number })[]).map(r => ({ ...r, id: 'h' + r.id, auto: false }) as Row),
      ...(quiz as { id: number; staff: string; day: string; topic: string; score: number; total: number; passed: boolean }[]).map(r => ({ id: 'q' + r.id, staff, day: r.day, topic: r.topic, kind: 'quiz', law_id: null, trainer: null, hours: null, result: `${r.score}/${r.total}${r.passed ? ' passed' : ' not passed'}`, notes: null, auto: true })),
      ...(lawQuiz as { law_id: number; day: string; topic: string; score: number; total: number }[]).map(r => ({ id: `lq${r.law_id}${r.day}`, staff, day: r.day, topic: r.topic, kind: 'quiz', law_id: r.law_id, trainer: null, hours: null, result: `${r.score}/${r.total}`, notes: null, auto: true })),
    ].sort((a, b) => b.day.localeCompare(a.day))
    return success({ rows })
  } catch (e) { return handleError('trainings GET', e) }
}

// POST { staff, day?, topic, kind, law_id?, trainer?, hours?, result?, notes? } -- the owner and Joe record a training.
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!canRecord(session.user as never)) return badRequest('Only the owner and Joe record training.')
  try {
    await ensureTrainings()
    const b = await req.json().catch(() => ({}))
    const staff = String(b.staff ?? '').toLowerCase().trim(), topic = String(b.topic ?? '').trim()
    if (!staff || !topic) return badRequest('Choose who was trained and what the training was.')
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(b.day ?? '')) ? String(b.day) : new Date().toISOString().slice(0, 10)
    const me = meOf(session.user as never)
    await sql`INSERT INTO staff_trainings (staff, day, topic, kind, law_id, trainer, hours, result, notes, created_by)
      VALUES (${staff}, ${day}, ${topic.slice(0, 200)}, ${String(b.kind ?? 'coaching')}, ${Number(b.law_id) || null}, ${String(b.trainer ?? me).slice(0, 60) || me}, ${b.hours === '' || b.hours == null ? null : Number(b.hours)}, ${String(b.result ?? '').slice(0, 120) || null}, ${String(b.notes ?? '').slice(0, 1000) || null}, ${me})`
    void recordActivity(me, 'recorded a training', `${staff}: ${topic}`.slice(0, 200))
    return success({ ok: true })
  } catch (e) { return handleError('trainings POST', e) }
}

// DELETE ?id=h12 -- remove a hand-entered record (a mistake).
export async function DELETE(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!canRecord(session.user as never)) return badRequest('Only the owner and Joe change training records.')
  try {
    await ensureTrainings()
    const id = Number(String(req.nextUrl.searchParams.get('id') ?? '').replace(/^h/, ''))
    if (!id) return badRequest('Missing id')
    await sql`DELETE FROM staff_trainings WHERE id = ${id}`
    return success({ ok: true })
  } catch (e) { return handleError('trainings DELETE', e) }
}
