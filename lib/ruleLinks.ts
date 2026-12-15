// Rules and the tasks that keep them (15 Dec 2026). A rule (law type standing or app) can have two or more tasks (law types recurring, flag, target).
// Links are chosen by the owner and Joe (table law_task_links); until a task is linked, the app suggests a rule for it by topic and shared words.
export type LinkLaw = { id: number; law_type: string; category: string | null; sub: string; text: string }
const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'are', 'every', 'each', 'all', 'has', 'have', 'its', 'their', 'from', 'when', 'any', 'not', 'never', 'always', 'must', 'into', 'than', 'then', 'only', 'also', 'item', 'items', 'shop', 'day', 'week'])
const words = (s: string) => new Set((s.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter(w => !STOP.has(w)).map(w => w.replace(/(ing|ed|es|s)$/, '')))

// For each task without a confirmed link and not turned down, the one rule it most likely belongs to: same topic and subtopic (3 points) plus shared words.
// A rule is suggested only when the topic matches and (the subtopic matches, or two words are shared).
export function suggestLinks(rules: LinkLaw[], tasks: LinkLaw[], skip: Set<string>): { rule: number; task: number; score: number }[] {
  const rw = new Map(rules.map(r => [r.id, words(r.text)]))
  const out: { rule: number; task: number; score: number }[] = []
  for (const t of tasks) {
    const tw = words(t.text), same = rules.filter(r => r.category === t.category)
    let best: { rule: number; score: number } | null = null
    for (const r of same) {
      if (skip.has(`${r.id}:${t.id}`)) continue
      const subHit = !!t.sub && r.sub === t.sub
      let shared = 0; for (const w of tw) if (rw.get(r.id)!.has(w)) shared++
      const score = (subHit ? 3 : 0) + shared
      if ((subHit || shared >= 2) && (!best || score > best.score)) best = { rule: r.id, score }
    }
    if (best) out.push({ rule: best.rule, task: t.id, score: best.score })
  }
  return out
}
