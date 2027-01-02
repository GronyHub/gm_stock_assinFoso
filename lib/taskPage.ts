// Which app page a task belongs to, named as the page is named in the app's own menus (the bottom bar, the top row and Shop checks).
// A law's area -> its page; a fix task -> the list it is fixed on; anything else (decisions, approvals, assigned tasks) is done on Me.
const AREA_PAGE: Record<string, string> = {
  items: 'Live', counts: 'Live', log: 'Sales Log', cash: 'Cash left', customers: 'Customers', service: 'Customer relationship', losses: 'GDS LOSS', bills: 'Bills',
  expenses: 'Non Prop. Exp.', po: 'Orders', vendors: 'Vendors', properties: 'Prop. Exp.', adverts: 'Adverts',
  display: 'Shop checks', clean: 'Shop checks', equipment: 'Prop. Exp.', security: 'Prop. Exp.', staff: 'Team',
}
const FLAG_PAGE: Record<string, string> = { live: 'Live', log: 'Sales Log', bills: 'Bills', loss: 'GDS LOSS', team: 'Team', adverts: 'Adverts', expenses: 'Non Prop. Exp.', customers: 'Customers', vendors: 'Vendors', cash: 'Cash left' }
import { LAW_AREAS, lawInArea } from './lawAreas'
// The page a rule belongs to, from its topic and subtopic (Stock & records / Counts -> Live, Stock & records / Sales Log -> Sales Log, Adverts -> Adverts).
export const pageOfLaw = (category: string | null | undefined, subcategory: string | null | undefined) => {
  if (!category) return undefined
  const sp = SUB_PAGE[`${category}|${subcategory ?? ''}`]
  if (sp) return sp
  if (CAT_PAGE[category]) return CAT_PAGE[category]
  const a = LAW_AREAS.find(x => lawInArea(x, { category, subcategory: subcategory ?? null })) ?? LAW_AREAS.find(x => x.match.some(m => m.cat === category))
  return a ? AREA_PAGE[a.key] : undefined
}
// Every page a rule or task can sit under, in the order of the bottom bar, then the Team page's tabs (15 Dec 2026). The Rules and tasks page lists every one of
// them as a group, even when nothing is assigned yet, so the gaps show. 'Team' is the catch-all for staff items with no page of their own.
export const ALL_PAGES = ['Rota', 'Time', 'Count', 'Live', 'Item 360', 'Sales Log', 'Customers', 'Customer relationship', 'Vendors', 'Orders', 'Bills', 'Non Prop. Exp.', 'Prop. Exp.', 'Cash left', 'Profit', 'GDS LOSS',
  'Arrangement', 'Cleanliness', 'Customer display', 'Equipment', 'Repair works', 'Security', 'Unfortunate events', 'Adverts', 'Audio adverts', 'Facebook', 'TikTok', 'WhatsApp adverts', 'YouTube', 'Video', 'Cuttings', 'Item photos', 'Search', 'Done', 'Points', 'Rules and tasks', 'Training', 'Tasks', 'Summary', 'Meeting', 'Dress and display', 'Pay', 'Profile', 'Contract', 'Guide', 'Team']
export const PAGE_NAMES = [...ALL_PAGES, ...Array.from(new Set([...Object.values(AREA_PAGE), ...Object.values(FLAG_PAGE)])).filter(p => !ALL_PAGES.includes(p)).sort()]
// Staff items start on the page of their own subtopic instead of Team (any of them can be moved with Page).
// Shop checks and Adverts are no longer pages of their own: each of their sections is a page (15 Dec 2026). A topic gives its section; a few subtopics are listed.
// Equipment, repair and security checks sit on Properties now (245 step 2, 2 Jan 2027): their Page is Prop. Exp., and the Shop checks view on Properties shows them.
const CAT_PAGE: Record<string, string> = { 'Shop display & arrangement': 'Arrangement', 'Cleanliness & safety': 'Cleanliness', 'Equipment, power & repairs': 'Prop. Exp.', 'Security & privacy': 'Prop. Exp.', 'Adverts & marketing': 'Adverts' }
const SUB_PAGE: Record<string, string> = { 'Shop display & arrangement|Customer display': 'Customer display', 'Equipment, power & repairs|Repairs': 'Prop. Exp.', 'Equipment, power & repairs|Properties': 'Prop. Exp.', 'Security & privacy|Unfortunate events': 'Unfortunate events',
  'Adverts & marketing|Audio adverts': 'Audio adverts', 'Adverts & marketing|Audio': 'Audio adverts', 'Adverts & marketing|Facebook': 'Facebook', 'Adverts & marketing|TikTok': 'TikTok', 'Adverts & marketing|WhatsApp': 'WhatsApp adverts', 'Adverts & marketing|WhatsApp adverts': 'WhatsApp adverts',
  'Adverts & marketing|Video adverts': 'Video', 'Finance|Cuttings': 'Cuttings', 'Staff management|Time and clocking': 'Time', 'Staff management|Attendance': 'Time', 'Staff management|Workload': 'Time', 'Staff management|Rota': 'Rota', 'Staff management|Training': 'Training',
  'Staff management|Meetings': 'Meeting', 'Staff management|Dress code': 'Dress and display', 'Staff management|Behaviour': 'Points' }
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
