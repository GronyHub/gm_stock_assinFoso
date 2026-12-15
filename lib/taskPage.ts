// Which app page a task belongs to, named as the page is named in the app's own menus (the bottom bar, the top row and Shop checks).
// A law's area -> its page; a fix task -> the list it is fixed on; anything else (decisions, approvals, assigned tasks) is done on Me.
const AREA_PAGE: Record<string, string> = {
  items: 'Live', counts: 'Live', log: 'Sales Log', cash: 'Cash left', customers: 'Customers', service: 'Customer relationship', losses: 'GDS LOSS', bills: 'Bills',
  expenses: 'Non Prop. Exp.', po: 'Orders', vendors: 'Vendors', properties: 'Prop. Exp.', adverts: 'Adverts',
  display: 'Shop checks', clean: 'Shop checks', equipment: 'Shop checks', security: 'Shop checks', staff: 'Team',
}
const FLAG_PAGE: Record<string, string> = { live: 'Live', log: 'Sales Log', bills: 'Bills', loss: 'GDS LOSS', team: 'Team', adverts: 'Adverts', expenses: 'Non Prop. Exp.', customers: 'Customers', vendors: 'Vendors', cash: 'Cash left' }
import { LAW_AREAS, lawInArea } from './lawAreas'
// The page a rule belongs to, from its topic and subtopic (Stock & records / Counts -> Live, Stock & records / Sales Log -> Sales Log, Adverts -> Adverts).
export const pageOfLaw = (category: string | null | undefined, subcategory: string | null | undefined) => {
  if (!category) return undefined
  const a = LAW_AREAS.find(x => lawInArea(x, { category, subcategory: subcategory ?? null })) ?? LAW_AREAS.find(x => x.match.some(m => m.cat === category))
  return a ? AREA_PAGE[a.key] : undefined
}
// Every page name a rule or task can sit under (Rules and tasks > Page: move to another page).
export const PAGE_NAMES = Array.from(new Set([...Object.values(AREA_PAGE), ...Object.values(FLAG_PAGE), 'Team', 'Time', 'Done', 'Points', 'Rota'])).sort()
export const pageOfArea = (areaKey: string | null | undefined) => (areaKey ? AREA_PAGE[areaKey] : undefined)
export const pageOfFlag = (flagPage: string | null | undefined) => (flagPage ? FLAG_PAGE[flagPage] ?? 'Live' : undefined)

// A task with no page of its own (decisions, approvals, assigned tasks, rule tasks) belongs to the Team page: name the Team chip it comes from.
// Every task on Me is a slice of Team, so "Me" is never shown as where a task is from (14 Dec 2026).
const TEAM_CHIP: Record<string, string> = {
  'clock-prev': 'Time', 'clock-auto': 'Time', 'extra-time': 'Time', approve: 'Time', cctv: 'Time', queries: 'Time',
  ack: 'Points', sanctions: 'Points', violations: 'Points',
  mytasks: 'Tasks', mytask: 'Tasks', confirm: 'Tasks',
  drafts: 'Rules', deadline: 'Tasks', target: 'Tasks', tick: 'Tasks',
  cashdiff: '', 'pending-jobs': '',
}
const OWN_PAGE: Record<string, string> = { cashdiff: 'Cash left', 'pending-jobs': 'Customers' }
export function teamPageOf(key: string, type?: string | null): string {
  // Keys differ by list (s:mytasks:joe, mytasks-joe, pd-s:ack:bino, task-12, t12, p5): find the kind of task inside the key.
  const has = (k: string) => new RegExp(`(^|[:-])${k.replace(/-/g, '\\-')}([:-]|$)`).test(key)
  const kinds = [...Object.keys(OWN_PAGE), ...Object.keys(TEAM_CHIP)].sort((x, y) => y.length - x.length)
  const k = kinds.find(has) ?? ''
  if (OWN_PAGE[k]) return OWN_PAGE[k]
  const chip = TEAM_CHIP[k] || (/(^|[:-])(task|tasknext|taskdone|t|p)-?\d+$/.test(key) ? 'Tasks'
    : type === 'Clock' ? 'Time' : type === 'Violation' ? 'Points' : type === 'Assigned task' || type === 'Confirm' ? 'Tasks' : '')
  // Time, Points, Tasks and Rules are bottom-bar pages of their own now (15 Dec 2026), so the page name stands alone.
  return chip || teamName()
}
// The Team page's name as the owner set it (Settings > Team box name); "Team" until the shop settings have loaded.
let TEAM_NAME = 'Team'
export const teamName = () => TEAM_NAME
export const setTeamName = (n: string | null | undefined) => { TEAM_NAME = String(n ?? '').trim() || 'Team' }
