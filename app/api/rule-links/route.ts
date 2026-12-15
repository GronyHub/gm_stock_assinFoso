import { NextRequest } from 'next/server'
import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { once } from '@/lib/once'
import { actorKey } from '@/lib/clockState'
import { isOwnerLevel } from '@/lib/roles'
import { isManagerName } from '@/lib/signers'
import { suggestLinks, type LinkLaw } from '@/lib/ruleLinks'

// Rules and their tasks (15 Dec 2026). GET -> every live rule and task with the confirmed links and the app's suggestions (anyone signed in;
// items for managers only are left out for staff). PATCH { rule, task, action: 'add' | 'remove' | 'dismiss' } (owner and Joe):
//   add = confirm a link (also accepts a suggestion), remove = delete a link, dismiss = turn a suggestion down so it is not offered again.
const ensure = once(async () => {
  await sql`CREATE TABLE IF NOT EXISTS law_task_links (rule_id INT NOT NULL, task_id INT NOT NULL, status TEXT NOT NULL DEFAULT 'confirmed', by TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (rule_id, task_id))`.catch(() => {})
})
const RULE = ['standing', 'app'], TASK = ['recurring', 'flag', 'target']
type Row = { id: number; law_type: string; category: string | null; sub: string; text: string; title: string | null; audience: string | null; assignment: string | null; points: number | null
  frequency: string | null; days: string | null; law_time: string | null; minutes: number | null; flag_per_day: number | null; target_n: number | null; target_scale: string | null }

export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensure()
    const u = session.user as never, boss = isOwnerLevel(u), mgr = boss || isManagerName(actorKey(u))
    const all = await sql`SELECT id, law_type, category, COALESCE(subcategory, '') AS sub, text, title, audience, assignment, points, frequency, days, law_time, minutes, flag_per_day, target_n, target_scale
      FROM page_laws WHERE status = 'live' AND law_type IN ('standing', 'app', 'recurring', 'flag', 'target') ORDER BY category, COALESCE(subcategory, ''), id` as unknown as Row[]
    const rows = all.filter(r => mgr || r.audience !== 'managers')
    const links = await sql`SELECT rule_id, task_id, status FROM law_task_links` as unknown as { rule_id: number; task_id: number; status: string }[]
    const confirmed = links.filter(l => l.status === 'confirmed'), skip = new Set(links.map(l => `${l.rule_id}:${l.task_id}`))
    const linkedTasks = new Set(confirmed.map(l => l.task_id))
    const lw = (r: Row): LinkLaw => ({ id: r.id, law_type: r.law_type, category: r.category, sub: r.sub, text: `${r.title ?? ''} ${r.text}` })
    const suggestions = suggestLinks(rows.filter(r => RULE.includes(r.law_type)).map(lw), rows.filter(r => TASK.includes(r.law_type) && !linkedTasks.has(r.id)).map(lw), skip)
    return success({ rules: rows.filter(r => RULE.includes(r.law_type)), tasks: rows.filter(r => TASK.includes(r.law_type)), links: confirmed.map(l => ({ rule: l.rule_id, task: l.task_id })), suggestions, canEdit: boss })
  } catch (e) { return handleError('rule-links GET', e) }
}

export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe link rules and tasks.')
  try {
    await ensure()
    const b = await req.json().catch(() => ({})), rule = Number(b.rule), task = Number(b.task), by = actorKey(session.user as never)
    if (b.action === 'accept-all') {
      // Accept every suggestion for one rule, or every suggestion there is.
      const s = (await (await GET()).json()) as { data?: { suggestions: { rule: number; task: number }[] }; suggestions?: { rule: number; task: number }[] }
      const list = (s.data?.suggestions ?? s.suggestions ?? []).filter(x => !rule || x.rule === rule)
      for (const x of list) await sql`INSERT INTO law_task_links (rule_id, task_id, status, by) VALUES (${x.rule}, ${x.task}, 'confirmed', ${by}) ON CONFLICT (rule_id, task_id) DO UPDATE SET status = 'confirmed', by = ${by}, at = now()`
      return success({ ok: true, accepted: list.length })
    }
    if (!rule || !task) return badRequest('Choose a rule and a task.')
    if (b.action === 'add') await sql`INSERT INTO law_task_links (rule_id, task_id, status, by) VALUES (${rule}, ${task}, 'confirmed', ${by}) ON CONFLICT (rule_id, task_id) DO UPDATE SET status = 'confirmed', by = ${by}, at = now()`
    else if (b.action === 'dismiss') await sql`INSERT INTO law_task_links (rule_id, task_id, status, by) VALUES (${rule}, ${task}, 'rejected', ${by}) ON CONFLICT (rule_id, task_id) DO UPDATE SET status = 'rejected', by = ${by}, at = now()`
    else if (b.action === 'remove') await sql`DELETE FROM law_task_links WHERE rule_id = ${rule} AND task_id = ${task}`
    else return badRequest('Unknown action.')
    return success({ ok: true })
  } catch (e) { return handleError('rule-links PATCH', e) }
}
