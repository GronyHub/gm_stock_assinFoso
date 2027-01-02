import sql from '@/lib/db'
import { assignmentList } from '@/lib/assignment'
import { LAW_TO_CHIP } from '@/lib/flagChipMap'
import { getClockState, type ClockState } from '@/lib/clockState'
import { effectiveDue, appliesOn } from '@/lib/dailyChecksShared'
import { unmetConditions } from '@/lib/tileConditions'
import { rotaShifts, allocatedTo } from '@/lib/allocation'
import { isShopDay, rotaRolesFor } from '@/lib/rota'
import { SIGNERS } from '@/lib/signers'
import { addDays, weekStart, inPeriod, WEEKDAYS, CHECKLIST_START, type Frequency } from '@/lib/dailyChecksShared'

// THE one calculation of the checklist duties on a date: every timed daily task, who it falls on, and how it stands. Waiting for team reads all of them,
// Waiting for me reads one person's, so the two can never disagree about whose a task is or whether it is late.
export type DutyState = 'done' | 'no' | 'miss' | 'late' | 'now' | 'later' | 'plan'
export type DutyKind = 'task' | 'periodic' | 'standing' | 'oneoff' | 'job'
export type Duty = {
  kind: DutyKind; key: string; detail?: string; count?: number; typeLabel?: string; href?: string
  id: number; title: string; time: string; mins?: number; due: number    // mins = how long it takes; due = minutes after midnight (queued from the first clock-in, used to decide late)
  shown?: number                                                          // the time written in the law, in minutes after midnight: the time that is shown and that the list is ordered by
  owner: string | null; role: 'Opener' | 'Closer' | 'Joe' | null    // owner = the one person it falls on (lower case)
  category: string | null; lawType: string | null; lawId: number | null
  state: DutyState; tickedBy?: string; by?: string; note?: string | null; at?: string  // who ended it, with the reason, and when
  tileKind?: string    // a checklist task's form: tap (yes / not done), question, persons, entry, properties
  page?: string        // the app page it belongs to (fix tasks: the list they are fixed on)
  mgr?: boolean        // only managers and owners see this one: the app marks it with a padlock for them
  awaiting?: boolean   // ticked, and a supervisor has yet to confirm it was really done
}
const today = () => new Date().toISOString().slice(0, 10)

