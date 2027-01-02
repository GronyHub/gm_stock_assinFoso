import { managerOnly } from '@/lib/assignment'
import { NextRequest } from 'next/server'
import { requireAuth, success, handleError, badRequest } from '@/lib/api'
import sql from '@/lib/db'
import { actorKey } from '@/lib/clockState'
import { isOwnerLevel } from '@/lib/roles'
import { isManagerName } from '@/lib/signers'
import { pageOfLaw } from '@/lib/taskPage'
import { appliesOn } from '@/lib/dailyChecksShared'

// The Shop checks page (15 Dec 2026): for each of its six pages, the tasks that belong to it, whether each was done today (and by whom, with a photo if one was
// taken), the last 7 days as a strip, and the latest repair and unfortunate-event reports. "Done" is the same tick the Tasks list uses (daily_check_events).
export const SHOP_PAGES = ['Arrangement', 'Cleanliness', 'Customer display', 'Equipment', 'Repair works', 'Security'] as const
type Law = { id: number; text: string; title: string | null; category: string | null; sub: string; frequency: string | null; days: string | null; law_time: string | null; assignment: string | null; audience: string; tile_id: number; needs_photo: boolean | null }
type Ev = { tile_id: number; day: string; by: string; at: string; photo: string | null }

// Repairs and events have no "fixed" state of their own, so two columns are added to manage_logs the first time.
async function ensureFixed() { await sql`ALTER TABLE manage_logs ADD COLUMN IF NOT EXISTS fixed_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS fixed_by TEXT`.catch(() => {}) }

export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const b = await req.json().catch(() => ({})), id = Number(b.id)
    if (!id) return badRequest('Choose a report.')
    await ensureFixed()
    const by = actorKey(session.user as never)
    const r = b.undo
      ? await sql`UPDATE manage_logs SET fixed_at = NULL, fixed_by = NULL WHERE id = ${id} AND category IN ('repair_works', 'unfortunate_events_log') RETURNING id`
      : await sql`UPDATE manage_logs SET fixed_at = now(), fixed_by = ${by} WHERE id = ${id} AND category IN ('repair_works', 'unfortunate_events_log') RETURNING id`
    if (!r.length) return badRequest('That report was not found.')
    return success({ ok: true })
  } catch (e) { return handleError('shop-checks PATCH', e) }
}

export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensureFixed()
    const u = session.user as never, mgr = isOwnerLevel(u) || isManagerName(actorKey(u))
    const laws = await sql`SELECT l.id, l.text, l.title, l.category, COALESCE(l.subcategory, '') AS sub, l.frequency, l.days, l.law_time, l.assignment, l.audience, l.tile_id, t.needs_photo
      FROM page_laws l JOIN daily_check_tiles t ON t.id = l.tile_id AND t.active
      WHERE l.status = 'live' AND l.law_type = 'recurring' AND l.tile_id IS NOT NULL ORDER BY l.law_time NULLS LAST, l.id` as unknown as Law[]
    const over: Record<number, string> = {}
    for (const o of await sql`SELECT law_id, page FROM law_page_override` as unknown as { law_id: number; page: string }[]) over[o.law_id] = o.page
    const mine = laws.filter(l => (mgr || (l.audience !== 'managers' && !managerOnly(l.assignment))) && (SHOP_PAGES as readonly string[]).includes(over[l.id] ?? pageOfLaw(l.category, l.sub) ?? ''))
    const ids = mine.map(l => l.tile_id)
    const ev = ids.length ? await sql`SELECT tile_id, day::text AS day, COALESCE(extra->>'ticked_by', recorded_by) AS by, recorded_at::text AS at, extra->>'photo_url' AS photo FROM daily_check_events
      WHERE tile_id = ANY(${ids}) AND value = 'Done' AND day >= (CURRENT_DATE - 6)::text ORDER BY recorded_at` as unknown as Ev[] : []
    const today = new Date().toISOString().slice(0, 10)
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - (6 - i)); return d.toISOString().slice(0, 10) })
    const tasks = mine.map(l => {
      const page = over[l.id] ?? pageOfLaw(l.category, l.sub) ?? ''
      const mineEv = ev.filter(e => e.tile_id === l.tile_id), done = new Set(mineEv.map(e => e.day.slice(0, 10)))
      const t = mineEv.filter(e => e.day.slice(0, 10) === today).pop()
      const week = days.map(d => (d === today ? null : !(l.frequency === 'daily' && appliesOn(l, d)) ? '-' : done.has(d) ? 'y' : 'n'))
      const dueToday = l.frequency === 'daily' ? appliesOn(l, today) : l.frequency !== 'weekly' ? false : true
      return { id: l.id, page, title: (l.title || l.text).replace(/\s+/g, ' ').trim().slice(0, 140), time: (l.law_time ?? '').slice(0, 5), frequency: l.frequency ?? '', due: dueToday,
        done: !!t, by: t?.by ?? null, at: t?.at ?? null, photo: t?.photo ?? null, week }
    })
    const logs = await sql`SELECT id, category, log_date::text AS day, notes, photo_url, logged_by, fixed_at::text AS fixed_at, fixed_by FROM manage_logs
      WHERE category IN ('repair_works', 'unfortunate_events_log') AND (log_date >= CURRENT_DATE - 14 OR fixed_at IS NULL) ORDER BY log_date DESC, id DESC LIMIT 30` as unknown as { id: number; category: string; day: string; notes: string | null; photo_url: string | null; logged_by: string; fixed_at: string | null; fixed_by: string | null }[]
    return success({ pages: SHOP_PAGES, tasks, today, days, reports: logs.map(r => ({ id: r.id, kind: r.category === 'repair_works' ? 'Repair' : 'Unfortunate event', day: r.day, note: (r.notes ?? '').slice(0, 200), photo: r.photo_url, by: r.logged_by, fixed: r.fixed_at ? { at: r.fixed_at, by: r.fixed_by } : null })) })
  } catch (e) { return handleError('shop-checks GET', e) }
}
