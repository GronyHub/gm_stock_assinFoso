import { ACTIVE_STAFF } from '@/lib/staffList'
// The people who sign the Company Laws and can be held to them: for now Grony, Bino, Joe and James. (Marian is not staff.)
// Add a name here when someone joins; the signature columns, the signing reminders and the violation log all follow this list.
export const SIGNERS = ACTIVE_STAFF
// Grony (the owner, in the UK) is never the target of a logged violation. Joe is the manager at the shop and IS held to the laws: his points come mostly
// from the app (missed tasks, unfinished reviews and decisions); Grony logs the rest and decides his cases.
export const OWNER_SIGNERS = ['grony']

// Managers: the owners and Bino. They see the managers-only laws, fix the flags, and take the managers-only checklist tiles.
export const MANAGERS = ['grony', 'bino', 'joe']
// MANAGERS above is the list of names the owner may choose from. Who actually is a manager is the owner's setting (Settings > Positions: the CEO and the Managers);
// the server copies it here (lib/managersLive.ts) so every check follows it. Until the setting has been read, the fixed list stands.
export const managerState: { names: string[] } = { names: MANAGERS }
export const isManagerName = (n: string | null | undefined) => managerState.names.includes(String(n ?? '').toLowerCase())
