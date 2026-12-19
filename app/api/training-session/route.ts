import { requireAuth, badRequest, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { canRecord, meOf } from '@/lib/trainings'
import { ensureTrainingSession, TRAINING_GROUPS } from '@/lib/trainingSession'
import { NextRequest } from 'next/server'

type TopicRow = { id: number; page: string; title: string; sort: number }
type Prog = { topic_id: number; taught_at: string | null; taught_by: string | null; practised_at: string | null; practised_by: string | null }

// GET ?person=name: the whole curriculum with that person's ticks. The owner and Joe may look at anyone; a staff member sees only their own (read only).
export async function GET(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensureTrainingSession()
    const me = meOf(session.user as never), mgr = canRecord(session.user as never)
    const people = mgr ? (await sql`SELECT LOWER(username) AS u FROM app_users WHERE active IS NOT FALSE AND role NOT IN ('owner', 'children_manager') ORDER BY username` as unknown as { u: string }[]).map(r => r.u) : []
    const person = (mgr ? req.nextUrl.searchParams.get('person') || people[0] || '' : me).toLowerCase()
    const topics = await sql`SELECT id, page, title, sort FROM training_topics ORDER BY sort, id` as unknown as TopicRow[]
    const prog = person ? await sql`SELECT topic_id, taught_at, taught_by, practised_at, practised_by FROM training_progress WHERE staff = ${person}` as unknown as Prog[] : []
    const pm = new Map(prog.map(p => [p.topic_id, p]))
    const byPage = new Map<string, TopicRow[]>()
    for (const t of topics) byPage.set(t.page, [...(byPage.get(t.page) ?? []), t])
    const known = new Set(TRAINING_GROUPS.flatMap(g => g.pages))
    const groups = [...TRAINING_GROUPS, ...(Array.from(byPage.keys()).some(p => !known.has(p)) ? [{ group: 'Other', pages: Array.from(byPage.keys()).filter(p => !known.has(p)) }] : [])].map(g => ({
      group: g.group,
      pages: g.pages.map(page => ({ page, topics: (byPage.get(page) ?? []).map(t => { const p = pm.get(t.id); return { id: t.id, title: t.title, taught_at: p?.taught_at ?? null, taught_by: p?.taught_by ?? null, practised_at: p?.practised_at ?? null, practised_by: p?.practised_by ?? null } }) })),
    }))
    return success({ people, person, mgr, groups })
  } catch (e) { return handleError('training-session GET', e) }
}

// PATCH { person, topic, taught?, practised? }: tick or untick. Practised needs taught (ticking it ticks taught too); unticking taught clears practised.
export async function PATCH(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!canRecord(session.user as never)) return badRequest('Only the owner and Joe tick the training session.')
  try {
    await ensureTrainingSession()
    const b = await req.json().catch(() => ({})), by = meOf(session.user as never), person = String(b.person ?? '').toLowerCase().trim(), topic = Number(b.topic)
    if (!person || !Number.isInteger(topic)) return badRequest('Which person and which topic?')
    const [t] = await sql`SELECT id FROM training_topics WHERE id = ${topic}`
    if (!t) return badRequest('That topic no longer exists.')
    await sql`INSERT INTO training_progress (staff, topic_id) VALUES (${person}, ${topic}) ON CONFLICT DO NOTHING`
    if (typeof b.taught === 'boolean') {
      if (b.taught) await sql`UPDATE training_progress SET taught_at = COALESCE(taught_at, now()), taught_by = COALESCE(taught_by, ${by}) WHERE staff = ${person} AND topic_id = ${topic}`
      else await sql`UPDATE training_progress SET taught_at = NULL, taught_by = NULL, practised_at = NULL, practised_by = NULL WHERE staff = ${person} AND topic_id = ${topic}`
    }
    if (typeof b.practised === 'boolean') {
      if (b.practised) await sql`UPDATE training_progress SET taught_at = COALESCE(taught_at, now()), taught_by = COALESCE(taught_by, ${by}), practised_at = COALESCE(practised_at, now()), practised_by = COALESCE(practised_by, ${by}) WHERE staff = ${person} AND topic_id = ${topic}`
      else await sql`UPDATE training_progress SET practised_at = NULL, practised_by = NULL WHERE staff = ${person} AND topic_id = ${topic}`
    }
    return success({ ok: true })
  } catch (e) { return handleError('training-session PATCH', e) }
}

// POST { action: 'add' | 'rename' | 'delete' | 'move', ... }: the owner and Joe edit the topics.
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  if (!canRecord(session.user as never)) return badRequest('Only the owner and Joe change the topics.')
  try {
    await ensureTrainingSession()
    const b = await req.json().catch(() => ({})), id = Number(b.id), title = String(b.title ?? '').trim().slice(0, 160)
    if (b.action === 'add') {
      const page = String(b.page ?? '').trim()
      if (!page || !title) return badRequest('Write the topic.')
      const [m] = await sql`SELECT COALESCE(MAX(sort), 0)::int AS m FROM training_topics WHERE page = ${page}`
      await sql`INSERT INTO training_topics (page, title, sort) VALUES (${page}, ${title}, ${Number(m?.m ?? 0) + 10})`
    } else if (b.action === 'rename') {
      if (!Number.isInteger(id) || !title) return badRequest('Write the topic.')
      await sql`UPDATE training_topics SET title = ${title} WHERE id = ${id}`
    } else if (b.action === 'delete') {
      if (!Number.isInteger(id)) return badRequest('Which topic?')
      await sql`DELETE FROM training_progress WHERE topic_id = ${id}`
      await sql`DELETE FROM training_topics WHERE id = ${id}`
    } else if (b.action === 'move') {
      const [t] = await sql`SELECT id, page, sort FROM training_topics WHERE id = ${id}` as unknown as TopicRow[]
      if (!t) return badRequest('That topic no longer exists.')
      const list = await sql`SELECT id, sort FROM training_topics WHERE page = ${t.page} ORDER BY sort, id` as unknown as { id: number; sort: number }[]
      const i = list.findIndex(x => x.id === id), j = i + (Number(b.dir) < 0 ? -1 : 1)
      if (i < 0 || j < 0 || j >= list.length) return success({ ok: true })
      const next = [...list]; [next[i], next[j]] = [next[j], next[i]]
      for (let k = 0; k < next.length; k++) await sql`UPDATE training_topics SET sort = ${(k + 1) * 10} WHERE id = ${next[k].id}`
    } else return badRequest('What should change?')
    return success({ ok: true })
  } catch (e) { return handleError('training-session POST', e) }
}
