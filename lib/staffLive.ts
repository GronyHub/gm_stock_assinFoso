import { getSetting, setSetting } from '@/lib/shopSettings'
import { ACTIVE_STAFF, FORMER_STAFF, ACTIVE_STAFF_ORDERED, ADMIN_STAFF, setStaffLists } from '@/lib/staffList'

// The staff list the owner keeps in Settings (139): who is active, in what order they show, and who has left. Read at most once a minute on the server, as the managers are.
export type StaffSetting = { active: string[]; former: string[] }
const NAME = /^[a-z][a-z0-9_-]{0,30}$/
const clean = (x: unknown) => (Array.isArray(x) ? Array.from(new Set(x.map(v => String(v).trim().toLowerCase()).filter(v => NAME.test(v)))) : [])

let at = 0
export async function ensureStaff(force = false): Promise<void> {
  if (!force && Date.now() - at < 60000) return
  at = Date.now()
  try {
    const s = await getSetting<StaffSetting>('staff_list', { active: [...ACTIVE_STAFF_ORDERED], former: [...FORMER_STAFF] })
    const active = clean(s.active), former = clean(s.former).filter(n => !active.includes(n))
    if (active.length) setStaffLists(active, former)
  } catch { /* keep what we have */ }
}

export async function saveStaffList(input: { active?: unknown; former?: unknown }, by: string): Promise<string | null> {
  const active = clean(input.active), former = clean(input.former).filter(n => !active.includes(n))
  if (!active.length) return 'Keep at least one person in the list.'
  const missing = ADMIN_STAFF.filter(n => !active.includes(n))
  if (missing.length) return `${missing.join(' and ')} must stay in the list (the owner and the manager).`
  await setSetting('staff_list', { active, former }, by)
  setStaffLists(active, former)
  return null
}
