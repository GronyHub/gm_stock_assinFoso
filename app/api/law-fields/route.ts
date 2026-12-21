import { NextRequest } from 'next/server'
import { requireAuth, success, badRequest, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isOwnerLevel } from '@/lib/roles'
import { parseViolations } from '@/lib/lawViolations'
import { clearMyDayCache } from '@/lib/myDay'
import { syncLawTile } from '@/lib/lawTiles'
import { LAW_CATEGORIES, LAW_FREQUENCIES, DAY_CODES } from '@/lib/lawCategories'
import { cleanAssignment } from '@/lib/assignment'
import { measureOf } from '@/lib/targetMeasures'
import { ITEM_FIXES, fixReadable } from '@/lib/flagRegistry'

// One field of a task or rule at a time, for the To do table (16 Dec 2026): PATCH { id, text?, title?, line?: { i, text?, points?, by?, dismissal? } }. Owner and Joe only.
// The task editor changes the whole form at once; this changes one cell, with the same rules (wording needed, 0 to 20 points).
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe change a task.')
  try {
    const b = await req.json().catch(() => ({})), id = Number(b.id)
    if (!id) return badRequest('Which task?')
    if (typeof b.text === 'string') {
      const t = b.text.trim().slice(0, 1500)
      if (!t) return badRequest('The task needs its wording.')
      await sql`UPDATE page_laws SET text = ${t} WHERE id = ${id}`
    }
    if (typeof b.title === 'string') await sql`UPDATE page_laws SET title = ${b.title.trim().slice(0, 120)} WHERE id = ${id}`
    if (b.line && typeof b.line === 'object') {
      const [l] = await sql`SELECT violations FROM page_laws WHERE id = ${id}` as unknown as { violations: unknown }[]
      if (!l) return badRequest('That task was not found.')
      const vs = parseViolations(l.violations), i = Number(b.line.i) || 0
      if (!vs[i]) return badRequest('That violation line does not exist.')
      const ln = b.line as { text?: unknown; points?: unknown; by?: unknown; dismissal?: unknown }
      if (typeof ln.text === 'string') { if (!ln.text.trim()) return badRequest('A violation line needs its wording.'); vs[i] = { ...vs[i], text: ln.text.trim().slice(0, 300) } }
      if (ln.points != null) vs[i] = { ...vs[i], points: Math.min(20, Math.max(0, Math.round(Number(ln.points) || 0))) }
      if (ln.by === 'app' || ln.by === 'manager') vs[i] = { ...vs[i], by: ln.by }
      if (typeof ln.dismissal === 'boolean') vs[i] = { ...vs[i], dismissal: ln.dismissal, ...(ln.dismissal ? { points: 50 } : {}) }
      const top = vs.reduce((m, v) => Math.max(m, v.points), 0)
      await sql`UPDATE page_laws SET violations = ${JSON.stringify(vs)}, points = ${top} WHERE id = ${id}`
    }
    // The rest of the editor's fields, one at a time (owner and Joe), with the editor's own rules.
    const [cur] = await sql`SELECT law_type, frequency FROM page_laws WHERE id = ${id}` as unknown as { law_type: string; frequency: string | null }[]
    if (!cur) return badRequest('That task was not found.')
    const rec = cur.law_type === 'recurring', txt = (v: unknown, n: number) => { const x = String(v ?? '').trim().slice(0, n); return x || null }
    if (Array.isArray(b.lines)) {   // every violation line at once: { text, points, by, dismissal }[] (at least one)
      const { parseViolations: pv } = await import('@/lib/lawViolations'), vs = pv(b.lines)
      if (!vs.length) return badRequest('Keep at least one violation line: what breaks it and its points.')
      await sql`UPDATE page_laws SET violations = ${JSON.stringify(vs)}, points = ${vs[0].points} WHERE id = ${id}`
    }
    if ('category' in b) { if (!LAW_CATEGORIES.some(c => c.key === b.category)) return badRequest('Choose one of the categories.'); await sql`UPDATE page_laws SET category = ${String(b.category)} WHERE id = ${id}` }
    if ('subcategory' in b) await sql`UPDATE page_laws SET subcategory = ${txt(b.subcategory, 60)} WHERE id = ${id}`
    if ('quiz' in b) {   // a task's own quiz, written one question to a line: Question | option | option | ... | number of the right option | why (21 Dec 2026)
      const lines = String(b.quiz ?? '').split('\n').map(x => x.trim()).filter(Boolean), qs: { q: string; options: string[]; answer: number; why: string }[] = []
      for (const ln of lines) {
        const p = ln.split('|').map(x => x.trim()), n = p.findIndex((x, i) => i >= 3 && /^\d+$/.test(x) && Number(x) >= 1 && Number(x) <= i - 1)
        if (n < 0) return badRequest(`Quiz line not understood: "${ln.slice(0, 60)}". Write: Question | option 1 | option 2 | ... | number of the right option | why`)
        qs.push({ q: p[0], options: p.slice(1, n), answer: Number(p[n]) - 1, why: p.slice(n + 1).join(' | ') })
      }
      await sql`UPDATE page_laws SET quiz = ${qs.length ? JSON.stringify(qs.slice(0, 6)) : null} WHERE id = ${id}`
    }
    if ('audience' in b) await sql`UPDATE page_laws SET audience = ${b.audience === 'managers' ? 'managers' : 'staff'} WHERE id = ${id}`
    if ('dos' in b) await sql`UPDATE page_laws SET dos = ${txt(b.dos, 1500)} WHERE id = ${id}`
    if ('donts' in b) await sql`UPDATE page_laws SET donts = ${txt(b.donts, 1500)} WHERE id = ${id}`
    if ('not_violation' in b) await sql`UPDATE page_laws SET not_violation = ${txt(b.not_violation, 500)} WHERE id = ${id}`
    if ('reminder' in b) await sql`UPDATE page_laws SET reminder = ${['login', 'first_sale', 'time'].includes(String(b.reminder)) ? String(b.reminder) : 'none'} WHERE id = ${id}`
    if (rec) {
      if ('frequency' in b) { if (!(LAW_FREQUENCIES as readonly string[]).includes(String(b.frequency))) return badRequest('Choose daily, weekly or monthly.'); await sql`UPDATE page_laws SET frequency = ${String(b.frequency)} WHERE id = ${id}` }
      if ('days' in b) { const d = (Array.isArray(b.days) ? b.days : String(b.days ?? '').split(',')).map((x: unknown) => String(x).trim().toLowerCase()).filter((x: string) => (DAY_CODES as readonly string[]).includes(x)); await sql`UPDATE page_laws SET days = ${d.length && d.length < 7 ? d.join(',') : null} WHERE id = ${id}` }
      if ('law_time' in b) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.law_time ?? ''))) return badRequest('Write the time as 08:30.'); await sql`UPDATE page_laws SET law_time = ${String(b.law_time)} WHERE id = ${id}` }
      if ('minutes' in b) { const m = Math.round(Number(b.minutes)); if (!(m > 0 && m <= 240)) return badRequest('Minutes: 1 to 240.'); await sql`UPDATE page_laws SET minutes = ${m} WHERE id = ${id}` }
      if ('month_day' in b) { const m = Math.round(Number(b.month_day)); if (!(m >= 1 && m <= 31)) return badRequest('Day of the month: 1 to 31.'); await sql`UPDATE page_laws SET month_day = ${m} WHERE id = ${id}` }
      if ('proof' in b) await sql`UPDATE page_laws SET proof = ${['photo', 'question', 'persons', 'daily_counts'].includes(String(b.proof)) ? String(b.proof) : 'tick'} WHERE id = ${id}`
      if ('needs_confirm' in b) await sql`UPDATE page_laws SET needs_confirm = ${!!b.needs_confirm} WHERE id = ${id}`
      if ('assignment' in b) await sql`UPDATE page_laws SET assignment = ${cleanAssignment(b.assignment)} WHERE id = ${id}`
    }
    if (cur.law_type === 'flag' && 'flag_week_mode' in b) {
      const [fl] = await sql`SELECT flag_key FROM page_laws WHERE id = ${id}` as unknown as { flag_key: string | null }[]
      if (b.flag_week_mode === 'any' && !(fl?.flag_key && ITEM_FIXES.includes(fl.flag_key))) return badRequest('Any rows can be counted only for a fix whose rows are items (such as No photo, No SP, No CP).')
      await sql`UPDATE page_laws SET flag_week_mode = ${b.flag_week_mode === 'any' ? 'any' : 'share'} WHERE id = ${id}`
    }
    if (cur.law_type === 'flag' && 'flag_week_from' in b) {
      const d = String(b.flag_week_from ?? '').trim()
      if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) return badRequest('Write the start date as 2026-12-28.')
      await sql`UPDATE page_laws SET flag_week_from = ${d || null} WHERE id = ${id}`
    }
    if (cur.law_type === 'flag' && Number(b.flag_per_week) > 0) {
      const [fl] = await sql`SELECT flag_key FROM page_laws WHERE id = ${id}` as unknown as { flag_key: string | null }[]
      if (!fixReadable(fl?.flag_key)) return badRequest('The app cannot read the rows of this fix on the server yet, so a weekly number cannot be counted or locked for it.')
    }
    if (cur.law_type === 'flag' && 'flag_per_week' in b) { const n = Number(b.flag_per_week); await sql`UPDATE page_laws SET flag_per_week = ${n > 0 && n <= 10000 ? n : null} WHERE id = ${id}` }
    if (cur.law_type === 'flag' && 'flag_per_day' in b) { const n = Number(b.flag_per_day); await sql`UPDATE page_laws SET flag_per_day = ${n > 0 && n <= 1000 ? n : null} WHERE id = ${id}` }
    if (cur.law_type === 'target') {
      if ('target_n' in b) { const n = Number(b.target_n); if (!(n > 0 && n <= 100000)) return badRequest('The weekly number: 1 to 100000.'); await sql`UPDATE page_laws SET target_n = ${n} WHERE id = ${id}` }
      if ('target_scale' in b) await sql`UPDATE page_laws SET target_scale = ${!!b.target_scale} WHERE id = ${id}`
    }
    if (b.convert && typeof b.convert === 'object') {   // a scheduled task becomes a weekly target (or back): { convert: { to: 'target', measure, n } } or { convert: { to: 'recurring' } }
      if (cur.law_type !== 'recurring' && cur.law_type !== 'target') return badRequest('Only a scheduled task or a weekly target can change type here.')
      if (b.convert.to === 'target') {
        const m = measureOf(String(b.convert.measure ?? '')), n = Number(b.convert.n)
        if (!m || m.needsTask) return badRequest('Choose what the weekly number counts.')
        if (!(n > 0 && n <= 100000)) return badRequest('The weekly number: 1 to 100000.')
        await sql`UPDATE page_laws SET law_type = 'target', target_measure = ${m.key}, target_n = ${n}, target_scale = COALESCE(target_scale, true), target_ref = NULL WHERE id = ${id}`
      } else if (b.convert.to === 'recurring') {   // a sensible schedule to start from (daily, 09:00, 10 minutes): change it on the When page
        await sql`UPDATE page_laws SET law_type = 'recurring', frequency = COALESCE(frequency, 'daily'), law_time = COALESCE(law_time, '09:00'), minutes = COALESCE(minutes, 10), proof = COALESCE(proof, 'tick') WHERE id = ${id}`
      } else return badRequest('Choose a schedule or a weekly number.')
    }
    await syncLawTile(id).catch(() => {})
    clearMyDayCache()
    return success({ ok: true })
  } catch (e) { return handleError('law-fields PATCH', e) }
}
