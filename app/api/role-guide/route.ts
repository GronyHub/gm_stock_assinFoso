import { requireAuth, success, handleError } from '@/lib/api'
import sql from '@/lib/db'
import { assignmentList } from '@/lib/assignment'

// The role guide (278, 2 Jan 2027): what each role owes, built from the app's own live tasks and rules, so it is always the same as the checklist.
// Each role lists the recurring tasks given to it (with when), and the rules with their dos and don'ts. Rules that apply to everyone are shown once, at the end.
const ROLES = [
  { key: 'opener', label: 'Opener (first in)' },
  { key: 'closer', label: 'Closer (last out)' },
  { key: 'staff', label: 'Any staff member on shift' },
  { key: 'managers', label: 'Manager (Joe)' },
  { key: 'ceo', label: 'CEO (Grony)' },
]
export async function GET() {
  const { error } = await requireAuth()
  if (error) return error
  try {
    const laws = await sql`SELECT id, COALESCE(NULLIF(title, ''), left(text, 140)) AS label, law_type, assignment, law_time, frequency, dos, donts FROM page_laws WHERE status = 'live' AND law_type IN ('recurring', 'standing', 'app') ORDER BY law_time NULLS LAST, id` as unknown as { id: number; label: string; law_type: string; assignment: string | null; law_time: string | null; frequency: string | null; dos: string | null; donts: string | null }[]
    const lines = (s: string | null) => (s ?? '').split('\n').map(x => x.trim()).filter(Boolean)
    const roles = ROLES.map(r => ({
      key: r.key, label: r.label,
      tasks: laws.filter(l => l.law_type === 'recurring' && assignmentList(l.assignment).includes(r.key)).map(l => ({ id: l.id, label: l.label, when: [l.law_time, l.frequency].filter(Boolean).join(' · ') })),
    }))
    const rules = laws.filter(l => l.law_type !== 'recurring').map(l => ({ id: l.id, label: l.label, dos: lines(l.dos), donts: lines(l.donts) }))
    return success({ roles, rules })
  } catch (e) { return handleError('role-guide GET', e) }
}
