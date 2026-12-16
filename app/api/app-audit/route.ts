import { NextRequest } from 'next/server'
import { requireAuth, success, badRequest, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { LAW_TO_CHIP } from '@/lib/flagChipMap'
import { AUDIT_CHECKS, DEFAULT_AUDIT, cleanAudit, type AuditCfg } from '@/lib/appAudit'

// The system checks for the developer (owner): GET -> { cfg, checks, findings, snoozed }. PATCH { cfg } saves the on/off and days; { snooze: { key, days } } parks a finding
// (days 0 brings it back). Computed fresh each time from the live task and rule book.
type Law = { id: number; law_type: string; title: string | null; text: string; assignment: string | null; frequency: string | null; law_time: string | null; minutes: number | null; flag_key: string | null; created_at: string; tile_id: number | null; status: string }
type Finding = { key: string; check: string; lawId: number; title: string; detail: string }
const nm = (l: Law) => (l.title || l.text).replace(/\s+/g, ' ').trim().slice(0, 90)

export async function GET() {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner sees the system checks.')
  try {
    const cfg = cleanAudit(await getSetting<AuditCfg>('app_audit', DEFAULT_AUDIT))
    const snooze = await getSetting<Record<string, string>>('app_audit_snooze', {})
    const today = new Date().toISOString().slice(0, 10)
    const laws = await sql`SELECT id, law_type, title, text, assignment, frequency, law_time, minutes, flag_key, created_at::text AS created_at, tile_id, status FROM page_laws WHERE status IN ('live', 'draft') ORDER BY id` as unknown as Law[]
    const live = laws.filter(l => l.status === 'live'), tasks = live.filter(l => ['recurring', 'flag', 'target'].includes(l.law_type))
    const found: Finding[] = []
    const add = (check: string, l: Law, detail: string) => found.push({ key: `${check}:${l.id}`, check, lawId: l.id, title: nm(l), detail })
    if (cfg.not_assigned.on) {
      const owners = await getSetting<Record<string, string>>('flag_owners', {}), shares = await getSetting<Record<string, string[]>>('flag_shares', {})
      const keys = [...Object.keys(owners), ...Object.keys(shares)]
      for (const l of tasks) {
        if (l.law_type === 'flag') { const chip = l.flag_key ? (LAW_TO_CHIP[l.flag_key] ?? l.flag_key) : ''; if (!chip || !keys.some(k => k.endsWith(`|${chip}`))) add('not_assigned', l, 'Nobody owns this fix task: set who in its column settings or its card.') }
        else if (!String(l.assignment ?? '').trim()) add('not_assigned', l, 'No one is set to do it: choose who in its settings.')
      }
    }
    if (cfg.no_schedule.on) for (const l of live) if (l.law_type === 'recurring' && (!l.frequency || !l.law_time || !l.minutes)) add('no_schedule', l, `Missing: ${[!l.frequency && 'how often', !l.law_time && 'time of day', !l.minutes && 'minutes'].filter(Boolean).join(', ')}.`)
    if (cfg.no_deadline.on) {
      const dl = await getSetting<Record<string, unknown>>('task_deadlines', {}), cutoff = new Date(Date.now() - cfg.no_deadline.days * 864e5).toISOString().slice(0, 10)
      for (const l of tasks) if (!dl[String(l.id)] && l.created_at.slice(0, 10) <= cutoff) add('no_deadline', l, 'No deadline is set for it.')
    }
    if (cfg.never_done.on) {
      const ids = live.filter(l => l.law_type === 'recurring' && l.tile_id).map(l => l.tile_id as number)
      const done = ids.length ? await sql`SELECT DISTINCT tile_id FROM daily_check_events WHERE tile_id = ANY(${ids}) AND value = 'Done' AND day >= (CURRENT_DATE - ${cfg.never_done.days})::text` as unknown as { tile_id: number }[] : []
      const ok = new Set(done.map(d => d.tile_id))
      for (const l of live) if (l.law_type === 'recurring' && l.tile_id && !ok.has(l.tile_id) && l.created_at.slice(0, 10) <= new Date(Date.now() - cfg.never_done.days * 864e5).toISOString().slice(0, 10)) add('never_done', l, `Not ticked in the last ${cfg.never_done.days} days.`)
    }
    if (cfg.draft.on) for (const l of laws) if (l.status === 'draft') add('draft', l, 'Drafted, never approved.')
    const findings = found.filter(f => !(snooze[f.key] && snooze[f.key] >= today))
    return success({ cfg, checks: AUDIT_CHECKS, findings, snoozed: found.length - findings.length })
  } catch (e) { return handleError('app-audit GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner changes the system checks.')
  try {
    const b = await req.json().catch(() => ({})), by = actorKey(session.user as never)
    if (b.cfg) { await setSetting('app_audit', cleanAudit(b.cfg), by); return success({ ok: true }) }
    if (b.snooze && typeof b.snooze.key === 'string') {
      const all = await getSetting<Record<string, string>>('app_audit_snooze', {}), days = Math.min(365, Math.max(0, Math.round(Number(b.snooze.days) || 0)))
      if (days > 0) all[b.snooze.key] = new Date(Date.now() + days * 864e5).toISOString().slice(0, 10); else delete all[b.snooze.key]
      await setSetting('app_audit_snooze', all, by); return success({ ok: true })
    }
    return badRequest('Nothing to change.')
  } catch (e) { return handleError('app-audit PATCH', e) }
}
