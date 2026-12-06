// A link to a law (from Waiting, a question, a checklist task) is opened as the law inside its own page, not as a frame. The hub goes to the page, leaves this note, and the page's list opens its laws
// (and the law's sheet) as soon as it has mounted.
export type PendingLaw = { lawId: number | null; area: string }
let pending: PendingLaw | null = null
export const setPendingLaw = (p: PendingLaw) => { pending = p; if (typeof window !== 'undefined') window.dispatchEvent(new Event('pending-law')); setTimeout(() => { if (pending === p) pending = null }, 20000) }
export const peekPendingLaw = () => pending
export const clearPendingLaw = () => { pending = null }
