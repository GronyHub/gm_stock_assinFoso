// Opening a fix task's rows from elsewhere (a Waiting page tile, the daily checklist): the list may not be on screen yet, so the request waits here
// until a list that has that fix task picks it up (ListEngine), and is also sent as an event for a list already open.
let pending: string | null = null
export function requestChip(key: string) {
  pending = key
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('engine-chip', { detail: key }))
}
export function takeChip(match: (k: string) => string | null): string | null {
  if (!pending) return null
  const c = match(pending)
  if (c) pending = null
  return c
}
