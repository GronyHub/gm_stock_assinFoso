// Who performs a recurring law's task. A law's "Who does it" decides it; its checklist tile carries the same value.
//   all      every staff member clocked in that day
//   managers the manager, Joe (the owner is not bound by the daily tasks)
//   opener   the first person to clock in that day
//   closer   the last person to clock out that day (while people are still in, any of them may do it)
export const ASSIGNMENTS = [
  { key: 'managers', label: 'The manager (Joe)' },
  { key: 'ceo', label: 'The CEO (Grony)' },
  { key: 'opener', label: 'The Opener (first in)' },
  { key: 'closer', label: 'The Closer (last out)' },
  { key: 'staff', label: 'Any staff member on shift (not the Manager)' },
  { key: 'everyone', label: 'Everyone clocked in' },
  { key: 'person', label: 'One named person' },   // stored as "person:<name>"
  { key: 'all', label: 'Everyone clocked in (old setting: treated as the manager)' },   // legacy: kept so old tasks still read; never offered
] as const
export type Assignment = typeof ASSIGNMENTS[number]['key']
const PERSON = /^person:[a-z0-9_.-]{1,30}$/
const ROLES = ['managers', 'ceo', 'opener', 'closer', 'staff', 'everyone']
// (1 Jan 2027) A task can name several people or roles, stored as a comma list: "opener,closer" or "person:bino,person:james". Each one owes its own copy.
// The old "all" stays the manager's, as it always was. A single value is still a list of one.
export const assignmentList = (v: string | null | undefined): string[] => {
  const parts = String(v ?? '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean)
  const out = parts.map(p => (p === 'all' ? 'managers' : p))
  return Array.from(new Set(out.length ? out : ['managers']))
}
const one = (t: string): boolean => PERSON.test(t) || ROLES.includes(t)
// Anything that is not a known choice is the manager's (Joe's). A list keeps only the valid choices.
export const cleanAssignment = (v: unknown): string => {
  const parts = typeof v === 'string' ? assignmentList(v).filter(one) : []
  return parts.length ? parts.join(',') : 'managers'
}
const labelOne = (v: string): string => {
  if (v === 'all') return 'The manager (Joe)'
  if (v.startsWith('person:')) { const n = v.slice(7); return n.charAt(0).toUpperCase() + n.slice(1) }
  return ASSIGNMENTS.find(a => a.key === v)?.label ?? v
}
export const assignmentLabel = (v: string | null | undefined): string => (!v ? 'The manager (Joe)' : assignmentList(v).map(labelOne).join(' and '))

// Does this person carry a task with this assignment today? `closer` is only known once people clock out; until then everyone still in may do it.
export function owes(assignment: string | null | undefined, name: string, ctx: { opener: string | null; lastOut: string | null }): boolean {
  return assignmentList(assignment).some(a => owesOne(a, name, ctx))
}
function owesOne(assignment: string, name: string, ctx: { opener: string | null; lastOut: string | null }): boolean {
  const n = name.toLowerCase()
  if (!assignment || assignment === 'managers') return n === 'joe'
  if (assignment === 'ceo') return n === 'grony'
  if (assignment === 'opener') return ctx.opener == null || ctx.opener === n
  if (assignment === 'closer') return ctx.lastOut == null || ctx.lastOut === n
  if (assignment === 'staff') return n !== 'joe' && n !== 'grony'
  if (assignment.startsWith('person:')) return n === assignment.slice(7)
  return true
}

// True when the person is one of the names or roles in the task (a list: any one of them). Used by the checks that read one value.
export const namedIn = (assignment: string | null | undefined, token: string): boolean => assignmentList(assignment).includes(token)
// True when the task is for the manager and the CEO only (nobody else owes it).
export const managerOnly = (assignment: string | null | undefined): boolean => assignmentList(assignment).every(x => x === 'managers' || x === 'ceo')
