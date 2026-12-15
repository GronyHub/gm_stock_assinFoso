import { NextRequest } from 'next/server'
import { requireAuth, success, badRequest, handleError } from '@/lib/api'
import { isOwnerLevel } from '@/lib/roles'
import { actorKey } from '@/lib/clockState'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { parseViolations } from '@/lib/lawViolations'
import { clearMyDayCache } from '@/lib/myDay'
import { COLUMN_FIXES, DEFAULT_CONFIRM, type ColumnFixCfg, type ConfirmCfg } from '@/lib/columnFixes'
import sql from '@/lib/db'

// Settings of the To fix task behind a Live column: on or off, who it belongs to, and the points of its law. GET (no col) -> { cfg }. GET ?col= -> { cfg, fix, who, points }.
// PATCH (owner and Joe) { col, on?, who?, points? }.
const POSITIONS = ['ceo', 'manager', 'opener', 'closer', 'staff']
const cfgOf = async () => { const c = await getSetting<Partial<ColumnFixCfg>>('column_fixes', {}); return { off: c.off ?? [], on: c.on ?? [], confirm: { ...DEFAULT_CONFIRM, ...(c.confirm ?? {}) } } as ColumnFixCfg & { confirm: Record<string, ConfirmCfg> } }
async function lawFor(flag: string) {
  const [l] = await sql`SELECT id, violations, points FROM page_laws WHERE law_type = 'flag' AND flag_key = ${flag} ORDER BY (status = 'live') DESC, id LIMIT 1` as unknown as { id: number; violations: unknown; points: number | null }[]
  return l ?? null
}
async function info(col: string) {
  const f = COLUMN_FIXES[col]; if (!f) return null
  if (f.noFix) return { fix: f, who: [] as string[], points: null, lawId: null }
  const key = `live|${f.chip}`, shares = await getSetting<Record<string, string[]>>('flag_shares', {}), owners = await getSetting<Record<string, string>>('flag_owners', {})
  const who = shares[key]?.length ? shares[key] : owners[key] ? [owners[key]] : []
  let points: number | null = null, lawId: number | null = null
  if (f.law) { const l = await lawFor(f.law); if (l) { lawId = l.id; const v = parseViolations(l.violations); points = v.length ? v.reduce((m, x) => Math.max(m, x.points), 0) : (l.points ?? 0) } }
  return { fix: f, who, points, lawId }
}
const f_confirm = (col: string, cfg: { confirm: Record<string, ConfirmCfg> }) => (col ? cfg.confirm[col] ?? null : null)
export async function GET(req: NextRequest) {
  const { error } = await requireAuth()
  if (error) return error
  try {
    const col = req.nextUrl.searchParams.get('col'), cfg = await cfgOf()
    if (!col) return success({ cfg })
    const i = await info(col); if (!i) return badRequest('That column has no fix task.')
    return success({ cfg, ...i, on: i.fix.noFix ? false : i.fix.generic ? cfg.on.includes(i.fix.chip) : !cfg.off.includes(i.fix.chip), confirm: f_confirm(i.fix.confirm ? col : '', cfg) })
  } catch (e) { return handleError('column-fixes GET', e) }
}
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe change these.')
  try {
    const b = await req.json().catch(() => ({})), f = COLUMN_FIXES[String(b.col)]
    if (!f) return badRequest('That column has no fix task.')
    const by = actorKey(session.user as never), key = `live|${f.chip}`
    if (b.confirm && f.confirm) {
      const c = await cfgOf(), n = (v: unknown, hi: number) => Math.min(hi, Math.max(0, Math.round(Number(v) || 0)))
      c.confirm = { ...c.confirm, [String(b.col)]: { on: !!b.confirm.on, days: n(b.confirm.days, 3650), perDay: n(b.confirm.perDay, 1000) } }
      await setSetting('column_fixes', c, by)
    }
    if (f.noFix) { clearMyDayCache(); return success({ ok: true }) }
    if (typeof b.on === 'boolean') {
      const c = await cfgOf(), has = (a: string[]) => a.includes(f.chip)
      if (f.generic) c.on = b.on ? (has(c.on) ? c.on : [...c.on, f.chip]) : c.on.filter(x => x !== f.chip)
      else c.off = b.on ? c.off.filter(x => x !== f.chip) : (has(c.off) ? c.off : [...c.off, f.chip])
      await setSetting('column_fixes', c, by)
    }
    if (Array.isArray(b.who)) {
      const list = b.who.map(String).filter((x: string) => POSITIONS.includes(x)), shares = await getSetting<Record<string, string[]>>('flag_shares', {}), owners = await getSetting<Record<string, string>>('flag_owners', {})
      if (list.length === 1 && list[0] !== 'staff') { owners[key] = list[0]; delete shares[key] } else if (list.length) { shares[key] = list; delete owners[key] } else { delete shares[key]; delete owners[key] }
      await setSetting('flag_shares', shares, by); await setSetting('flag_owners', owners, by)
    }
    if (b.points != null && f.law) {
      const pts = Math.min(20, Math.max(0, Math.round(Number(b.points) || 0))), l = await lawFor(f.law)
      if (l) {
        const vs = parseViolations(l.violations); if (vs.length) vs[0] = { ...vs[0], points: pts }
        await sql`UPDATE page_laws SET points = ${pts}, violations = ${JSON.stringify(vs)} WHERE id = ${l.id}`
      }
    }
    clearMyDayCache()
    return success({ ok: true })
  } catch (e) { return handleError('column-fixes PATCH', e) }
}
