import { managerOnly, assignmentList } from '@/lib/assignment'
import { requireAuth, badRequest, getActorName, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { recordActivity } from '@/lib/logger'
import { ensureDailyChecks, dayKey, creditWork } from '@/lib/dailyChecks'
import { ensureManageLogs } from '@/lib/manageLogs'
import { notifyManagement, notifyInput } from '@/lib/checklistAlerts'
import { getClockState, actorKey } from '@/lib/clockState'
import { addPoint, suspendedMessage, recheckMissed } from '@/lib/penalties'
import { isOwnerLevel } from '@/lib/roles'
import { isManagerName } from '@/lib/signers'
import { NextRequest } from 'next/server'
import { clearMyDayCache } from '@/lib/myDay'

const HM = /^([01]\d|2[0-3]):[0-5]\d$/

// POST { tile_id, value?: 'Done' | 'Not done', done_at?, note?, answer?, persons?, about_staff?, photo_url?, for? }
// for: the owner or Joe records a staff member's task for them (from the Team or person Tasks table). It is saved under that person, with
// extra.ticked_by naming who really ticked it, and the work minutes go to that person.
// Always recorded for today, with the server's clock and the signed-in person's name. Question, person and entry
// tiles carry their answer in `extra` and are also written into the matching Grony Manage log, so those pages keep
// their history. Only someone clocked in at the shop can tick tasks (the owner is exempt).
export async function POST(req: NextRequest) {
  const { session, error } = await requireAuth()
  if (error) return error
  try {
    await ensureDailyChecks()
    const clock = await getClockState(dayKey())
    if ((session.user as { role?: string })?.role !== 'owner' && !clock.present.includes(actorKey(session.user as any))) {
      // A task that is holding this person's clock-in back may be ticked before clocking in (otherwise it could never be cleared).
      const peek = await req.clone().json().catch(() => ({})) as { tile_id?: number }
      const okGate = (await (await import('@/lib/clockGate')).canTickBeforeClockIn(actorKey(session.user as any), Number(peek.tile_id)).catch(() => false)) || (await (await import('@/lib/deadlines')).canTickForDeadline(actorKey(session.user as any), Number(peek.tile_id)).catch(() => false))
      if (!okGate) return badRequest('Clock in first. You can tick tasks only while you are clocked in at the shop.')
    }
    { const msg = await suspendedMessage(actorKey(session.user as any), dayKey()); if ((session.user as { role?: string })?.role !== 'owner' && msg) return badRequest(msg) }
    const b = await req.json().catch(() => ({}))
    const id = Number(b.tile_id)
    const [t] = await sql`SELECT id, title, minutes, kind, log_category, needs_photo, section, assignment, needs_confirm FROM daily_check_tiles WHERE id = ${id} AND active`
    if (!t) return badRequest('Unknown tile.')
    {   // a task tied to the rows of a fix task: the app marks it done when the rows are cleared
      const at = await import('@/lib/autoTiles')
      const [lw] = await sql`SELECT id FROM page_laws WHERE tile_id = ${id} AND status = 'live' LIMIT 1`.catch(() => [undefined as unknown as { id: number }])
      const act = lw ? (await at.activitySettings().catch(() => ({} as Record<string, import('@/lib/autoTiles').Activity>)))[String(lw.id)] : undefined
      if (act) { await at.syncActivityTiles().catch(() => null); const [have] = await sql`SELECT 1 FROM daily_check_events WHERE tile_id = ${id} AND day = ${dayKey(new Date())} AND value = 'Done' LIMIT 1`; if (have) return success({ ok: true, auto: true }); return badRequest(act.done === 'n' ? `Work through the rows: the app marks this done when ${act.n || 1} rows are cleared today.` : 'Work through the rows: the app marks this done when every row is cleared.') }
    }
    {   // a task the app checks itself (all the Daily-count items counted): nobody ticks it by hand
      const auto = await (await import('@/lib/autoTiles')).syncDailyCountTiles().catch(() => null)
      if (auto && auto.tiles.includes(id)) {
        if (auto.left.length) return badRequest(`Count the Daily items first: ${auto.left.length} left (${auto.left.slice(0, 5).join(', ')}${auto.left.length > 5 ? '…' : ''}). The app marks this done when they are all counted.`)
        return success({ ok: true, auto: true })
      }
    }
    // Anyone clocked in may do a tile that is not named for them (it counts as done for the day); only a tile reserved for the managers needs a manager.
    if (managerOnly(t.assignment) && !isOwnerLevel(session.user as never) && !isManagerName(actorKey(session.user as never))) return badRequest('This one is for the manager. Ask Joe or Bino.')
    const me = getActorName(session)
    const forWho = typeof b.for === 'string' ? b.for.trim().toLowerCase() : ''
    if (forWho && forWho !== me.toLowerCase()) {
      if (!isOwnerLevel(session.user as never)) return badRequest('Only the owner and Joe can record a task for someone else.')
      if (!(await import('@/lib/staffList')).ACTIVE_STAFF.includes(forWho)) return badRequest('Unknown staff member.')
    }
    const actor = forWho || me
    const now = new Date()
    const doneAt = typeof b.done_at === 'string' && HM.test(b.done_at) && Number(b.done_at.slice(0, 2)) * 60 + Number(b.done_at.slice(3)) <= now.getUTCHours() * 60 + now.getUTCMinutes() ? b.done_at : null
    const extra: Record<string, unknown> = doneAt ? { done_at: doneAt } : {}
    if (actor !== me) extra.ticked_by = me
    let note: string | null = b.note ? String(b.note).slice(0, 500) : null
    const photo = typeof b.photo_url === 'string' && b.photo_url ? String(b.photo_url).slice(0, 500) : null
    const aboutStaff = typeof b.about_staff === 'string' && b.about_staff.trim() ? String(b.about_staff).trim().slice(0, 60) : null
    const logs: { notes: string | null; photo: string | null; about: string | null }[] = []
    let problem = ''

    // "Not done" is an honest report, not a way out: it needs a reason, and only a reason excuses the day-end point.
    if (b.value === 'Not done' && (note ?? '').trim().length < 4) return badRequest('Write why it could not be done.')

    if (b.value !== 'Not done') {
      if (t.kind === 'question') {
        const answer = b.answer === 'issue' ? 'issue' : 'ok'
        extra.answer = answer
        if (answer === 'issue') {
          if (!note) return badRequest('Write what happened.')
          if (t.log_category === 'team_behaviour_log' && !aboutStaff) return badRequest('Choose the staff member.')
          if (aboutStaff) extra.about_staff = aboutStaff
          if (photo) extra.photo_url = photo
          logs.push({ notes: note, photo, about: aboutStaff }); problem = note
        }
      } else if (t.kind === 'persons') {
        const persons = (b.persons && typeof b.persons === 'object') ? b.persons as Record<string, string> : {}
        const clean: Record<string, 'ok' | 'not'> = {}
        for (const name of clock.present) { if (persons[name] !== 'ok' && persons[name] !== 'not') return badRequest('Mark every person who is at work.'); clean[name] = persons[name] as 'ok' | 'not' }
        extra.persons = clean
        for (const [name, v] of Object.entries(clean)) if (v === 'not') { logs.push({ notes: `${t.title.split(':')[0]}: not complying${note ? ` (${note})` : ''}`, photo: null, about: name }); problem += `${problem ? ', ' : ''}${name}` }
        if (problem) problem = `Not wearing: ${problem}`
      } else if (t.kind === 'entry') {
        if (!note && !photo) return badRequest('Write a note or add a photo.')
        if (t.needs_photo && !photo) return badRequest('A photo is needed for this one.')
        if (photo) extra.photo_url = photo
        logs.push({ notes: note, photo, about: null })
      }
    }

    // A second Done for the same task and day (a double tap) records nothing new. A task with several people or roles is ticked by each one separately (2 Jan 2027).
    if (b.value !== 'Not done') {
      const multiTile = assignmentList(t.assignment).length > 1
      const [have] = await sql`SELECT id, tile_id, day, value, note, extra, recorded_by, recorded_at FROM daily_check_events WHERE tile_id = ${id} AND day = ${dayKey(now)} AND value = 'Done' AND COALESCE(extra->>'confirm', '') <> 'rejected' AND (${multiTile ? 1 : 0} = 0 OR LOWER(recorded_by) = ${actor.toLowerCase()}) ORDER BY id LIMIT 1`
      // A task a supervisor must confirm waits for that confirmation once it is ticked.
      if (!have && t.needs_confirm) extra.confirm = 'pending'
      if (have) return success({ ...have, already: true })
    }

    const [row] = await sql`INSERT INTO daily_check_events (tile_id, day, value, note, extra, recorded_by)
      VALUES (${id}, ${dayKey(now)}, ${b.value === 'Not done' ? 'Not done' : 'Done'}, ${note},
              ${JSON.stringify(extra)}::jsonb, ${actor})
      RETURNING id, tile_id, day, value, note, extra, recorded_by, recorded_at`

    clearMyDayCache()
    // A tick is activity by a person, so the owner and Joe get a push. A Done tick is already in the Done record as "Daily checklist: ..." (creditWork below),
    // so it is not written there a second time; a Not done is (it earns no credit row).
    const persons = extra.persons ? Object.entries(extra.persons as Record<string, string>).map(([n, v]) => `${n} ${v === 'ok' ? 'yes' : 'NO'}`).join(', ') : ''
    const reply = [t.kind === 'question' ? (extra.answer === 'issue' ? 'Issue' : 'All good') : '', persons, note ?? '', photo ? 'photo attached' : ''].filter(Boolean).join(' — ')
    const what = `${String(t.title).slice(0, 120)}${reply ? ' — ' + reply.slice(0, 200) : ''}`
    const byNote = actor !== me ? ` (ticked for them by ${me})` : ''
    if (b.value === 'Not done') void recordActivity(actor, 'marked a task not done' + byNote, what)
    else void sql`INSERT INTO activity_logs (staff_name, action, details) VALUES (${actor}, ${'did a task' + byNote}, ${what})`.catch(() => {})
    // One push: a reported problem always reaches the owner and Joe (with the problem in it); a plain tick follows the notify_input switch.
    const head = `${actor.charAt(0).toUpperCase() + actor.slice(1)}: ${b.value === 'Not done' ? 'task marked not done' : 'task done'}${byNote}`
    if (problem) void notifyManagement(actor, head, `${what} — ${actor} reported: ${problem}`.slice(0, 500))
    else void notifyInput(actor, head, what)

    // Mirror into the Grony Manage log that matches this tile, so that page's history keeps filling.
    if (t.log_category && logs.length) {
      try {
        await ensureManageLogs()
        for (const l of logs) {
          await sql`INSERT INTO manage_logs (category, notes, photo_url, logged_by, about_staff) VALUES (${t.log_category}, ${l.notes}, ${l.photo}, ${actor}, ${l.about})`
        }
      } catch (e) { console.error('daily-checks mirror to manage_logs failed:', e instanceof Error ? e.message : String(e)) }
    }
    // The dress code costs no point (owner's decision): who was not complying is only recorded (the manage log above). A behaviour report waits
    // for the owner or manager to confirm it.
    if (t.kind === 'question' && extra.answer === 'issue' && t.log_category === 'team_behaviour_log' && aboutStaff) {
      await addPoint({ staff: aboutStaff, reason: `Behaviour report: ${String(note ?? '').slice(0, 140)}`, source: 'behaviour', ref: `behaviour:${row.id}`, day: dayKey(now), status: 'pending', by: actor }).catch(() => {})
    }
    // The answer (a typed reply, the people picked, a photo's caption) goes in the Done record with the task, not only its title.
    if (row.value === 'Done') await creditWork(actor, reply ? `${String(t.title)} — ${reply.slice(0, 400)}` : String(t.title), Number(t.minutes ?? 5), Number(row.id), photo)
    // A task still counts until the day is over: if the day-end points were already added (19:20), doing it now takes its point back, or makes it smaller.
    await recheckMissed(dayKey(now), 'Withdrawn: the task was done before the day ended').catch(e => console.error('missed recheck failed:', e instanceof Error ? e.message : String(e)))
    return success(row, 201)
  } catch (e) { return handleError('daily-checks tap', e) }
}
