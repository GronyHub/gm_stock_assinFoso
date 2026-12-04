import sql from '@/lib/db'
import { once } from '@/lib/once'

// Staff HR records. kind: induction (a checklist item, done or not), review (a performance review), oneone (a one-to-one note), document (an ID or contract with an expiry date).
// Reviews and one-to-one notes are private to the owner and Joe; induction and documents are also visible to the person.
export const ensureHr = once(async () => {
  await sql`CREATE TABLE IF NOT EXISTS staff_hr (id SERIAL PRIMARY KEY, staff TEXT NOT NULL, kind TEXT NOT NULL, day TEXT, title TEXT NOT NULL, body TEXT, expires TEXT, rating INTEGER, done BOOLEAN NOT NULL DEFAULT FALSE, created_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`.catch(() => {})
  await sql`CREATE INDEX IF NOT EXISTS staff_hr_staff ON staff_hr (staff, kind)`.catch(() => {})
})
export const INDUCTION = ['Shop tour and safety', 'Clock in and out in the app', 'Dress code explained', 'Company laws read and explained', 'Selling and recording a sale', 'Handling cash', 'Customer care basics', 'Machine basics shown', 'Photocopy and print prices learned', 'Penalty points explained', 'Signed contract or terms', 'Copy of ID and guarantor details taken']
