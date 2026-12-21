import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { debtOf, catchupSettings, dropDebtCache } from '@/lib/catchup'
import { staffNames } from '@/lib/targets'
import { weekStart, dayKey } from '@/lib/dailyChecksShared'
import { NextRequest } from 'next/server'

// GET -> what I still have to catch up on { locked, items, blockClockIn }. Owner: ?all=1 adds everyone who is locked, and the settings (which target laws, clock-in block, purchase-order rule).
// PATCH (owner): { lawId, on } | { blockClockIn } | { poRequireCounted } | { unlock: name }.
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    const me = String((session.user as { username?: string }).username ?? '').toLowerCase()
    const items = await debtOf(me), st = await catchupSettings()
    const body: Record<string, unknown> = { locked: items.length > 0, items, blockClockIn: st.blockClockIn, lockLaws: st.blockClockIn ? st.laws : [], gateModes: await getSetting<Record<string, string>>('clock_gate', {}), deadlines: await getSetting<Record<string, unknown>>('task_deadlines', {}) }   // lockLaws/gateModes: which tasks hold the clock-in back (everyone may read this: it is shown as a penalty)
    if (isOwnerLevel(session.user as never) && req.nextUrl.searchParams.get('all') === '1') {
      const locked: { who: string; items: typeof items }[] = []
      for (const w of await staffNames()) { const d = await debtOf(w); if (d.length) locked.push({ who: w, items: d }) }
      body.all = locked; body.laws = st.laws; body.poRequireCounted = await getSetting<boolean>('po_require_counted', true); body.openerNeedsCounts = await getSetting<boolean>('opener_needs_counts', false); body.gates = await getSetting<Record<string, string>>('clock_gate', {}); body.activities = await getSetting<Record<string, unknown>>('task_activity', {})
    }
    body.within = await getSetting<Record<string, { hours: number; block: boolean }>>('task_within', {})
    body.missQuiz = await getSetting<Record<string, { n: number; days: number }>>('task_miss_quiz', {})
    return success(body)
  } catch (e) { return handleError('catchup GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner changes these rules.')
  try {
    const by = actorKey(session.user as never), b = await req.json().catch(() => ({}))
    if (b.lawId != null) {
      const cur = await getSetting<number[]>('catchup_laws', []), id = Number(b.lawId)
      await setSetting('catchup_laws', b.on ? Array.from(new Set([...cur, id])) : cur.filter(x => x !== id), by)
    }
    if (typeof b.blockClockIn === 'boolean') await setSetting('catchup_block_clock_in', b.blockClockIn, by)
    if (b.gate && Number.isInteger(Number(b.gate.lawId))) {   // a scheduled task that holds the clock-in back: 'missed' | 'before' | anything else removes it
      const g = await getSetting<Record<string, string>>('clock_gate', {}), id = String(Number(b.gate.lawId))
      if (b.gate.mode === 'missed' || b.gate.mode === 'before') g[id] = b.gate.mode; else delete g[id]
      await setSetting('clock_gate', g, by)
    }
    if (b.activity && Number.isInteger(Number(b.activity.lawId))) {   // a scheduled task tied to the rows of a fix task
      const a = await getSetting<Record<string, unknown>>('task_activity', {}), id = String(Number(b.activity.lawId))
      if (b.activity.key && (b.activity.done === 'cleared' || b.activity.done === 'n')) a[id] = { key: String(b.activity.key).slice(0, 60), done: b.activity.done, ...(b.activity.done === 'n' ? { n: Math.max(1, Math.min(500, Math.round(Number(b.activity.n) || 1))) } : {}) }
      else delete a[id]
      await setSetting('task_activity', a, by)
    }
    if (b.deadline && Number.isInteger(Number(b.deadline.lawId))) {   // a task's deadline (lib/deadlines)
      const all = await getSetting<Record<string, { date: string; after: string; from: string; time?: string }>>('task_deadlines', {}), id = String(Number(b.deadline.lawId))
      const date = String(b.deadline.date ?? ''), after = ['none', 'late', 'lock'].includes(String(b.deadline.after)) ? String(b.deadline.after) : 'none'
      const time = b.deadline.time === undefined ? (all[id]?.time ?? '') : String(b.deadline.time ?? '')   // omitted: keep the time already set
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) all[id] = { date, after, from: all[id]?.date === date ? all[id].from : dayKey(), ...(/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? { time } : {}) }; else delete all[id]
      await setSetting('task_deadlines', all, by)
    }
    if (b.within && Number.isInteger(Number(b.within.lawId))) {   // a daily task that must be done within N hours of the person clocking in; block: the app is covered until it is done (lib/appBlock)
      const all = await getSetting<Record<string, { hours: number; block: boolean }>>('task_within', {}), id = String(Number(b.within.lawId)), h = Number(b.within.hours)
      if (Number.isFinite(h) && h > 0 && h <= 24) all[id] = { hours: Math.round(h * 4) / 4, block: !!b.within.block }; else delete all[id]
      await setSetting('task_within', all, by)
    }
    if (b.missQuiz && Number.isInteger(Number(b.missQuiz.lawId))) {   // a task that, once missed N times in D days, must be followed by a quiz before the app is used again (lib/missQuiz)
      const all = await getSetting<Record<string, { n: number; days: number }>>('task_miss_quiz', {}), id = String(Number(b.missQuiz.lawId)), n = Math.round(Number(b.missQuiz.n)), d = Math.round(Number(b.missQuiz.days))
      if (Number.isFinite(n) && n >= 1 && n <= 60) all[id] = { n, days: [7, 14, 30, 60].includes(d) ? d : 14 }; else delete all[id]
      await setSetting('task_miss_quiz', all, by)
    }
    if (typeof b.openerNeedsCounts === 'boolean') await setSetting('opener_needs_counts', b.openerNeedsCounts, by)
    if (typeof b.poRequireCounted === 'boolean') await setSetting('po_require_counted', b.poRequireCounted, by)
    if (b.unlock) { const u = await getSetting<Record<string, string>>('catchup_unlocked', {}); u[String(b.unlock).toLowerCase()] = weekStart(dayKey()); await setSetting('catchup_unlocked', u, by) }
    dropDebtCache()
    return success({ ok: true })
  } catch (e) { return handleError('catchup PATCH', e) }
}
