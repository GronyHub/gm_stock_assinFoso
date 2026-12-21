import sql from '@/lib/db'
import { getSetting } from '@/lib/shopSettings'
import { addDays, dayKey } from '@/lib/dailyChecksShared'
import { isManagerName } from '@/lib/signers'
import { parseQuiz, type LawQuestion } from '@/lib/lawQuiz'
import { once } from '@/lib/once'

// A quiz after a task is missed too often (setting task_miss_quiz, chosen in the task's "If missed" cell): { "<lawId>": { n, days } }.
// "Missed" is the app's own verdict: a penalty point given for that task on a day (staff_penalties with the task's number, status active). When a person has n such days
// within the last `days` days since they last passed the task's quiz, the quiz covers the app until they pass it (components/TaskQuizGate.tsx).
// The quiz is the task's own (page_laws.quiz, written in the task's If missed sheet). A task with no questions cannot be enforced. The CEO and the Managers are never covered.
export const PASS_MARK = 0.75
export type Owed = { lawId: number; label: string; misses: number; n: number; days: number }
export const ensureQuizPasses = once(async () => { await sql`CREATE TABLE IF NOT EXISTS task_quiz_passes (id SERIAL PRIMARY KEY, law_id INTEGER NOT NULL, staff TEXT NOT NULL, passed_at TIMESTAMPTZ NOT NULL DEFAULT now())`.catch(() => {}) })

export async function quizOwedBy(who0: string): Promise<(Owed & { questions: LawQuestion[] })[]> {
  const who = who0.toLowerCase()
  if (!who || isManagerName(who)) return []
  const all = await getSetting<Record<string, { n: number; days: number }>>('task_miss_quiz', {})
  const ids = Object.entries(all).filter(([, v]) => v.n > 0).map(([k]) => Number(k)).filter(Number.isInteger)
  if (!ids.length) return []
  await ensureQuizPasses()
  const laws = await sql`SELECT id, COALESCE(NULLIF(title, ''), text) AS label, quiz FROM page_laws WHERE id = ANY(${ids}) AND status = 'live'` as unknown as { id: number; label: string; quiz: unknown }[]
  const out: (Owed & { questions: LawQuestion[] })[] = []
  for (const l of laws) {
    const questions = parseQuiz(l.quiz); if (!questions.length) continue
    const cfg = all[String(l.id)], from = addDays(dayKey(), -(cfg.days - 1))
    const [p] = await sql`SELECT (passed_at AT TIME ZONE 'UTC')::date::text AS d FROM task_quiz_passes WHERE law_id = ${l.id} AND staff = ${who} ORDER BY passed_at DESC LIMIT 1` as unknown as { d: string }[]
    const since = p?.d && p.d >= from ? addDays(p.d, 1) : from   // misses on the day of a pass and before it are cleared
    const [c] = await sql`SELECT COUNT(DISTINCT day)::int AS n FROM staff_penalties WHERE law_id = ${l.id} AND staff = ${who} AND status = 'active' AND kind = 'violation' AND day >= ${since}` as unknown as { n: number }[]
    if (Number(c?.n ?? 0) >= cfg.n) out.push({ lawId: l.id, label: String(l.label).slice(0, 120), misses: Number(c.n), n: cfg.n, days: cfg.days, questions })
  }
  return out
}
