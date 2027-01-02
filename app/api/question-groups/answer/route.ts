import { managerOnly } from '@/lib/assignment'
import { requireAuth, badRequest, success, handleError, getActorName } from '@/lib/api'
import sql from '@/lib/db'
import { ensureDailyChecks, dayKey, creditWork } from '@/lib/dailyChecks'
import { getClockState, actorKey } from '@/lib/clockState'
import { suspendedMessage, recheckMissed } from '@/lib/penalties'
import { recordActivity } from '@/lib/logger'
import { clearMyDayCache } from '@/lib/myDay'
import { groupForTile, saveAnswers, bridgeClosing, type AnswerIn } from '@/lib/questionGroups'
import { lockStateForManager } from '@/lib/managerLock'
import { isOwnerLevel } from '@/lib/roles'
import { isManagerName } from '@/lib/signers'
import { notifyManagement, notifyInput } from '@/lib/checklistAlerts'
import { NextRequest, NextResponse } from 'next/server'
import { CashConflict } from '@/lib/cashCount'

// POST { tile_id, answers: [{ item_id, answer, detail? }] } -- answers for today. When every required question has an answer the tile is recorded as done (once); answers can be changed afterwards.
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensureDailyChecks()
    const me = actorKey(session.user as never), isOwner = (session.user as { role?: string })?.role === 'owner'
    const b = await req.json().catch(() => ({}))
    // The manager may answer the previous working day's closing questions (the block asks for exactly that); every other answer is for today.
    const lock = me === 'joe' && !isOwner && b.day ? await lockStateForManager(undefined, true) : null
    const forLockDay = !!lock?.questions && b.day === lock.day
    const day = forLockDay ? String(b.day) : dayKey(), clock = await getClockState(dayKey())
    if (!isOwner && !forLockDay && !clock.present.includes(me)) return badRequest('Clock in first. You can answer only while you are clocked in at the shop.')
    { const msg = await suspendedMessage(me, day); if (!isOwner && msg) return badRequest(msg) }
    const g = await groupForTile(Number(b.tile_id))
    if (!g) return badRequest('Unknown question group.')
    { const [tl] = await sql`SELECT assignment FROM daily_check_tiles WHERE id = ${g.tile_id}`
      if (managerOnly(tl?.assignment) && !isOwner && !isOwnerLevel(session.user as never) && !isManagerName(me)) return badRequest('This one is for the manager. Ask Joe or Bino.') }
    const actor = getActorName(session)
    let complete = false
    const ansIn = Array.isArray(b.answers) ? b.answers as AnswerIn[] : []
    try { complete = (await saveAnswers(g, day, actor, ansIn)).complete } catch (e) {
      if (e instanceof CashConflict) return NextResponse.json({ error: e.message, cash_conflict: { day: e.day, existing: e.existing, entered: e.entered } }, { status: 409 })
      return badRequest(e instanceof Error ? e.message : 'Could not save.')
    }
    // Every answer a person gives is told to the owner and Joe, with the answers themselves.
    if (ansIn.length) {
      const lines = ansIn.map(a => { const it = g.items.find(i => i.id === Number(a.item_id)); const d = String(a.detail ?? '').trim()
        return it ? `${it.text.slice(0, 50)}: ${String(a.answer).slice(0, 60) || '-'}${d ? ` (${d.slice(0, 80)})` : ''}` : null }).filter(Boolean)
      if (lines.length) {
        // One push with every answer (the details of a "yes, something happened" are in it). Such an answer always reaches the owner and Joe; plain answers follow the notify_input switch.
        const happened = ansIn.some(a => { const it = g.items.find(i => i.id === Number(a.item_id)); return !!it && it.kind === 'yesno' && it.detail_on && String(a.answer) === it.detail_on && String(a.detail ?? '').trim().length >= 3 })
        void (happened ? notifyManagement : notifyInput)(me, `${actor}: ${g.name}${complete ? '' : ' (part)'}`, lines.join(' · ').slice(0, 900))
        // The answers themselves go in the Done record, not just "answered".
        void recordActivity(actor, complete ? 'answered a question group' : 'answered part of a question group', `${g.name.slice(0, 80)} — ${lines.join(' · ')}`.slice(0, 1500))
      }
    }
    if (complete) {
      const [have] = await sql`SELECT id FROM daily_check_events WHERE tile_id = ${g.tile_id} AND day = ${day} AND value = 'Done' LIMIT 1`
      if (!have) {
        const [row] = await sql`INSERT INTO daily_check_events (tile_id, day, value, note, extra, recorded_by) VALUES (${g.tile_id}, ${day}, 'Done', NULL, ${JSON.stringify({ group: g.id })}::jsonb, ${actor}) RETURNING id`
        await creditWork(actor, g.name, Number(g.minutes ?? 5), Number(row.id))
        // Answered the next morning: the day-end point for this task is taken back.
        if (forLockDay) await recheckMissed(day).catch(e => console.error('missed recheck failed:', e instanceof Error ? e.message : String(e)))
      }
      await bridgeClosing(day).catch(e => console.error('closing bridge failed:', e instanceof Error ? e.message : String(e)))
    }
    clearMyDayCache()
    return success({ complete })
  } catch (e) { return handleError('question group answer', e) }
}