export async function dutiesForDate(date: string): Promise<Duty[]> {
  const todayKey = today()
  const future = date > todayKey, isToday = date === todayKey
  if (!(await isShopDay(date))) return []
  const shifts = await rotaShifts(date)
  // The clock as it is (or was); for a day ahead, or today before anyone is in, the rota stands in for it.
  const fromRota = async (): Promise<ClockState> => {
    const rr = await rotaRolesFor(date)
    const ins: Record<string, number> = {}, outs: Record<string, number | null> = {}
    for (const sh of shifts) { ins[sh.n] = sh.from; outs[sh.n] = sh.to }
    return { dayStart: shifts.length ? Math.min(...shifts.map(x => x.from)) : null, present: [], everIn: shifts.map(x => x.n), opener: rr?.opener ?? null, lastOut: rr?.closer ?? null, ins, outs }
  }
  let clock: ClockState = future ? await fromRota() : await getClockState(date)
  const noClockIn = !future && clock.dayStart == null
  if (noClockIn) { if (!isToday) return []; clock = await fromRota() }
  if (clock.dayStart == null) return []
  const all = await sql`SELECT id, title, time, minutes, frequency, kind, days, assignment, category, condition, law_id,
      (SELECT l.law_type FROM page_laws l WHERE l.id = daily_check_tiles.law_id) AS law_type FROM daily_check_tiles
    WHERE active AND frequency = 'daily' AND kind <> 'properties' AND time ~ '^[0-2][0-9]:[0-5][0-9]$' AND created_at::date <= ${date}::date` as unknown as { id: number; title: string; time: string; minutes: number | null; frequency: string; kind: string; days: string | null; assignment: string | null; category: string | null; condition: string | null; law_type: string | null; law_id: number | null }[]
  const evRows = future ? [] : await sql`SELECT tile_id, value, note, recorded_by, recorded_at, extra FROM daily_check_events WHERE day = ${date} ORDER BY recorded_at, id` as unknown as { tile_id: number; value: string; note: string | null; recorded_by: string; recorded_at: string; extra: { overruled?: boolean; confirm?: string; rejected_by?: string; reject_note?: string } | null }[]
  // A tick the supervisor did not accept counts as not done (the task is back to waiting); what the supervisor wrote is kept to show on the tile.
  const latest = new Map<number, (typeof evRows)[number]>(); const rejected = new Map<number, (typeof evRows)[number]>()
  // (2 Jan 2027) the latest tick of each person on each task: a task with several people or roles is done for each one by that one's own tick.
  const latestBy = new Map<string, (typeof evRows)[number]>()
  for (const r of evRows) { const k = `${r.tile_id}|${String(r.recorded_by ?? '').toLowerCase()}`; if (r.extra?.confirm === 'rejected') latestBy.delete(k); else latestBy.set(k, r) }
  for (const r of evRows) { if (r.extra?.confirm === 'rejected') { rejected.set(r.tile_id, r); latest.delete(r.tile_id) } else { latest.set(r.tile_id, r); rejected.delete(r.tile_id) } }
  // A task that depends on a condition is listed when it is asked for today, on an earlier day only if it was actually answered, and ahead (nobody can tell yet).
  const unmet = isToday ? await unmetConditions() : new Set<string>()
  const tiles = all.filter(t => appliesOn(t, date) && (!t.condition || (isToday ? !unmet.has(t.condition) : future || latest.has(t.id))))
  const due = effectiveDue(tiles, clock.dayStart)
  const now = new Date(), nowMin = now.getUTCHours() * 60 + now.getUTCMinutes()
  const hhmm = (d: Date) => `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
  const out: Duty[] = []
  for (const t of tiles) {
    if (!due.has(t.id)) continue
    const d = due.get(t.id)!
    // (1 Jan 2027) one copy of the task for each person or role it names; each sees their own line. Ticks are still shared (stage 2 gives each their own).
    const multi = assignmentList(t.assignment).length > 1
    assignmentList(t.assignment).forEach((a, k) => {
    const owner = a === 'opener' ? clock.opener : a === 'closer' ? clock.lastOut : a === 'managers' ? 'joe' : a === 'ceo' ? 'grony' : a.startsWith('person:') ? a.slice(7) : allocatedTo(t.id, d, clock, shifts)
    const role: Duty['role'] = a === 'opener' ? 'Opener' : a === 'closer' ? 'Closer' : a === 'managers' ? 'Joe' : null
    const ev = multi && owner ? latestBy.get(`${t.id}|${owner.toLowerCase()}`) : latest.get(t.id)
    const reasoned = !!ev && ev.value === 'Not done' && !!ev.note && ev.note.trim().length >= 4 && !ev.extra?.overruled
    let state: DutyState
    if (future) state = 'plan'
    else if (ev && ev.value !== 'Not done') state = 'done'
    else if (reasoned) state = 'no'
    else if (!isToday) state = 'miss'
    else if (noClockIn) state = 'later'
    else { const mins = nowMin - d; state = mins >= 15 ? 'late' : mins >= 0 ? 'now' : 'later' }
    const rej = rejected.get(t.id), awaiting = !!ev && state === 'done' && ev.extra?.confirm === 'pending'
    out.push({ kind: 'task', key: `t${t.id}${k ? ':' + k : ''}`, id: t.id, tileKind: t.kind, title: t.title, time: t.time, mins: t.minutes ?? undefined, due: d, shown: Number(t.time.slice(0, 2)) * 60 + Number(t.time.slice(3)), owner: owner ?? null, role, category: t.category, lawType: t.law_type, lawId: t.law_id, state, awaiting,
      by: ev && (state === 'done' || state === 'no') ? ev.recorded_by : undefined, tickedBy: ev && (state === 'done' || state === 'no') ? (ev.extra as { ticked_by?: string } | null)?.ticked_by : undefined, note: awaiting ? 'Done. Waiting for the supervisor to confirm.' : rej && !ev ? `Not accepted${rej.extra?.rejected_by ? ` by ${rej.extra.rejected_by}` : ''}: ${rej.extra?.reject_note ?? 'it was not done'}. Do it again.` : ev?.note ?? null, at: ev && (state === 'done' || state === 'no') ? hhmm(new Date(ev.recorded_at)) : undefined })
    })
  }
  return out.sort((x, y) => (x.shown ?? x.due) - (y.shown ?? y.due) || x.id - y.id)
}

// ---- Personal items that have no date of their own and wait until dealt with: tasks a manager assigned, questions, penalty points to acknowledge, clock matters, decisions, drafts, pending jobs.
const PERSONAL: Record<string, { title: string; icon: string; type: string; detail: string }> = {
  cashdiff: { title: 'Cash counted: two different figures', icon: '💵', type: 'Decision', detail: 'The Sales Log and the closing answer disagree. Choose the right one.' },
  mytasks: { title: 'Tasks assigned', icon: '📌', type: 'Assigned task', detail: 'Tasks a manager gave them.' },
  queries: { title: 'Questions waiting for an answer', icon: '❓', type: 'Question', detail: 'A supervisor asked about a day they were at work.' },
  ack: { title: 'Penalty points to acknowledge', icon: '⚖', type: 'Violation', detail: 'Acknowledge each one, or dispute it with a note.' },
  'clock-prev': { title: 'A time out is missing', icon: '🕐', type: 'Clock', detail: 'Earlier days without a time out.' },
  'clock-auto': { title: 'Check the clock times', icon: '🕐', type: 'Clock', detail: 'A clock-in or clock-out was set for them. They tap OK or send the correct time.' },
  sanctions: { title: 'Sanctions to approve', icon: '⚖', type: 'Decision', detail: 'A staff member reached a points level.' },
  violations: { title: 'Penalty points to confirm or review', icon: '⚖', type: 'Decision', detail: 'Reports waiting to be confirmed and disputes waiting for a decision.' },
  confirm: { title: 'Tasks to confirm', icon: '👀', type: 'Confirm', detail: 'Someone ticked these as done. Confirm they were really done, or send them back.' },
  'extra-time': { title: 'Extra time to approve for pay', icon: '⏱️', type: 'Decision', detail: 'Time before the rostered start or after the rostered finish is paid only if approved.' },
  drafts: { title: 'Draft laws to approve', icon: '📜', type: 'Decision', detail: 'Approving creates the checklist tasks.' },
  'pending-jobs': { title: 'Pending jobs overdue', icon: '🧾', type: 'Customer job', detail: 'Jobs customers left are past the promised date. Finish them, or call the customer.' },
}
export const PERSONAL_META = PERSONAL
export async function personalDuties(): Promise<Duty[]> {
  const todayKey = today(), out: Duty[] = []
  const staff = SIGNERS.filter(n => n !== 'grony'), deciders = ['grony', 'joe']
  const mk = (key: keyof typeof PERSONAL, owner: string | null, count: number, late: boolean, extra?: string): Duty => ({ kind: 'standing', key: `s:${key}:${owner ?? 'team'}`, id: -1, title: PERSONAL[key].title, time: '', due: 24 * 60 + 1, owner, role: null,
    category: 'Standing duty', lawType: null, lawId: null, href: STAND_HREF[key], typeLabel: PERSONAL[key].type, mgr: ['Decision', 'Confirm'].includes(PERSONAL[key].type), state: late ? 'late' : 'now', count, detail: `${PERSONAL[key].detail}${extra ? ' ' + extra : ''}` })
  try {
    // Each assigned to-do is its own row (15 Dec 2026; it used to be one "Tasks assigned" row with a count), so it reads like every other task.
    // A one-off to-do due today has its own tile (otherDuties), so it is not listed here too. App tasks (the app's own build list for the owner)
    // are not shop work: they are on Guide > App tasks.
    const r = await sql`SELECT id, LOWER(assigned_to) AS p, title, notes, substr(due_date::text, 1, 10) AS due, due_time, vendor, (SELECT COALESCE(NULLIF(TRIM(e.description), ''), p.name) FROM properties p LEFT JOIN expenses e ON e.id = p.expense_id WHERE p.id = custom_tasks.property_id) AS prop FROM custom_tasks WHERE assigned_to IS NOT NULL AND NOT COALESCE(done, false)
      AND COALESCE(task_type, '') <> 'App task' AND (due_date IS NULL OR substr(due_date::text, 1, 10) <= ${todayKey})
      AND NOT (COALESCE(submenu, '') = 'To do' AND substr(due_date::text, 1, 10) = ${todayKey}) ORDER BY due_date NULLS LAST, id LIMIT 300`
    for (const x of r) {
      const hm = x.due_time ? String(x.due_time).slice(0, 5) : '', nowHm = new Date().toISOString().slice(11, 16)
      // A task with a time (for example a property task for Friday 2pm) is late once that time has passed; one for a later day waits.
      const late = (!!x.due && String(x.due) < todayKey) || (!!x.due && String(x.due) === todayKey && !!hm && hm <= nowHm)
      out.push({ ...mk('mytasks', String(x.p), 1, late, ''), key: `s:mytask:${String(x.p)}:${x.id}`, title: `${x.prop ? `${String(x.prop)}: ` : ''}${String(x.title)}`, typeLabel: x.prop ? 'Property task' : 'To-do', mgr: false, time: hm,
        detail: `${x.notes ? String(x.notes).slice(0, 300) : 'A to-do given to them.'}${x.vendor ? ` With: ${x.vendor}.` : ''}${x.due ? ` Due ${x.due}${hm ? ` at ${hm}` : ''}.` : ''}` })
    }
  } catch { /* leave out */ }
  try { const r = await sql`SELECT staff AS p, COUNT(*)::int AS n FROM staff_queries WHERE status = 'open' GROUP BY 1`; for (const x of r) if (num(x.n) > 0) out.push(mk('queries', String(x.p), num(x.n), true)) } catch { /* leave out */ }
  try { const r = await sql`SELECT staff AS p, COUNT(*)::int AS n FROM staff_penalties WHERE status IN ('active', 'pending') AND source = 'manual' AND ack_at IS NULL AND created_at > now() - interval '30 days' GROUP BY 1`; for (const x of r) if (num(x.n) > 0) out.push(mk('ack', String(x.p), num(x.n), false)) } catch { /* leave out */ }
  try {
    const r = await sql`SELECT LOWER(staff_name) AS p, COUNT(*)::int AS n FROM staff_times WHERE actual_in IS NOT NULL AND actual_out IS NULL AND staff_name <> '__shop_open__' AND work_date < ${todayKey} AND work_date >= ${CHECKLIST_START} GROUP BY 1`
    for (const x of r) if (num(x.n) > 0 && staff.includes(String(x.p))) out.push(mk('clock-prev', String(x.p), num(x.n), true))
  } catch { /* leave out */ }
  try {
    const a = await sql`SELECT staff AS p, COUNT(*)::int AS n FROM clock_autos WHERE status = 'notified' GROUP BY 1`
    const b = await sql`SELECT staff AS p, COUNT(*)::int AS n FROM clock_in_autos WHERE status = 'notified' GROUP BY 1`
    const m = new Map<string, number>(); for (const x of [...a, ...b]) m.set(String(x.p), (m.get(String(x.p)) ?? 0) + num(x.n))
    for (const [p, n] of m) if (n > 0 && staff.includes(p)) out.push(mk('clock-auto', p, n, false))
  } catch { /* leave out */ }
  try {
    const sanc = await sql`SELECT staff FROM penalty_sanctions WHERE status = 'proposed'`
    const viol = await sql`SELECT staff FROM staff_penalties WHERE status IN ('pending', 'disputed')`
    const can = (d: string, subject: string) => d !== String(subject).toLowerCase()
    for (const d of deciders) {
      const sc = sanc.filter(x => can(d, x.staff)).length, vc = viol.filter(x => can(d, x.staff)).length
      if (sc > 0) out.push(mk('sanctions', d, sc, false)); if (vc > 0) out.push(mk('violations', d, vc, false))
    }
    try { const ex = (await (await import('./extraTime')).listExtra({ pendingOnly: true })).length; if (ex > 0) for (const d of deciders) out.push(mk('extra-time', d, ex, false)) } catch { /* leave out */ }
    const drafts = await sql`SELECT COUNT(*)::int AS n FROM page_laws WHERE status = 'draft'`
    if (num(drafts[0]?.n) > 0) for (const d of deciders) out.push(mk('drafts', d, num(drafts[0].n), false))
  } catch { /* leave out */ }
  try {
    // Ticks waiting for a supervisor (the last two days): Joe confirms what staff did, the owner confirms Joe's.
    const cf = await sql`SELECT LOWER(recorded_by) AS who, COUNT(*)::int AS n FROM daily_check_events WHERE extra->>'confirm' = 'pending' AND day >= ${addDays(todayKey, -1)} GROUP BY 1`
    const forJoe = cf.filter(x => !['joe', 'grony'].includes(String(x.who))).reduce((a, x) => a + num(x.n), 0)
    const forGrony = cf.filter(x => String(x.who) === 'joe').reduce((a, x) => a + num(x.n), 0)
    // Weekly ticks (this week and last) waiting for a supervisor count here too; after Monday evening of the next week they are late.
    const tk = await sql`SELECT LOWER(staff) AS who, COUNT(*)::int AS n FROM target_ticks WHERE status = 'pending' AND week_start >= ${addDays(todayKey, -13)} GROUP BY 1`
    const tJoe = tk.filter(x => !['joe', 'grony'].includes(String(x.who))).reduce((a, x) => a + num(x.n), 0), tGrony = tk.filter(x => String(x.who) === 'joe').reduce((a, x) => a + num(x.n), 0)
    if (forJoe + tJoe > 0) out.push(mk('confirm', 'joe', forJoe + tJoe, false))
    if (forGrony + tGrony > 0) out.push(mk('confirm', 'grony', forGrony + tGrony, false))
  } catch { /* leave out */ }
  try {
    // Two different Cash Counted figures for a day (the Sales Log's and the closing answer): the manager and the owner choose the right one.
    const cc = await (await import('./cashCount')).cashConflicts()
    if (cc.length) for (const d of ['joe', 'grony']) out.push(mk('cashdiff', d, cc.length, false, `${cc.length} day${cc.length === 1 ? '' : 's'} with two different Cash Counted figures. Choose the right one for each.`))
  } catch { /* leave out */ }
  try {
    // Flag laws: while anything is open on a flag, a tile on the manager's Today with the number open.
    const fl = await sql`SELECT id, flag_key, flag_per_day, flag_per_week, flag_week_from, violations FROM page_laws WHERE law_type = 'flag' AND status = 'live' AND flag_key IS NOT NULL` as unknown as { id: number; flag_key: string; flag_per_day: string | null; flag_per_week: string | null; flag_week_from: string | null; violations: string | null }[]
    if (fl.length) {
      const counts = await (await import('./flagCounts')).openFlagCounts(), reg = await import('./flagRegistry'), prog = await (await import('./flagLaws')).flagLawProgress(todayKey).catch(() => ({} as Record<number, { fixed: number; needed: number }>))
      const { getSetting } = await import('./shopSettings'), { parseViolations } = await import('./lawViolations'), fs = await import('./flagShares')
      const owners = await getSetting<Record<string, string>>('flag_owners', {}), shares = await getSetting<Record<string, string[]>>('flag_shares', {})
      const holders = await getSetting<{ ceo: string[]; manager: string[] }>('position_holders', { ceo: ['grony'], manager: ['joe'] })
      const lockLaws = (await getSetting<boolean>('catchup_block_clock_in', true)) ? await getSetting<number[]>('catchup_laws', []) : [], gates = await getSetting<Record<string, string>>('clock_gate', {})
      const rr = await rotaRolesFor(todayKey).catch(() => null), staff = await fs.allStaff().catch(() => [] as string[])
      const openKeys = (await import('./flagLaws').then(m => m.openKeysAll())).keys
      const links = await getSetting<Record<string, number>>('flag_law_links', {}), mgrOnly = await getSetting<string[]>('task_managers_only', [])
      // a fix task's settings are stored under "<list>|<chip>": find the chip(s) tied to this law (by link, or by the chip having the flag's own key)
      const chipOf = (m: Record<string, unknown>, l: { id: number; flag_key: string }) => { const chip = LAW_TO_CHIP[l.flag_key] ?? l.flag_key, ks = new Set([...Object.entries(links).filter(([, id]) => id === l.id).map(([k]) => k), ...Object.keys(m).filter(k => { const c = k.split('|')[1]; return c === l.flag_key || c === chip })]); for (const k of ks) if (m[k] !== undefined) return m[k]; return undefined }
      // A fix with a weekly number is a weekly target too (19 Dec 2026): its line says how many of the number a person has cleared this week.
      const wkAny = fl.some(l => Number(l.flag_per_week) > 0), wkStart = (() => { const d = new Date(todayKey + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10) })()
      const wkProg = wkAny ? await (await import('./flagLaws')).flagLawWeek(wkStart).catch(() => ({} as Record<number, { people: { who: string; fixed: number; needed: number }[] }>)) : ({} as Record<number, { people: { who: string; fixed: number; needed: number }[] }>)
      for (const l of fl) {
        const f = reg.flagOf(l.flag_key), n = counts[l.flag_key] ?? 0
        if (!f || n <= 0) continue
        const pr = l.flag_per_day ? prog[l.id] : undefined, met = !!pr && pr.fixed >= pr.needed
        const vs = parseViolations(l.violations as never), pts = vs.reduce((m, v) => Math.max(m, v.points || 0), 0), dis = vs.some(v => v.dismissal)
        const lock = lockLaws.includes(l.id) ? 'no clock-in until it is done' : gates[String(l.id)] === 'missed' ? 'no clock-in if missed until it is done' : gates[String(l.id)] === 'before' ? 'must be done before clocking in' : ''
        const know = [dis ? 'dismissal if not done' : pts > 0 ? `${pts} pt${pts === 1 ? '' : 's'} if not done` : '', lock, l.flag_per_day ? `at least ${Number(l.flag_per_day)} a day` : ''].filter(Boolean).join(' · ')
        const base = { kind: 'standing' as const, id: -1, time: '', due: 24 * 60 + 3, role: null, category: 'Flag', lawType: 'flag' as const, lawId: l.id, page: (await import('./taskPage')).pageOfFlag(f.page), typeLabel: 'Fix task', count: 0 }
        const share = chipOf(shares, l) as string[] | undefined, pos = chipOf(owners, l) as string | undefined
        const positions = share && (share.length > 1 || share[0] === 'staff') ? share : pos ? [pos] : null
        if (!positions) {   // no position chosen: it stays on the manager's Today, as before
          out.push({ ...base, key: `s:flag:joe:${l.flag_key}`, title: `${f.label}: ${n} open${pr ? `, ${pr.fixed} of ${pr.needed} fixed today` : ''}`, owner: 'joe', state: met ? 'done' : 'now',
            detail: l.flag_per_day ? `Fix at least ${Number(l.flag_per_day)} today${met ? ' (done, more are welcome)' : ''}. Short of it, a point is added at the end of the day. Tap to open the flagged items.` : 'Tap to open the flagged items and fix them.' })
          continue
        }
        const slots = fs.slotsOf(positions, staff), rows = fs.orderRows(openKeys[l.flag_key] ?? []), per: Record<string, number> = {}
        const whoOf = (slot: string): string[] => slot.startsWith('staff:') ? [slot.slice(6)] : slot === 'opener' ? [rr?.opener ?? ''] : slot === 'closer' ? [rr?.closer ?? ''] : (holders[slot as 'ceo' | 'manager'] ?? [])
        if (positions.length === 1 && positions[0] !== 'staff') slots.forEach(sl => { per[sl] = n })   // one position owns every row
        else rows.forEach((_, i) => { const sl = slots[i % slots.length]; if (sl) per[sl] = (per[sl] ?? 0) + 1 })
        const mineOf = new Map<string, number>()
        for (const sl of slots) for (const w of whoOf(sl)) if (w) mineOf.set(w, (mineOf.get(w) ?? 0) + (per[sl] ?? 0))
        for (const [w, c] of mineOf) {
          if (c <= 0) continue
          const isMo = Object.entries(links).some(([k, id]) => id === l.id && mgrOnly.includes(k)) || mgrOnly.some(k => { const c = k.split('|')[1]; return c === l.flag_key || c === (LAW_TO_CHIP[l.flag_key] ?? l.flag_key) })
          if (!(holders.ceo ?? []).includes(w) && !(holders.manager ?? []).includes(w) && isMo) continue   // a managers-only task is not shown to staff
          const single = positions.length === 1 && positions[0] !== 'staff'
          const wk = Number(l.flag_per_week) > 0, wp = wk ? wkProg[l.id]?.people.find(x => x.who.toLowerCase() === w.toLowerCase()) : undefined
          if (wk) {
            const from = l.flag_week_from ? `, counting from ${l.flag_week_from}` : ''
            // (227, 2 Jan 2027) No photo counts the different items this person photographed this week (the photo log), so the line shows x of 20.
            const photoNow = l.flag_key === 'nophoto' ? await (await import('./targets')).measured('photos_added', w.toLowerCase(), (await import('./dailyChecksShared')).weekStart((await import('./dailyChecksShared')).dayKey()), null).catch(() => null) : null
            const fixedNow = photoNow ?? (wp ? wp.fixed : null), neededNow = wp ? wp.needed : Number(l.flag_per_week)
            out.push({ ...base, typeLabel: 'Weekly fix', mgr: isMo, key: `s:flag:${w}:${l.flag_key}`, owner: w, state: fixedNow != null && fixedNow >= neededNow ? 'done' : 'now',
              title: fixedNow != null ? `${f.label}: ${fixedNow} of ${neededNow} this week` : `${f.label}: ${Number(l.flag_per_week)} a week${from}`,
              detail: `${know ? `${know}. ` : ''}Fix ${Number(l.flag_per_week)} a week${from}. ${fixedNow != null ? `${fixedNow} of ${neededNow} done this week. ` : ''}${c} of the ${n} open rows are yours. Tap to open the rows.` })
            continue
          }
          out.push({ ...base, mgr: isMo, key: `s:flag:${w}:${l.flag_key}`, title: single ? `${f.label}: ${n} open${pr ? `, ${pr.fixed} of ${pr.needed} fixed today` : ''}` : `${f.label}: ${c} of the ${n} open rows are yours`, owner: w, state: met ? 'done' : 'now',
            detail: `${know ? `${know}. ` : ''}${l.flag_per_day ? `Fix at least ${Number(l.flag_per_day)} today${met ? ' (done, more are welcome)' : ''}. ` : ''}Tap to open ${single ? 'the rows' : 'your rows'} and fix them.` })
        }
      }
    }
    // Fix tasks that are only filters on a list (no saved task behind them): built from the last report the list sent (setting fix_rows_cache).
    try {
      const { getSetting: gs } = await import('./shopSettings'), fs2 = await import('./flagShares')
      const cache = await gs<Record<string, Record<string, { label: string; ids: number[]; at: string }>>>('fix_rows_cache', {})
      const own2 = await gs<Record<string, string>>('flag_owners', {}), sh2 = await gs<Record<string, string[]>>('flag_shares', {}), mo2 = await gs<string[]>('task_managers_only', [])
      const hold2 = await gs<{ ceo: string[]; manager: string[] }>('position_holders', { ceo: ['grony'], manager: ['joe'] })
      const rr2 = await rotaRolesFor(todayKey).catch(() => null), staff2 = await fs2.allStaff().catch(() => [] as string[])
      const covered = new Set((await sql`SELECT flag_key FROM page_laws WHERE law_type = 'flag' AND status = 'live' AND flag_key IS NOT NULL` as unknown as { flag_key: string }[]).map(r => LAW_TO_CHIP[r.flag_key] ?? r.flag_key))
      const cfgKeys = new Set([...Object.keys(own2), ...Object.keys(sh2)])
      for (const k of cfgKeys) {
        const [list, chip] = k.split('|'); const c = cache[list]?.[chip]
        if (!c || covered.has(chip) || chip === 'due' || !c.ids.length) continue
        const share = sh2[k], positions = share && (share.length > 1 || share[0] === 'staff') ? share : own2[k] ? [own2[k]] : null
        if (!positions) continue
        const slots = fs2.slotsOf(positions, staff2), per: Record<string, number> = {}, n = c.ids.length, single = positions.length === 1 && positions[0] !== 'staff'
        if (single) slots.forEach(sl => { per[sl] = n }); else c.ids.forEach((_, i) => { const sl = slots[i % slots.length]; if (sl) per[sl] = (per[sl] ?? 0) + 1 })
        const mine = new Map<string, number>()
        for (const sl of slots) for (const w of (sl.startsWith('staff:') ? [sl.slice(6)] : sl === 'opener' ? [rr2?.opener ?? ''] : sl === 'closer' ? [rr2?.closer ?? ''] : (hold2[sl as 'ceo' | 'manager'] ?? []))) if (w) mine.set(w, (mine.get(w) ?? 0) + (per[sl] ?? 0))
        const at = new Date(c.at), stamp = `${String(at.getUTCHours()).padStart(2, '0')}:${String(at.getUTCMinutes()).padStart(2, '0')}`
        for (const [w, cnt] of mine) {
          if (cnt <= 0) continue
          if (mo2.includes(k) && !(hold2.ceo ?? []).includes(w) && !(hold2.manager ?? []).includes(w)) continue
          out.push({ kind: 'standing', mgr: mo2.includes(k), page: (await import('./taskPage')).pageOfFlag(list), key: `s:flag:${w}:${chip}`, id: -1, title: single ? `${c.label}: ${n} open` : `${c.label}: ${cnt} of the ${n} open rows are yours`, time: '', due: 24 * 60 + 3, owner: w, role: null, category: 'Flag', lawType: 'flag', lawId: null, typeLabel: 'Fix task', state: 'now', count: 0,
            detail: `As last counted on the ${list === 'live' ? 'Live list' : 'list'} at ${stamp}. Tap to open ${single ? 'the rows' : 'your rows'} and fix them.` })
        }
      }
    } catch { /* leave out */ }
    // Task deadlines (lib/deadlines): due within 2 days, or passed and not done, on the Waiting page of each person the task is given to.
    try {
      const dl = await import('./deadlines'), names = await (await import('./targets')).staffNames()
      for (const w of names) for (const x of await dl.deadlineItems(w)) {
        out.push({ kind: 'standing', key: `s:deadline:${w}:${x.lawId}`, id: -1, title: `${x.past ? 'Deadline passed' : 'Due'} ${x.date}: ${x.label}`, time: '', due: 24 * 60 + 1, owner: w, role: null, category: 'Deadline', lawType: null, lawId: x.lawId, typeLabel: 'Deadline', state: x.past ? 'late' : 'now', count: 1,
          detail: x.past ? (x.after === 'lock' ? 'The deadline has passed: you cannot clock in until it is done. You may do it before clocking in.' : 'The deadline has passed. Finish it now.') : `Finish it by ${x.date}.${x.after === 'lock' ? ' After that day you cannot clock in until it is done.' : ''}` })
      }
    } catch { /* leave out */ }
  } catch { /* leave out */ }
  try {
    // A task given to someone but with no time or minutes has no checklist tile, so it never reached anyone's Tasks page (19 Dec 2026): it is listed here, today only, under the people it falls on, with the reason.
    {
      const unsched = await sql`SELECT id, COALESCE(NULLIF(title, ''), text) AS label, assignment FROM page_laws WHERE law_type = 'recurring' AND status = 'live' AND tile_id IS NULL` as unknown as { id: number; label: string; assignment: string | null }[]
      if (unsched.length) {
        const { getSetting: gsU } = await import('./shopSettings')
        const holdU = await gsU<{ ceo: string[]; manager: string[] }>('position_holders', { ceo: ['grony'], manager: ['joe'] }), rrU = await rotaRolesFor(todayKey).catch(() => null), staffU = await (await import('./flagShares')).allStaff().catch(() => [] as string[])
        for (const l of unsched) {
          const a = String(l.assignment ?? '').toLowerCase()
          const who = a.startsWith('person:') ? [a.slice(7)] : a === 'opener' ? [rrU?.opener ?? ''] : a === 'closer' ? [rrU?.closer ?? ''] : a === 'ceo' ? (holdU.ceo ?? []) : a === 'managers' ? (holdU.manager ?? []) : staffU
          for (const w of who) if (w) out.push({ kind: 'standing', key: `s:unsched:${w.toLowerCase()}:${l.id}`, id: -1, title: `${String(l.label).slice(0, 80)}: no time set`, time: '', due: 24 * 60 + 2, owner: w.toLowerCase(), role: null, category: 'Task', lawType: 'recurring', lawId: l.id, typeLabel: 'Not scheduled', state: 'now', count: 1,
            detail: 'This task is given to you but has no time or minutes, so it is not on the checklist. The owner sets them in To do, When, Schedule.' })
        }
      }
    }
  } catch { /* leave out */ }
  try {
    // Weekly targets: each person's progress this week, as a tile on their own Today.
    const dow = (new Date(`${todayKey}T00:00:00Z`).getUTCDay() + 6) % 7
    for (const p of await (await import('./targets')).targetProgress(todayKey)) {
      if (!p.started) continue
      const done = !p.noSales && p.mine >= p.target
      const paidNote = p.paidBack ? ` ${p.paidBack} ${p.unit} this week went to last week's catch-up and are not counted here.` : ''
      out.push({ kind: 'standing', key: `s:target:${p.who}:${p.lawId}`, id: -1, title: p.noSales ? `${p.label}: no goods sales yet this week` : `${p.label}: ${p.mine} of ${p.target} ${p.unit} this week`, time: '', due: 24 * 60 + 2, owner: p.who, role: null,
        category: 'Weekly target', lawType: 'target', lawId: p.lawId, href: p.href, typeLabel: 'Weekly target', state: done ? 'done' : p.noSales ? 'later' : dow >= 4 ? 'late' : 'now', count: 0,
        detail: p.noSales ? 'Nothing to send yet. Each goods sale you record this week must go to the customer on WhatsApp.' : (done ? 'Target reached for the week.' : `${Math.round((p.target - p.mine) * 10) / 10} to go before Sunday. Short of it, a point is added on the next working day.`) + paidNote })
    }
  } catch { /* leave out */ }
  try {
    // Ticked weekly targets (for example a TikTok and a Facebook live video): one tile per item on each person's own Today. Ticked and waiting for the supervisor shows as done, awaiting.
    const tl = await import('./ticks'), laws = await tl.tickLaws()
    if (laws.length) {
      const ws = weekStart(todayKey), ticks = await tl.ticksOfWeek(ws), staffList = await (await import('./targets')).staffNames()
      const dow = (new Date(`${todayKey}T00:00:00Z`).getUTCDay() + 6) % 7
      for (const l of laws) {
        if (ws < weekStart(l.target_from ?? ws)) continue
        const items = tl.itemsOf(l)
        for (const who of staffList) items.forEach((item, i) => {
          const t = ticks.find(x => x.law_id === l.id && x.staff === who && x.item === item)
          const done = t && t.status !== 'rejected'
          out.push({ kind: 'standing', key: `s:tick:${who}:${l.id}:${i}`, id: -1, title: `${item}: ${t?.status === 'confirmed' ? 'confirmed' : t?.status === 'pending' ? 'ticked, waiting for confirmation' : t?.status === 'rejected' ? 'sent back, tick again' : 'once this week'}`,
            time: '', due: 24 * 60 + 2, owner: who, role: null, category: 'Weekly target', lawType: 'target', lawId: l.id, typeLabel: 'Weekly tick', state: done ? 'done' : dow >= 5 ? 'late' : 'now', count: 0, awaiting: t?.status === 'pending',
            note: t?.status === 'rejected' ? t.note : null,
            detail: done ? (t!.status === 'confirmed' ? 'Confirmed by the supervisor.' : 'The supervisor confirms it by Monday evening.') : 'Tick it once Monday to Sunday. A supervisor then confirms it. Not ticked by the end of the week, a point is added.' })
        })
      }
    }
  } catch { /* leave out */ }
  try {
    const pj = await sql`SELECT COUNT(*)::int AS n FROM pending_jobs WHERE status <> 'done' AND due_on < ${todayKey}::date`
    if (num(pj[0]?.n) > 0) out.push(mk('pending-jobs', null, num(pj[0].n), true))
  } catch { /* leave out */ }
  return out
}

