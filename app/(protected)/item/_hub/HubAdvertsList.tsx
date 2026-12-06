'use client'
import HubLawsList from './HubLawsList'
import type { HubCtx } from './useHubState'

// Adverts and Shop checks are one page each: the laws list with a row per channel (check) on top. A channel unfolds to its laws, and every law's options, record, training and video are columns and buttons in the same list.
export default function HubAdvertsList({ h, group = 'adverts' }: { h: HubCtx; group?: 'adverts' | 'shop' }) {
  return <HubLawsList key={group} group={group} area={group === 'shop' ? 'clean,display,equipment,service,security' : 'adverts'} title={group === 'shop' ? 'Shop checks' : 'Adverts'} onOpenChannel={k => h.setShop({ tab: `m:${k}` as never })} />
}
