// Which app page a task belongs to, named as the page is named in the app's own menus (the bottom bar, the top row and Shop checks).
// A law's area -> its page; a fix task -> the list it is fixed on; anything else (decisions, approvals, assigned tasks) is done on Me.
const AREA_PAGE: Record<string, string> = {
  items: 'Live', counts: 'Live', log: 'Sales Log', cash: 'Cash left', customers: 'Customers', service: 'Customers', losses: 'GDS LOSS', bills: 'Bills',
  expenses: 'Non Prop. Exp.', po: 'Orders', vendors: 'Vendors', properties: 'Prop. Exp.', adverts: 'Adverts',
  display: 'Shop checks', clean: 'Shop checks', equipment: 'Shop checks', security: 'Shop checks', staff: 'Team',
}
const FLAG_PAGE: Record<string, string> = { live: 'Live', log: 'Sales Log', bills: 'Bills', loss: 'GDS LOSS', team: 'Team', adverts: 'Adverts', expenses: 'Non Prop. Exp.', customers: 'Customers', vendors: 'Vendors', cash: 'Cash left' }
export const pageOfArea = (areaKey: string | null | undefined) => (areaKey ? AREA_PAGE[areaKey] : undefined)
export const pageOfFlag = (flagPage: string | null | undefined) => (flagPage ? FLAG_PAGE[flagPage] ?? 'Live' : undefined)
