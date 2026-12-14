import { allDutiesForDate, type Duty } from '@/lib/duties'
import { fallsOn } from '@/lib/dutyFilter'

// The day report (14 Dec 2026): for each person, the tasks that fell on them that day and how each ended, counted by who the task falls on
// (not by who ticked it), so a missed task is charged to the right person and a task Joe ticked for Bino still counts as Bino's.
// The Team report is every person's report together; a person's report is their own slice of it.
export type ReportRow = { title: string; time: string; state: 'done' | 'not' | 'missed' | 'open'; at?: string; note?: string | null; tickedBy?: string; mins: number }
export type PersonReport = { person: string; done: number; not: number; missed: number; open: number; minutes: number; rows: ReportRow[] }

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
function rowOf(d: Duty): ReportRow {
  const state = d.state === 'done' ? 'done' : d.state === 'no' ? 'not' : d.state === 'miss' || d.state === 'late' ? 'missed' : 'open'
  const time = d.kind === 'task' ? hhmm(d.shown ?? d.due) : d.time || ''
  return { title: d.title, time, state, at: d.at, note: d.state === 'no' ? d.note : undefined, tickedBy: d.tickedBy, mins: Number(d.mins ?? 0) }
}

export async function dayReport(date: string, people: string[]): Promise<PersonReport[]> {
  const all = await allDutiesForDate(date, { includeManagerLaws: true, canSee: () => true })
  // Only the tasks of the day (checklist tasks and weekly, monthly or one-off duties due that day); standing reminders are not a day's work.
  const work = all.filter(d => d.kind !== 'standing')
  return people.map(p => {
    const rows = work.filter(d => fallsOn(d, p)).map(rowOf).sort((a, b) => a.time.localeCompare(b.time))
    const n = (s: ReportRow['state']) => rows.filter(r => r.state === s).length
    return { person: p, done: n('done'), not: n('not'), missed: n('missed'), open: n('open'), minutes: rows.filter(r => r.state === 'done').reduce((a, r) => a + r.mins, 0), rows }
  })
}
