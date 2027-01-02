import { cap } from '@/lib/strings'
import { getAuthUser, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { once } from '@/lib/once'
import { actorKey } from '@/lib/clockState'
import { SIGNERS, isManagerName } from '@/lib/signers'
import { ensureCompanyLaws } from '@/lib/pageLaws'
import { parseViolations } from '@/lib/lawViolations'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { requireAuth } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { NextRequest } from 'next/server'

// Per-task reminder options (setting reminder_cfg, keyed by the task's number). Everything has a default, so a task with none behaves as before.
export type ReminderCfg = { aloud?: boolean; at?: string; repeat?: 'none' | 'midday' | 'every'; repeatAt?: string; every?: number; confirm?: 'tick' | 'ok' | 'sign'; place?: 'popup' | 'banner'; snooze?: boolean; message?: string; showPenalty?: boolean; days?: string[]; until?: string; who?: 'audience' | 'staff' }
const hm = (t: string | undefined, d: number) => { const m = /^(\d{1,2}):(\d{2})$/.exec(t ?? ''); return m ? Number(m[1]) * 60 + Number(m[2]) : d }
const DAY3 = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

const ensure = once(async () => {
  await sql`CREATE TABLE IF NOT EXISTS law_reminder_confirms (day TEXT NOT NULL, staff TEXT NOT NULL, law_id INTEGER NOT NULL, confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (day, staff, law_id))`.catch(() => {})
  await sql`CREATE TABLE IF NOT EXISTS law_reminder_repeats (day TEXT NOT NULL, staff TEXT NOT NULL, law_id INTEGER NOT NULL, confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (day, staff, law_id))`.catch(() => {})
})
const today = () => new Date().toISOString().slice(0, 10)
const MIDDAY_FROM = 13 * 60 + 30 // the mid-day repeat of the selling reminders (the shop's clock is UTC)
const nowMin = () => { const d = new Date(); return d.getUTCHours() * 60 + d.getUTCMinutes() }

// GET -- the reminder to show me now: { stage, laws } or { stage: null }. The login list comes first; after my first sale today, the list of selling
// laws. GET ?summary=1 -- who has confirmed what today (for the Daily Checklist strip).
export async function GET(req: NextRequest) {
  const { user, error } = await getAuthUser()
  if (error) return error
  try {
    await ensureCompanyLaws(); await ensure()
    const me = actorKey(user as any), day = today()
    if (req.nextUrl.searchParams.get('cfg')) return success({ cfg: await getSetting<Record<string, ReminderCfg>>('reminder_cfg', {}) })
    if (req.nextUrl.searchParams.get('summary')) {
      const laws = await sql`SELECT id, reminder, audience FROM page_laws WHERE status = 'live' AND law_type IN ('standing', 'app', 'flag', 'target') AND reminder <> 'none'`
      const conf = await sql`SELECT staff, law_id FROM law_reminder_confirms WHERE day = ${day}`
      const rconf = await sql`SELECT staff, law_id FROM law_reminder_repeats WHERE day = ${day}`
      const out = SIGNERS.map(n => {
        const mine = laws.filter(l => isManagerName(n) || l.audience !== 'managers')
        const done = new Set(conf.filter(c => String(c.staff) === n).map(c => Number(c.law_id)))
        const stage = (st: string) => { const ls = mine.filter(l => l.reminder === st); return { total: ls.length, done: ls.filter(l => done.has(Number(l.id))).length } }
        const rep = new Set(rconf.filter(c => String(c.staff) === n).map(c => Number(c.law_id)))
        const sel = mine.filter(l => l.reminder === 'first_sale')
        return { staff: n, login: stage('login'), first_sale: stage('first_sale'), midday: { total: sel.length, done: sel.filter(l => rep.has(Number(l.id))).length } }
      })
      return success({ day, people: out })
    }
    if (!SIGNERS.includes(me)) return success({ stage: null })
    const mgr = isManagerName(me)
    const cfgAll = await getSetting<Record<string, ReminderCfg>>('reminder_cfg', {})
    const dow = DAY3[new Date().getUTCDay()]
    const all = await sql`SELECT id, code, title, reminder, violations, assignment FROM page_laws WHERE status = 'live' AND law_type IN ('standing', 'app', 'flag', 'target', 'recurring') AND reminder <> 'none' AND (audience <> 'managers' OR ${mgr}) ORDER BY id`
    const laws = all.filter(l => { const c = cfgAll[String(l.id)] ?? {}; if (c.days?.length && !c.days.includes(dow)) return false; if (c.who === 'staff' && mgr) return false; return nowMin() <= hm(c.until, 24 * 60) })
    const done = new Set((await sql`SELECT law_id FROM law_reminder_confirms WHERE day = ${day} AND staff = ${me}`).map(r => Number(r.law_id)))
    const reps = new Map((await sql`SELECT law_id, confirmed_at FROM law_reminder_repeats WHERE day = ${day} AND staff = ${me}`).map(r => [Number(r.law_id), new Date(r.confirmed_at as string).getTime()]))
    const item = (l: Record<string, any>) => { const c = cfgAll[String(l.id)] ?? {}; return { id: Number(l.id), code: l.code, title: l.title, violation: c.showPenalty === false ? '' : (parseViolations(l.violations as never)[0]?.text ?? ''), message: c.message ?? '', confirm: c.confirm ?? 'tick', place: c.place ?? 'popup', snooze: c.snooze !== false, aloud: c.aloud === true } }
    const pick = (st: string) => laws.filter(l => l.reminder === st && !done.has(Number(l.id))).map(item)
    const login = pick('login')
    if (login.length) return success({ stage: 'login', laws: login })
    const sold = (await sql`SELECT 1 FROM live_sale_taps WHERE LOWER(staff_name) = ${me} AND tapped_at::date = ${day}::date AND undone IS NOT TRUE LIMIT 1`).length > 0
    const sales = sold ? pick('first_sale') : []
    if (sales.length) return success({ stage: 'first_sale', laws: sales })
    // At a set time of day (the shop clock is UTC), once, from that minute.
    const timed = laws.filter(l => l.reminder === 'time' && !done.has(Number(l.id)) && nowMin() >= hm(cfgAll[String(l.id)]?.at, 8 * 60)).map(item)
    if (timed.length) return success({ stage: 'time', laws: timed })
    // Overdue (2 Jan 2027): a task set to 'when overdue' shows once it is late for me (the duty list marks a task late 15 minutes after it is due).
    const overdueLaws = laws.filter(l => l.reminder === 'overdue' && !done.has(Number(l.id)))
    if (overdueLaws.length) {
      const { dutiesForDate } = await import('@/lib/duties')
      const late = new Set((await dutiesForDate(day)).filter(d => d.state === 'late' && d.lawId != null && String(d.owner ?? '').toLowerCase() === me).map(d => Number(d.lawId)))
      const hit = overdueLaws.filter(l => late.has(Number(l.id))).map(item)
      if (hit.length) return success({ stage: 'overdue', laws: hit })
    }
    // Repeats: once more at mid-day (default 13:30), or every N minutes, for anyone who has started work (sold, or for time reminders simply been on today).
    const again = laws.filter(l => {
      const c = cfgAll[String(l.id)] ?? {}
      const rp = c.repeat ?? (l.reminder === 'first_sale' ? 'midday' : 'none')   // selling reminders keep their mid-day repeat unless switched off
      if (rp === 'none') return false
      if (l.reminder === 'first_sale' && !sold) return false
      const last = reps.get(Number(l.id))
      if (rp === 'midday') return nowMin() >= hm(c.repeatAt, MIDDAY_FROM) && last === undefined
      const gap = Math.max(10, Number(c.every) || 120) * 60000
      const first = l.reminder === 'login' || done.has(Number(l.id)) || l.reminder === 'first_sale' || l.reminder === 'time'
      return first && (last === undefined ? (done.has(Number(l.id)) || nowMin() >= hm(c.repeatAt, 0)) : Date.now() - last >= gap)
    }).map(item)
    if (again.length) return success({ stage: 'midday', laws: again })
    return success({ stage: null })
  } catch (e) { return handleError('task or rule-reminders GET', e) }
}

// POST { ids } -- I confirm I have read these reminders and agree to follow them.
export async function POST(req: NextRequest) {
  const { user, error } = await getAuthUser()
  if (error) return error
  try {
    await ensure()
    const me = actorKey(user as any)
    if (!SIGNERS.includes(me)) return badRequest('Not on the signing list.')
    const b = await req.json().catch(() => ({}))
    const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter(Number.isInteger)
    if (!ids.length) return badRequest('Nothing to confirm.')
    if (b.stage === 'midday') for (const id of ids) await sql`INSERT INTO law_reminder_repeats (day, staff, law_id) VALUES (${today()}, ${me}, ${id}) ON CONFLICT (day, staff, law_id) DO UPDATE SET confirmed_at = now()`
    else for (const id of ids) await sql`INSERT INTO law_reminder_confirms (day, staff, law_id) VALUES (${today()}, ${me}, ${id}) ON CONFLICT DO NOTHING`
    void import('@/lib/checklistAlerts').then(m => m.notifyInput(me, `${cap(me)} read the ${b.stage === 'midday' ? 'mid-day' : b.stage === 'first_sale' ? 'first-sale' : 'morning'} task or rule reminders`, `${ids.length} task or rule${ids.length === 1 ? '' : 's'} read.`))
    return success({ confirmed: ids.length })
  } catch (e) { return handleError('task or rule-reminders POST', e) }
}


// GET ?cfg=1 -- the owner reads every task's reminder options.
// PATCH { lawId, cfg } -- the owner saves one task's reminder options (an empty cfg clears them).
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner changes reminders.')
  try {
    const b = await req.json().catch(() => ({}))
    const id = String(Number(b.lawId))
    if (id === 'NaN') return badRequest('Which task?')
    const c = (b.cfg ?? {}) as ReminderCfg
    const clean: ReminderCfg = {}
    const t = (v: unknown) => (typeof v === 'string' && /^\d{1,2}:\d{2}$/.test(v) ? v : undefined)
    if (t(c.at)) clean.at = t(c.at)
    if (c.repeat === 'midday' || c.repeat === 'every' || c.repeat === 'none') clean.repeat = c.repeat
    if (t(c.repeatAt)) clean.repeatAt = t(c.repeatAt)
    if (Number(c.every) >= 10 && Number(c.every) <= 720) clean.every = Math.round(Number(c.every))
    if (c.confirm === 'ok' || c.confirm === 'sign') clean.confirm = c.confirm
    if (c.place === 'banner') clean.place = 'banner'
    if (c.snooze === false) clean.snooze = false
    if (typeof c.message === 'string' && c.message.trim()) clean.message = c.message.trim().slice(0, 300)
    if (c.showPenalty === false) clean.showPenalty = false
    if (Array.isArray(c.days) && c.days.length && c.days.length < 7) clean.days = c.days.filter(d => DAY3.includes(d))
    if (t(c.until)) clean.until = t(c.until)
    if (c.who === 'staff') clean.who = 'staff'
    const all = await getSetting<Record<string, ReminderCfg>>('reminder_cfg', {})
    if (Object.keys(clean).length) all[id] = clean; else delete all[id]
    await setSetting('reminder_cfg', all, String((session.user as { name?: string }).name ?? 'owner'))
    return success({ saved: true })
  } catch (e) { return handleError('law-reminders PATCH', e) }
}