// ---- Everything else that is due on a date: standing duties, weekly and monthly laws, one-off to-dos, pending jobs. Read by the same screens as the tasks above.

// Signing laws and law quizzes were dropped (2026-11-13); the daily law question replaces the quizzes.
type StandingRow = { person: string; kind: 'cctv' | 'approve'; due: string; n: number; done: number }
const STANDING: Record<StandingRow['kind'], { title: string; icon: string; type: string; detail: string }> = {
  cctv: { title: 'CCTV reviews to do', icon: '🎥', type: 'Review', detail: 'Days staff worked while Joe was not clocked in. Due within 48 hours.' },
  approve: { title: 'Clock times to approve', icon: '🕐', type: 'Decision', detail: 'Corrections staff sent after a forgotten or supervisor clock-in or clock-out. Due within 48 hours.' },
}
// Where a tap on a standing duty goes (the same places Waiting for me sends the person).
export const STAND_HREF: Record<string, string> = { cctv: '/cctv-review', sanctions: '/penalties', violations: '/penalties', drafts: '/laws-drafts','pending-jobs': '/pending-jobs',
  'clock-prev': '/todo', 'clock-auto': '/todo', queries: '/todo', mytasks: '/todo', ack: '/todo', approve: '/todo?approve=1', 'extra-time': '/todo?approve=1', confirm: '/todo' }
