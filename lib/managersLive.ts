import { getSetting } from '@/lib/shopSettings'
import { managerState } from '@/lib/signers'

// Keeps lib/signers' list of managers equal to the owner's Positions setting (CEO and Managers). Read at most once a minute; a change in Settings applies at once.
let at = 0
export async function ensureManagers(force = false): Promise<void> {
  if (!force && Date.now() - at < 60000) return
  at = Date.now()
  try {
    const h = await getSetting<{ ceo?: string[]; manager?: string[] }>('position_holders', { ceo: ['grony'], manager: ['joe'] })
    const names = Array.from(new Set([...(h.ceo ?? []), ...(h.manager ?? [])].map(x => String(x).toLowerCase())))
    if (names.length) managerState.names = names
  } catch { /* keep what we have */ }
}
