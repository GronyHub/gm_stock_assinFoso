import sql from '@/lib/db'
import { once } from '@/lib/once'
import { isOwnerLevel } from '@/lib/roles'

// Training records: one row per training, kept for each person. Entered by hand (hands-on coaching, a meeting, an assessment, an outside course); quiz results are read from the quiz tables and shown with them.
// The skills matrix: how well each person can do each kind of work (0 not yet, 1 learning, 2 can do it, 3 can teach it).
export const ensureTrainings = once(async () => {
  await sql`CREATE TABLE IF NOT EXISTS staff_trainings (id SERIAL PRIMARY KEY, staff TEXT NOT NULL, day TEXT NOT NULL, topic TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'coaching',
    law_id INTEGER, trainer TEXT, hours NUMERIC, result TEXT, notes TEXT, created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`.catch(() => {})
  await sql`CREATE INDEX IF NOT EXISTS staff_trainings_staff ON staff_trainings (staff, day)`.catch(() => {})
  await sql`CREATE TABLE IF NOT EXISTS staff_skills (staff TEXT NOT NULL, skill TEXT NOT NULL, level INTEGER NOT NULL DEFAULT 0, updated_by TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (staff, skill))`.catch(() => {})
})
export const SKILLS = ['Printing', 'Photocopying', 'Lamination', 'Binding', 'Design', 'Photography', 'Banners', 'Sales', 'Customer care', 'Cash handling', 'Machine care', 'Stock counting']
export { TRAINING_KINDS } from '@/lib/trainingKinds'
export const meOf = (u: { username?: string | null; name?: string | null } | undefined) => String(u?.username ?? u?.name ?? '').toLowerCase()
// The owner and Joe record and change training; everyone else sees only their own.
export const canRecord = (u: { username?: string | null; name?: string | null; role?: string | null } | undefined) => isOwnerLevel(u as never) || meOf(u) === 'joe'
