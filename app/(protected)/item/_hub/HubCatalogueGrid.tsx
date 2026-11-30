'use client'
import HubCatalogueList from './HubCatalogueList'
import type { HubCtx } from './useHubState'

// The Live items are shown as the list (rows under shared headers). The old tile views (Compact and Pictures) were retired on 30 Nov 2026;
// the list has everything they had: Qty / Price / Who? and the ✓, hold-to-select, the sold figure, pictures (a switch), and the flag fixing pages.
// This file stays as the single place HubItemsLoading renders the Live items from.
export default function HubCatalogueGrid({ h }: { h: HubCtx }) {
  return <HubCatalogueList h={h} />
}
