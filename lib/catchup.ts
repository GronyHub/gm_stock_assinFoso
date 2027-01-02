import { getSetting } from '@/lib/shopSettings'
import { measured, scaled, daysWorked, label, targetLaws, targetNFor } from '@/lib/targets'
import { measureOf } from '@/lib/targetMeasures'
import { addDays, dayKey, weekStart } from '@/lib/dailyChecksShared'
import { isManagerName } from '@/lib/signers'

// CATCH UP BEFORE YOU CONTINUE. A staff member who missed a weekly target must finish it before they can clock in. The owner switches it on for each target law (the switch on the law's card),
// and there are two shop settings: whether a locked person can clock in at all, and the unlock the owner can give one person for the week. Managers are never locked.
// How much is left: last week's target (scaled for the days that person worked) minus what they did. Work done in the new week counts toward it, except for the WhatsApp share,
// which is worked out again for last week itself (a message sent late still counts for the week of the sale).
const SUPPORTED = new Set(['counts', 'sales_count', 'whatsapp_pct', 'tasks_done', 'customers_added', 'bills_recorded', 'expenses_recorded', 'jobs_done', 'photos_added'])
export type Debt = { lawId: number; label: string; unit: string; left: number; href?: string }
const cache = new Map<string, { at: number; data: Debt[] }>()

export const catchupSettings = async () => ({
  laws: await getSetting<number[]>('catchup_laws', []),
  blockClockIn: await getSetting<boolean>('catchup_block_clock_in', true),
  unlocked: await getSetting<Record<string, string>>('catchup_unlocked', {}),
})

export async function debtOf(who0: string): Promise<Debt[]> {
  const who = who0.toLowerCase()
  if (!who || isManagerName(who)) return []
  const hit = cache.get(who); if (hit && Date.now() - hit.at < 60000) return hit.data
  const st = await catchupSettings()
  const thisWeek = weekStart(dayKey()), prev = addDays(thisWeek, -7)
  const out: Debt[] = []
  if (st.laws.length && st.unlocked[who] !== thisWeek) {
    for (const l of (await targetLaws()).filter(x => st.laws.includes(x.id))) {
      const m = measureOf(l.target_measure); if (!m || m.manager || !SUPPORTED.has(m.key)) continue
      if (prev < weekStart(l.target_from ?? prev)) continue
      const target = scaled(await targetNFor(l, prev), await daysWorked(who, prev), l.target_scale !== false)
      if (target <= 0) continue
      const mine = await measured(m.key, who, prev, l.target_ref)
      const credit = m.key === 'whatsapp_pct' ? 0 : await measured(m.key, who, thisWeek, l.target_ref)
      const left = Math.round((target - mine - credit) * 10) / 10
      if (left > 0) out.push({ lawId: l.id, label: label(l), unit: m.unit, left, href: m.href })
    }
    // A fix with a weekly number that the owner put on the lock: what the person is still short of for last week (work done in the new week counts toward it, as for the weekly targets).
    try {
      const prog = await (await import('@/lib/flagLaws')).flagLawWeek(prev)
      for (const [id, p] of Object.entries(prog)) {
        if (!st.laws.includes(Number(id))) continue
        const me = p.people.find(x => x.who.toLowerCase() === who); if (!me) continue
        const left = me.needed - me.fixed
        if (left > 0) out.push({ lawId: Number(id), label: p.label, unit: 'rows', left })
      }
    } catch { /* a fix that cannot be read locks nobody */ }
  }
  cache.set(who, { at: Date.now(), data: out })
  return out
}
export const dropDebtCache = () => cache.clear()
// The message a locked person sees when they try to clock in, or null.
export async function catchupClockInMessage(who: string): Promise<string | null> {
  const st = await catchupSettings(); if (!st.blockClockIn) return null
  const d = await debtOf(who); if (!d.length) return null
  return `You have last week's targets to finish before you can clock in: ${d.map(x => `${x.left} ${x.unit} (${x.label})`).join('; ')}. Finish them, then clock in.`
}
