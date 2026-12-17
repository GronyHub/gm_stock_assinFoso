import { NextRequest } from 'next/server'
import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { once } from '@/lib/once'
import { actorKey } from '@/lib/clockState'
import { isOwnerLevel } from '@/lib/roles'
import { isManagerName } from '@/lib/signers'
import { clearMyDayCache } from '@/lib/myDay'
import { recordActivity } from '@/lib/logger'
import { suggestLinks, type LinkLaw } from '@/lib/ruleLinks'
import { cleanAssignment } from '@/lib/assignment'
import { DAY_CODES, LAW_FREQUENCIES } from '@/lib/lawCategories'
import { syncLawTile } from '@/lib/lawTiles'
import { PAGE_NAMES } from '@/lib/taskPage'

// Rules and their tasks (15 Dec 2026). GET -> every live rule and task with the confirmed links and the app's suggestions (anyone signed in;
// items for managers only are left out for staff). PATCH { rule, task, action: 'add' | 'remove' | 'dismiss' } (owner and Joe):
//   add = confirm a link (also accepts a suggestion), remove = delete a link, dismiss = turn a suggestion down so it is not offered again.
const ensure = once(async () => {
  await sql`CREATE TABLE IF NOT EXISTS law_task_links (rule_id INT NOT NULL, task_id INT NOT NULL, status TEXT NOT NULL DEFAULT 'confirmed', by TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (rule_id, task_id))`.catch(() => {})
  await sql`CREATE TABLE IF NOT EXISTS law_page_override (law_id INT PRIMARY KEY, page TEXT NOT NULL, by TEXT, at TIMESTAMPTZ NOT NULL DEFAULT now())`.catch(() => {})
})
const RULE = ['standing', 'app'], TASK = ['recurring', 'flag', 'target']
type Row = { id: number; law_type: string; category: string | null; sub: string; text: string; title: string | null; audience: string | null; assignment: string | null; points: number | null
  month_day: number | null; frequency: string | null; days: string | null; law_time: string | null; minutes: number | null; flag_per_day: number | null; target_n: number | null; target_scale: string | null }

export async function GET(req?: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensure()
    if (req?.nextUrl.searchParams.get('pages')) {   // only the page overrides (a task moved to another page): the lists use it to drop a moved task from their To do table
      const pg: Record<number, string> = {}
      for (const o of await sql`SELECT law_id, page FROM law_page_override` as unknown as { law_id: number; page: string }[]) pg[o.law_id] = o.page
      return success({ pages: pg })
    }
    const u = session.user as never, boss = isOwnerLevel(u), mgr = boss || isManagerName(actorKey(u))
    const all = await sql`SELECT id, law_type, flag_key, category, COALESCE(subcategory, '') AS sub, text, title, audience, assignment, points, month_day, frequency, days, law_time, minutes, flag_per_day, target_measure, target_n, target_scale
      FROM page_laws WHERE status = 'live' AND law_type IN ('standing', 'app', 'recurring', 'flag', 'target') ORDER BY category, COALESCE(subcategory, ''), id` as unknown as Row[]
    const rows = all.filter(r => mgr || r.audience !== 'managers')
    const pages: Record<number, string> = {}
    for (const o of await sql`SELECT law_id, page FROM law_page_override` as unknown as { law_id: number; page: string }[]) pages[o.law_id] = o.page
    const links = await sql`SELECT rule_id, task_id, status FROM law_task_links` as unknown as { rule_id: number; task_id: number; status: string }[]
    const confirmed = links.filter(l => l.status === 'confirmed'), skip = new Set(links.map(l => `${l.rule_id}:${l.task_id}`))
    const linkedTasks = new Set(confirmed.map(l => l.task_id))
    const lw = (r: Row): LinkLaw => ({ id: r.id, law_type: r.law_type, category: r.category, sub: r.sub, text: `${r.title ?? ''} ${r.text}` })
    const suggestions = suggestLinks(rows.filter(r => RULE.includes(r.law_type)).map(lw), rows.filter(r => TASK.includes(r.law_type) && !linkedTasks.has(r.id)).map(lw), skip)
    return success({ rules: rows.filter(r => RULE.includes(r.law_type)), tasks: rows.filter(r => TASK.includes(r.law_type)), links: confirmed.map(l => ({ rule: l.rule_id, task: l.task_id })), suggestions, pages, pageNames: PAGE_NAMES, canEdit: boss })
  } catch (e) { return handleError('rule-links GET', e) }
}

export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe link rules and tasks.')
  try {
    await ensure()
    const b = await req.json().catch(() => ({})), rule = Number(b.rule), task = Number(b.task), by = actorKey(session.user as never)
    // Move a rule or task to another page (page '' goes back to the page its topic gives it).
    if (b.action === 'page') {
      const law = Number(b.law), page = String(b.page ?? '').trim()
      if (!law) return badRequest('Choose a rule or task.')
      if (!page) await sql`DELETE FROM law_page_override WHERE law_id = ${law}`
      else if (PAGE_NAMES.includes(page)) await sql`INSERT INTO law_page_override (law_id, page, by) VALUES (${law}, ${page}, ${by}) ON CONFLICT (law_id) DO UPDATE SET page = ${page}, by = ${by}, at = now()`
      else return badRequest('Unknown page.')
      clearMyDayCache()
      return success({ ok: true })
    }
    // A task's settings: how often, the time, the days, the day of the month, how long it takes and who does it. The daily checklist follows at once.
    if (b.action === 'settings') {
      const id = Number(b.task)
      const [cur] = await sql`SELECT law_type FROM page_laws WHERE id = ${id} AND status = 'live'` as unknown as { law_type: string }[]
      if (!cur || !TASK.includes(cur.law_type)) return badRequest('Choose a task.')
      const assignment = cleanAssignment(b.assignment)
      if (cur.law_type === 'recurring') {
        const freq = (LAW_FREQUENCIES as readonly string[]).includes(b.frequency) ? String(b.frequency) : 'daily'
        const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.time ?? '')) ? String(b.time) : null
        const days = (Array.isArray(b.days) ? b.days : []).filter((d: unknown) => (DAY_CODES as readonly string[]).includes(String(d))).join(',') || null
        const minutes = Math.max(1, Math.min(600, Math.round(Number(b.minutes) || 5)))
        const md = freq === 'monthly' && Number(b.month_day) >= 1 && Number(b.month_day) <= 31 ? Math.round(Number(b.month_day)) : null
        await sql`UPDATE page_laws SET frequency = ${freq}, law_time = ${time}, days = ${days}, minutes = ${minutes}, month_day = ${md}, assignment = ${assignment} WHERE id = ${id}`
      } else await sql`UPDATE page_laws SET assignment = ${assignment} WHERE id = ${id}`
      await syncLawTile(id).catch(e => console.error('task tile sync failed:', e instanceof Error ? e.message : String(e)))
      clearMyDayCache()
      void recordActivity(by, 'changed a task\'s settings', String(id))
      return success({ ok: true })
    }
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
