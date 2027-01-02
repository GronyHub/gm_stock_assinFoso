import sql from '@/lib/db'
import { once } from '@/lib/once'
import { getSetting } from '@/lib/shopSettings'
import { isManagerName } from '@/lib/signers'
import { ensureHr, INDUCTION } from '@/lib/hr'

// The Starter checklist (2 Jan 2027). A person is ENROLLED when the owner or Joe starts it for them. Their induction items (lib/hr.ts INDUCTION) are the checklist.
// The items marked "first shift" (owner-editable, shop setting starter_mandatory) must all be ticked before the person can clock in. Everyone not enrolled is unaffected.
// The owner and managers are never held back.
export const STARTER_DEFAULT_MANDATORY = [
  'Shop tour and safety',
  'Clock in and out in the app',
  'Dress code explained',
  'Company laws read and explained',
  'Signed contract or terms',
  'Copy of ID and guarantor details taken',
]

export const ensureStarter = once(async () => {
  await ensureHr()
  await sql`CREATE TABLE IF NOT EXISTS starter_enrol (staff TEXT PRIMARY KEY, enrolled_by TEXT, enrolled_at TIMESTAMPTZ NOT NULL DEFAULT now())`.catch(() => {})
})

export const starterMandatory = async (): Promise<string[]> => {
  const list = await getSetting<string[]>('starter_mandatory', STARTER_DEFAULT_MANDATORY)
  return Array.isArray(list) ? list.filter(t => INDUCTION.includes(t)) : STARTER_DEFAULT_MANDATORY
}

export type StarterStatus = { enrolled: boolean; mandatory: string[]; items: { title: string; done: boolean }[]; missing: string[] }

export async function starterStatus(staff0: string): Promise<StarterStatus> {
  await ensureStarter()
  const staff = staff0.toLowerCase()
  const [en] = await sql`SELECT 1 FROM starter_enrol WHERE staff = ${staff}`
  const rows = await sql`SELECT title, done FROM staff_hr WHERE staff = ${staff} AND kind = 'induction'` as unknown as { title: string; done: boolean }[]
  const mandatory = await starterMandatory()
  const missing = mandatory.filter(t => !rows.some(r => r.title === t && r.done))
  return { enrolled: !!en, mandatory, items: rows.map(r => ({ title: r.title, done: !!r.done })), missing }
}

// Called by the clock-in route. Returns a message when the person must not clock in yet, otherwise null.
export async function starterClockInMessage(who0: string): Promise<string | null> {
  const who = who0.toLowerCase()
  if (!who || isManagerName(who)) return null
  const s = await starterStatus(who)
  if (!s.enrolled || !s.missing.length) return null
  const shown = s.missing.slice(0, 6)
  return `Before your first shift, finish the Starter checklist: ${shown.join(', ')}${s.missing.length > shown.length ? ` and ${s.missing.length - shown.length} more` : ''}. Ask Joe to tick them.`
}