const num = (v: unknown) => Number(v ?? 0)
// One query set for every person: how many of each standing duty fall due on each date, and how many of those are already done.
export async function standingRowsAll(): Promise<StandingRow[]> {
  const out: StandingRow[] = []
  try {
    const cctv = await sql`SELECT (created_at + interval '48 hours')::date::text AS due, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE status <> 'pending')::int AS done FROM cctv_reviews GROUP BY 1`
    for (const r of cctv) out.push({ person: 'joe', kind: 'cctv', due: String(r.due), n: num(r.n), done: num(r.done) })
  } catch { /* leave out */ }
  try {
    const ap = await sql`SELECT p.n AS person, (c.requested_at + interval '48 hours')::date::text AS due, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE c.status <> 'pending')::int AS done
      FROM unnest(ARRAY['grony','joe']::text[]) AS p(n) JOIN clock_corrections c ON c.staff <> p.n AND COALESCE(c.against, '') <> p.n GROUP BY 1, 2`
    for (const r of ap) out.push({ person: String(r.person), kind: 'approve', due: String(r.due), n: num(r.n), done: num(r.done) })
  } catch { /* leave out */ }
  return out
}

export async function standingDuties(date: string): Promise<Duty[]> {
  const todayKey = today(), rows = await standingRowsAll()
  const out: Duty[] = []
  const mk = (r: { person: string; kind: StandingRow['kind'] }, key: string, state: DutyState, count: number, detail: string): Duty => ({
    kind: 'standing', key: `s:${r.kind}:${r.person}:${key}`, id: -1, title: STANDING[r.kind].title, time: '', due: 24 * 60, owner: r.person, role: null, category: 'Standing duty', lawType: null, lawId: null,
    href: STAND_HREF[r.kind], typeLabel: STANDING[r.kind].type, mgr: true, state, count, detail })
  const group = new Map<string, StandingRow[]>()
  for (const r of rows) group.set(`${r.person}|${r.kind}`, [...(group.get(`${r.person}|${r.kind}`) ?? []), r])
  for (const list of group.values()) {
    const base = list[0]
    if (date === todayKey) {
      const overdue = list.filter(r => r.due < todayKey).reduce((a, r) => a + r.n - r.done, 0)
      const dueToday = list.filter(r => r.due === todayKey)
      const left = dueToday.reduce((a, r) => a + r.n - r.done, 0), total = dueToday.reduce((a, r) => a + r.n, 0)
      const later = list.filter(r => r.due > todayKey).reduce((a, r) => a + r.n - r.done, 0)
      // ONE tile per person and duty: the count is everything still open, the colour follows the worst of it (overdue, then due today, then later), and the detail says how it splits.
      const open = overdue + left + later
      if (open === 0 && total === 0) continue
      const parts = [overdue > 0 ? `${overdue} overdue` : '', left > 0 ? `${left} due today` : '', later > 0 ? `${later} due later` : ''].filter(Boolean).join(', ')
      if (open === 0) { out.push(mk(base, 'today', 'done', 0, `All ${total} due today are done.`)); continue }
      out.push(mk(base, 'open', overdue > 0 ? 'late' : left > 0 ? 'now' : 'later', open, `${parts}. ${STANDING[base.kind].detail}`))
    } else {
      const here = list.filter(r => r.due === date), total = here.reduce((a, r) => a + r.n, 0), left = here.reduce((a, r) => a + r.n - r.done, 0)
      if (total === 0) continue
      if (date > todayKey) out.push(mk(base, date, 'plan', total, `${total} fall${total === 1 ? 's' : ''} due on this day. ${STANDING[base.kind].detail}`))
      else out.push(mk(base, date, left > 0 ? 'miss' : 'done', left, left > 0 ? `${left} of ${total} not done.` : `All ${total} done.`))
    }
  }
  return out
}

