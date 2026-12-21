import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { actorKey } from '@/lib/clockState'
import { quizOwedBy, ensureQuizPasses, PASS_MARK } from '@/lib/missQuiz'
import { recordActivity } from '@/lib/logger'
import { NextRequest } from 'next/server'

// GET -> the quizzes I must pass now (questions without the answers). POST { lawId, answers } -> marked here; a pass is stored and lifts the cover.
export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const owed = await quizOwedBy(actorKey(session?.user as never))
    return success({ owed: owed.map(o => ({ lawId: o.lawId, label: o.label, misses: o.misses, n: o.n, days: o.days, questions: o.questions.map(q => ({ q: q.q, options: q.options })) })) })
  } catch (e) { return handleError('task-quiz GET', e) }
}
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const me = actorKey(session?.user as never), b = await req.json().catch(() => ({})), id = Number(b.lawId)
    const owed = (await quizOwedBy(me)).find(o => o.lawId === id)
    if (!owed || !Array.isArray(b.answers)) return badRequest('There is no quiz waiting for you on that task.')
    const results = owed.questions.map((q, i) => ({ correct: Number(b.answers[i]) === q.answer, answer: q.answer, why: q.why }))
    const score = results.filter(r => r.correct).length, passed = score / owed.questions.length >= PASS_MARK
    if (passed) { await ensureQuizPasses(); await sql`INSERT INTO task_quiz_passes (law_id, staff) VALUES (${id}, ${me})` }
    void recordActivity(me, passed ? 'passed a quiz after missing a task' : 'failed a quiz after missing a task', `${owed.label.slice(0, 60)}: ${score}/${owed.questions.length}`)
    return success({ passed, score, total: owed.questions.length, results: passed ? [] : results.map(r => ({ correct: r.correct, why: r.correct ? '' : r.why })) })
  } catch (e) { return handleError('task-quiz POST', e) }
}
