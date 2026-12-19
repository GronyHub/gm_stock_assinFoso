import sql from '@/lib/db'
import { once } from '@/lib/once'
import { getSetting, setSetting } from '@/lib/shopSettings'

// THE TRAINING SESSION (19 Dec 2026). The owner teaches each person the whole app, page by page, and ticks what was taught and what the person has practised.
// The pages come in a fixed order: the individual pages first, then the bottom bar pages, then the top pages. The topics of each page are rows the owner can add to, rename,
// delete and move (they are seeded once from the lists below), and the ticks are kept per person.
export const TRAINING_GROUPS: { group: string; pages: string[] }[] = [
  // The top row of the app: Me, the Team box and its tabs, and each person's own page.
  { group: 'Top row: individual pages', pages: ['Me', 'Team', 'Pay', 'Profile', 'Contract', 'Dress and display'] },
  // The bottom bar, left to right as the bar runs (the pages of Shop checks and Adverts sit under their tabs; Done to Guide are the last tabs).
  { group: 'Bottom bar', pages: ['Rota', 'Time', 'Count', 'Live', 'Item 360', 'Sales Log', 'Customers', 'Customer relationship', 'Vendors', 'Orders', 'Bills', 'Non Prop. Exp.', 'Prop. Exp.', 'Cash left', 'Profit', 'GDS LOSS',
    'Shop checks', 'Arrangement', 'Cleanliness', 'Customer display', 'Equipment', 'Repair works', 'Security', 'Unfortunate events',
    'Adverts', 'Audio adverts', 'Facebook', 'TikTok', 'WhatsApp adverts', 'YouTube', 'Video', 'Search',
    'Done', 'Points', 'Rules and tasks', 'Training', 'Tasks', 'Summary', 'Meeting', 'Guide'] },
  { group: 'Other pages', pages: ['Cuttings', 'Item photos'] },
]
const DEFAULTS: Record<string, string[]> = {
  Me: ['How the app is laid out', 'Clocking in and out: the Opener and the Closer', 'The daily checklist: what to do and when', 'The To do list and the Waiting bar', 'Your day: tasks, rules and penalty points'],
  Done: ['What the Done page shows', 'Ticking a task and giving its proof'],
  Points: ['What penalty points are and how they are counted', 'Late or absent: tell the shop in the app first', 'Reading your points and what removes them'],
  'Rules and tasks': ['Tasks and rules: which you must do and which you must keep', 'Videos, the daily question and the quizzes'],
  Training: ['My training: what was taught and when'],
  Tasks: ['Tasks given to you', 'Marking a task done and confirming it'],
  Summary: ['Your summary: work, points and pay'],
  Meeting: ['Meeting notes and the actions from them'],
  'Dress and display': ['The dress code and how to look at work'],
  Pay: ['Reading your pay'],
  Profile: ['Your profile and photo'],
  Contract: ['Your contract'],
  Guide: ['The Guide: how-to topics and the glossary'],
  Team: ['What the Team page is for and its tabs', 'Reading the team box and the people boxes'],
  'Shop checks': ['What the Shop checks page is for', 'The six checks: Arrangement, Cleanliness, Customer display, Equipment, Repair works and Security', 'Reporting a repair or an unfortunate event'],
  Rota: ['Reading the rota: who opens and who closes', 'Asking for a swap or a day off'],
  Time: ['Clocking in and out', 'Telling the shop you are late or absent', 'Extra time and approvals'],
  Count: ['Why we count and how often', 'Counting an item: type what is on the shelf and tap the tick', 'Below zero and overdue counts', 'Count records and history'],
  Live: ['What Live is and where everything is', 'Recording a walk-in sale', 'WIC and GMC', 'Selling a quantity that is not a preset', 'Undoing a tap', 'Finding an item: search, filter and group', 'Pack items', 'Adding or changing an item photo', 'The To do list on Live: fixes and checks', 'Reading Stk, ACP, SP and the flags'],
  'Item 360': ['Opening an item: overview, stock, count and photo', 'Editing an item', 'The losses and gains of an item'],
  'Sales Log': ['Days, receipts and customers', 'Fixing a mistake in a sale', 'Cash counted and the Sales Log flags'],
  Customers: ['Finding a customer', 'Registering a customer', 'Rating a customer'],
  Vendors: ['Finding and adding a vendor', 'The vendor details that must be filled in'],
  Orders: ['Raising and checking a purchase order', 'Receiving an order'],
  Bills: ['Recording a bill: vendor, items, total and receipt', 'Bill checks and flags'],
  'Non Prop. Exp.': ['Recording an expense'],
  'Prop. Exp.': ['Properties and their expenses'],
  'Cash left': ['Cash counted each day', 'Cash at bank each week'],
  Profit: ['Reading profit'],
  'GDS LOSS': ['Where stock is lost', 'Clearing a loss or a gain'],
}
const generic = (page: string) => [`What the ${page} page is for`, `The To do list of the ${page} page`]

export const ensureTrainingSession = once(async () => {
  await sql`CREATE TABLE IF NOT EXISTS training_topics (id SERIAL PRIMARY KEY, page TEXT NOT NULL, title TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0)`.catch(() => {})
  await sql`CREATE TABLE IF NOT EXISTS training_progress (staff TEXT NOT NULL, topic_id INTEGER NOT NULL, taught_at TIMESTAMPTZ, taught_by TEXT, practised_at TIMESTAMPTZ, practised_by TEXT, PRIMARY KEY (staff, topic_id))`.catch(() => {})
  if (!(await getSetting<boolean>('training_topics_seeded', false))) {
    const [c] = await sql`SELECT COUNT(*)::int AS n FROM training_topics`
    if (!Number(c?.n)) {
      for (const g of TRAINING_GROUPS) for (const page of g.pages) {
        const list = DEFAULTS[page] ?? generic(page)
        for (let i = 0; i < list.length; i++) await sql`INSERT INTO training_topics (page, title, sort) VALUES (${page}, ${list[i]}, ${(i + 1) * 10})`
      }
    }
    await setSetting('training_topics_seeded', true, 'system')
  }
  // Pages added to the list after the first seeding (Team, Shop checks and the rest) get their starting topics once, so none of them is empty.
  if (!(await getSetting<boolean>('training_topics_seeded_2', false))) {
    for (const g of TRAINING_GROUPS) for (const page of g.pages) {
      const [c] = await sql`SELECT COUNT(*)::int AS n FROM training_topics WHERE page = ${page}`
      if (Number(c?.n)) continue
      const list = DEFAULTS[page] ?? generic(page)
      for (let i = 0; i < list.length; i++) await sql`INSERT INTO training_topics (page, title, sort) VALUES (${page}, ${list[i]}, ${(i + 1) * 10})`
    }
    await setSetting('training_topics_seeded_2', true, 'system')
  }
})