const dowOf = (d: string) => WEEKDAYS[new Date(d + 'T00:00:00Z').getUTCDay()]
const daysIn = (d: string) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate()

// Weekly and monthly laws (their own tile), one-off to-dos and pending jobs that fall on a date.
export async function otherDuties(date: string, includeManagerLaws: boolean): Promise<Duty[]> {
  const todayKey = today(), future = date > todayKey, isToday = date === todayKey
  const out: Duty[] = []
  const rr = await rotaRolesFor(date).catch(() => null)
  const w = dowOf(date)
  // The Opener is whoever clocked in first that day (the rota only for a day ahead).
  const openerNow = future ? null : (await getClockState(date).catch(() => null))?.opener ?? null
  try {
    const tiles = await sql`SELECT t.id, t.title, t.time, t.minutes, t.frequency, t.days, t.weekday, t.assignment, l.id AS law_id, l.month_day, l.category, l.law_type, l.audience
      FROM daily_check_tiles t JOIN page_laws l ON l.id = t.law_id AND l.tile_id = t.id
      WHERE t.active AND l.status = 'live' AND t.kind <> 'properties' AND t.frequency IN ('weekly', 'monthly') AND (${includeManagerLaws} OR l.audience <> 'managers')` as unknown as { id: number; title: string; time: string | null; frequency: string; days: string | null; weekday: string | null; assignment: string | null; law_id: number; month_day: number | null; category: string | null; law_type: string | null; audience?: string | null }[]
    const hits = tiles.filter(t => t.frequency === 'weekly' ? w === (t.weekday ?? (t.days ? t.days.split(',')[0].trim() : 'mon')) : t.month_day ? Number(date.slice(8)) === Math.min(t.month_day, daysIn(date)) : date.endsWith('-01'))
    const evs = hits.length && !future ? await sql`SELECT tile_id, day, value, note, recorded_by, recorded_at FROM daily_check_events WHERE tile_id = ANY(${hits.map(t => t.id)}) AND day <= ${date} AND COALESCE(extra->>'confirm', '') <> 'rejected'` as unknown as { tile_id: number; day: string; value: string; note: string | null; recorded_by: string; recorded_at: string }[] : []
    for (const t of hits) {
      assignmentList(t.assignment).forEach((a, k) => {
      const ev = evs.filter(e => e.tile_id === t.id && inPeriod(t.frequency as Frequency, e.day, date)).at(-1)
      const doneNow = !!ev && ev.value !== 'Not done'
      const own = t.time && /^[0-2]\d:[0-5]\d$/.test(t.time) ? Number(t.time.slice(0, 2)) * 60 + Number(t.time.slice(3)) : null
      const nowM = new Date().getUTCHours() * 60 + new Date().getUTCMinutes()
      out.push({ kind: 'periodic', mgr: t.audience === 'managers', key: `p${t.id}${k ? ':' + k : ''}`, id: t.id, title: t.title, time: t.time ?? t.frequency, due: own ?? 23 * 60, shown: own ?? undefined, role: a === 'opener' ? 'Opener' : a === 'closer' ? 'Closer' : a === 'managers' ? 'Joe' : null,
        owner: a === 'opener' ? (future ? rr?.opener ?? null : openerNow ?? rr?.opener ?? null) : a === 'closer' ? rr?.closer ?? null : a === 'managers' ? 'joe' : a === 'ceo' ? 'grony' : a.startsWith('person:') ? a.slice(7) : null, category: t.category, lawType: t.law_type, lawId: t.law_id,
        state: future ? 'plan' : doneNow ? 'done' : isToday ? (own == null ? 'now' : nowM - own >= 15 ? 'late' : nowM >= own ? 'now' : 'later') : 'miss', by: doneNow ? ev!.recorded_by : undefined, note: t.frequency === 'monthly' && !t.month_day ? 'Sometime this month' : null })
      })
    }
  } catch { /* leave out */ }
  try {
    const one = await sql`SELECT id, title, notes, assigned_to, COALESCE(done, false) AS done FROM custom_tasks WHERE submenu = 'To do' AND substr(due_date::text, 1, 10) = ${date}` as unknown as { id: number; title: string; notes: string | null; assigned_to: string | null; done: boolean }[]
    for (const o of one) out.push({ kind: 'oneoff', key: `o${o.id}`, id: -1, title: o.title, time: '', due: 23 * 60 + 30, owner: o.assigned_to ? o.assigned_to.toLowerCase() : null, role: null, category: 'To do items', lawType: null, lawId: null, typeLabel: 'One-off',
      state: o.done ? 'done' : future ? 'plan' : isToday ? 'now' : 'miss', note: o.notes })
  } catch { /* leave out */ }
  try {
    const jobs = await sql`SELECT id, customer, job, status FROM pending_jobs WHERE status <> 'done' AND due_on = ${date}::date` as unknown as { id: number; customer: string; job: string; status: string }[]
    for (const j of jobs) out.push({ kind: 'job', key: `j${j.id}`, id: -1, title: `Pending job · ${j.customer}: ${j.job.slice(0, 90)}`, time: '', due: 23 * 60 + 45, owner: null, role: null, category: 'Pending jobs', lawType: null, lawId: null, href: '/pending-jobs', typeLabel: 'Customer job',
      state: future ? 'plan' : isToday ? 'now' : 'miss', note: j.status === 'ready' ? 'Ready: waiting for the customer' : null })
  } catch { /* leave out */ }
  return out
}

// Everything due on a date, for one viewer: the checklist tasks (done by the rest of the day's rules), the standing duties of the people the viewer may see, and the rest.
export async function allDutiesForDate(date: string, viewer: { includeManagerLaws: boolean; canSee: (person: string) => boolean }): Promise<Duty[]> {
  const [tasks, standing, other, personal] = await Promise.all([dutiesForDate(date), standingDuties(date), otherDuties(date, viewer.includeManagerLaws), date === today() ? personalDuties() : Promise.resolve([] as Duty[])])
  return [...tasks, ...other, ...standing.filter(d => d.owner && viewer.canSee(d.owner)), ...personal.filter(d => !d.owner || viewer.canSee(d.owner))]
}
