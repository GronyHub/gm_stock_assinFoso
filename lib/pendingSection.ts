// Opening one of my own page's chips (Time, Points, Pay...) from elsewhere (a voice command, a link): the Me page may not be on screen yet,
// so the request waits here until the Me page has that chip and takes it.
let pending: string | null = null
const MAP: Record<string, string> = { waiting: 'tasks', tasks: 'tasks' }
export function requestSection(tab: string) { pending = MAP[tab] ?? tab }
export function takeSection(has: (k: string) => boolean): string | null {
  if (!pending) return null
  if (!has(pending)) return null
  const k = pending; pending = null; return k
}
