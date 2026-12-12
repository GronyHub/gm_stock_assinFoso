import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { NextRequest } from 'next/server'

// "How to fix it" text for each fix task ("<listKey>|<chipKey>" -> text), written by the owner. Everyone reads it in the To do list.
// Check tasks ("look and confirm", not a fault) are a setting too: check_tasks, a list of "<listKey>|<chipKey>". PATCH { key, check: true|false } switches one.
const DEFAULT_CHECKS = ['live|vcp', 'live|loss', 'live|review', 'live|dup', 'live|dead', 'live|short', 'live|grpok', 'live|spok', 'live|acpeq']
// GET -> { howto: { key: text } }.  PATCH { key, text } saves one (empty text removes it). Owner only.
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try { return success({ howto: await getSetting<Record<string, string>>('fix_howto', {}), checks: await getSetting<string[]>('check_tasks', DEFAULT_CHECKS), belowDays: await getSetting<number>('below_cost_days', 30), cols: await getSetting<Record<string, string[]>>('fix_cols', {}), showNames: await getSetting<string[]>('fix_label_names', []), managersOnly: await getSetting<string[]>('task_managers_only', []) }) } catch (e) { return handleError('fix-howto GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner writes how a fix task is solved.')
  try {
    const b = await req.json() as { key?: string; text?: string; check?: boolean; belowDays?: number }
    if (typeof b.belowDays === 'number') { await setSetting('below_cost_days', Math.max(1, Math.min(3650, Math.round(b.belowDays))), actorKey(session.user as never)); return success({ ok: true }) }
    const key = String(b.key ?? '').slice(0, 120)
    if (!key) return badRequest('Which fix task?')
    if (typeof (b as { showNames?: unknown }).showNames === 'boolean') {   // put the individual names of the people responsible on the fix task's label
      const cur = await getSetting<string[]>('fix_label_names', [])
      await setSetting('fix_label_names', (b as { showNames: boolean }).showNames ? Array.from(new Set([...cur, key])) : cur.filter(k => k !== key), actorKey(session.user as never))
      return success({ ok: true })
    }
    if (Array.isArray((b as { cols?: unknown }).cols) || (b as { cols?: unknown }).cols === null) {   // the columns shown on this fix task's rows (setting fix_cols); null = back to the default
      const all = await getSetting<Record<string, string[]>>('fix_cols', {})
      const cols = (b as { cols: string[] | null }).cols
      if (cols && cols.length) all[key] = cols.map(c => String(c).slice(0, 40)).slice(0, 40); else delete all[key]
      await setSetting('fix_cols', all, actorKey(session.user as never))
      return success({ ok: true })
    }
    if (typeof (b as { managersOnly?: unknown }).managersOnly === 'boolean') {   // a fix task row only managers and owners see (shown to them with a padlock)
      const cur = await getSetting<string[]>('task_managers_only', [])
      const next = (b as { managersOnly: boolean }).managersOnly ? Array.from(new Set([...cur, key])) : cur.filter(k => k !== key)
      await setSetting('task_managers_only', next, actorKey(session.user as never))
      return success({ ok: true })
    }
    if (typeof b.check === 'boolean') {
      const cur = await getSetting<string[]>('check_tasks', DEFAULT_CHECKS)
      const next = b.check ? Array.from(new Set([...cur, key])) : cur.filter(k => k !== key)
      await setSetting('check_tasks', next, actorKey(session.user as never))
      return success({ ok: true })
    }
    const all = await getSetting<Record<string, string>>('fix_howto', {})
    const t = String(b.text ?? '').trim().slice(0, 1500)
    if (t) all[key] = t; else delete all[key]
    await setSetting('fix_howto', all, actorKey(session.user as never))
    return success({ ok: true })
  } catch (e) { return handleError('fix-howto PATCH', e) }
}
