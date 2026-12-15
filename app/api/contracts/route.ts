import { NextRequest } from 'next/server'
import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { once } from '@/lib/once'
import { actorKey } from '@/lib/clockState'
import { isOwnerLevel } from '@/lib/roles'
import { getSetting, setSetting } from '@/lib/shopSettings'
import { recordActivity } from '@/lib/logger'
import { ACTIVE_STAFF, EVER_STAFF } from '@/lib/staffList'
import { DEFAULT_CONDITIONS, EMPTY_TERMS, type Terms } from '@/lib/contract'

// Contracts of employment (Team > Contract, 15 Dec 2026). See lib/contract.ts.
// GET ?staff=name  one person's current contract and its earlier versions (themselves, or anyone for the owner and Joe)
// GET              (owner and Joe) everyone's latest version, and the shared Conditions of service and employer line
// PATCH { staff, terms }      the owner or Joe sets a person's terms: a new version, waiting for both signatures
// PATCH { conditions, employer }  the owner or Joe changes the shared conditions: a new version for everyone who has a contract
// POST  { id, action: 'accept' }  the staff member accepts their own version; { id, action: 'countersign' } the owner or Joe signs it
const ensure = once(async () => {
  await sql`CREATE TABLE IF NOT EXISTS staff_contracts (id SERIAL PRIMARY KEY, staff TEXT NOT NULL, version INT NOT NULL, terms JSONB NOT NULL, conditions TEXT NOT NULL, employer TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), created_by TEXT, staff_accepted_at TIMESTAMPTZ, owner_signed_at TIMESTAMPTZ, owner_signed_by TEXT)`.catch(() => {})
})
const DEFAULT_EMPLOYER = 'Grony Multimedia, Assin Foso'
async function shared() {
  return { conditions: await getSetting<string>('contract_conditions', DEFAULT_CONDITIONS), employer: await getSetting<string>('contract_employer', DEFAULT_EMPLOYER) }
}
async function fullName(staff: string) {
  const [p] = await sql`SELECT full_name FROM staff_profiles WHERE LOWER(staff_name) = ${staff} LIMIT 1`.catch(() => [] as never[]) as unknown as { full_name: string | null }[]
  return p?.full_name ?? null
}
async function newVersion(staff: string, terms: Terms, by: string) {
  const s = await shared()
  const [v] = await sql`SELECT COALESCE(MAX(version), 0)::int AS v FROM staff_contracts WHERE staff = ${staff}`
  await sql`INSERT INTO staff_contracts (staff, version, terms, conditions, employer, created_by) VALUES (${staff}, ${Number(v.v) + 1}, ${JSON.stringify(terms)}::jsonb, ${s.conditions}, ${s.employer}, ${by})`
}

export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensure()
    const me = actorKey(session.user as never), boss = isOwnerLevel(session.user as never)
    const staff = (req.nextUrl.searchParams.get('staff') ?? '').toLowerCase()
    if (staff) {
      if (staff !== me && !boss) return badRequest('You can only see your own contract.')
      const rows = await sql`SELECT * FROM staff_contracts WHERE staff = ${staff} ORDER BY version DESC`
      return success({ versions: rows.map(r => ({ ...r, full_name: null })), full_name: await fullName(staff), ...(await shared()), canEdit: boss })
    }
    if (!boss) return badRequest('Only the owner and Joe see everyone\'s contracts.')
    const rows = await sql`SELECT DISTINCT ON (staff) * FROM staff_contracts ORDER BY staff, version DESC`
    return success({ latest: rows, staff: ACTIVE_STAFF, ...(await shared()), canEdit: true })
  } catch (e) { return handleError('contracts GET', e) }
}

export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe change contracts.')
  try {
    await ensure()
    const by = actorKey(session.user as never), b = await req.json().catch(() => ({}))
    if (typeof b.conditions === 'string' || typeof b.employer === 'string') {
      if (typeof b.conditions === 'string') await setSetting('contract_conditions', b.conditions.trim().slice(0, 20000), by)
      if (typeof b.employer === 'string' && b.employer.trim()) await setSetting('contract_employer', b.employer.trim().slice(0, 200), by)
      // Everyone with a contract gets a new version with the new wording, to accept again.
      const latest = await sql`SELECT DISTINCT ON (staff) staff, terms FROM staff_contracts ORDER BY staff, version DESC` as unknown as { staff: string; terms: Terms }[]
      for (const l of latest) await newVersion(l.staff, { ...EMPTY_TERMS, ...l.terms }, by)
      void recordActivity(by, 'changed the conditions of service', `${latest.length} contracts renewed`)
      return success({ ok: true, renewed: latest.length })
    }
    const staff = String(b.staff ?? '').toLowerCase()
    if (!EVER_STAFF.includes(staff)) return badRequest('Unknown staff member.')
    const terms: Terms = { ...EMPTY_TERMS }
    for (const k of Object.keys(EMPTY_TERMS) as (keyof Terms)[]) if (typeof b.terms?.[k] === 'string') terms[k] = String(b.terms[k]).trim().slice(0, 200)
    await newVersion(staff, terms, by)
    void recordActivity(by, 'set contract terms', staff)
    return success({ ok: true })
  } catch (e) { return handleError('contracts PATCH', e) }
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensure()
    const me = actorKey(session.user as never), b = await req.json().catch(() => ({}))
    const [c] = await sql`SELECT id, staff, version FROM staff_contracts WHERE id = ${Number(b.id)}` as unknown as { id: number; staff: string; version: number }[]
    if (!c) return badRequest('Contract not found.')
    if (b.action === 'accept') {
      if (c.staff !== me) return badRequest('Only the staff member accepts their own contract.')
      await sql`UPDATE staff_contracts SET staff_accepted_at = now() WHERE id = ${c.id} AND staff_accepted_at IS NULL`
      void recordActivity(me, 'accepted their contract', `version ${c.version}`)
      return success({ ok: true })
    }
    if (b.action === 'countersign') {
      if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner or Joe countersigns.')
      await sql`UPDATE staff_contracts SET owner_signed_at = now(), owner_signed_by = ${me} WHERE id = ${c.id} AND owner_signed_at IS NULL`
      void recordActivity(me, 'countersigned a contract', `${c.staff} version ${c.version}`)
      return success({ ok: true })
    }
    return badRequest('Unknown action.')
  } catch (e) { return handleError('contracts POST', e) }
}
