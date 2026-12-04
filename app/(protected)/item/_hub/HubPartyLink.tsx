'use client'
import { useEffect, useState } from 'react'
import { useJson } from './HubListKit'
import HubPartySheet, { type Party } from './HubPartySheet'
import HubVendorProfile from './HubVendorProfile'
import HubCustomerProfile from './HubCustomerProfile'

// A vendor or customer name anywhere in a list: tapping it opens that vendor's or customer's page (their details, and for a customer their receipts).
// The link only asks (by an event); PartyOpener, mounted once in the hub, finds the record by name and opens it. Stops the tap so the row's own action does not also fire.
// A long business name is shortened to what identifies it: the common last words (Enterprise, Company, Ltd, Centre...) are dropped. The full name is the tooltip and opens in the sheet.
const DROP = /\s+(enterprise|enterprises|company|co\.?|limited|ltd\.?|centre|center|ventures|services|association|group|investments)\.?$/i
export function shortParty(name: string): string {
  let s = name.trim()
  while (DROP.test(s) && s.split(/\s+/).length > 2) s = s.replace(DROP, '')
  return s
}
export function PartyLink({ kind, name, className }: { kind: 'vendor' | 'customer'; name: string; className?: string }) {
  if (!name) return null
  return <button type="button" title={name} onClick={e => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('open-party', { detail: { kind, name } })) }} className={`chip-sm block w-full min-w-0 max-w-full overflow-hidden text-ellipsis whitespace-nowrap text-left ${className ?? ''}`}>{shortParty(name)}</button>
}

function Resolver({ kind, name, onClose }: { kind: 'vendor' | 'customer'; name: string; onClose: () => void }) {
  const { data, reload } = useJson<Party[]>(kind === 'vendor' ? '/api/vendors' : '/api/customers', [])
  const n = name.trim().toLowerCase()
  const rec = (Array.isArray(data) ? data : []).find(p => (p.display_name ?? '').toLowerCase() === n || (p.company_name ?? '').toLowerCase() === n) ?? null
  useEffect(() => { if (Array.isArray(data) && data.length > 0 && !rec) onClose() }, [data, rec]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!rec) return null
  if (kind === 'vendor') return <HubVendorProfile key={rec.id} vendorId={rec.id} onChanged={reload} onClose={onClose} />
  return <HubCustomerProfile key={rec.id} customerId={rec.id} onChanged={reload} onClose={onClose} />
}

export function PartyOpener() {
  const [t, setT] = useState<{ kind: 'vendor' | 'customer'; name: string } | null>(null)
  useEffect(() => {
    const f = (e: Event) => { const d = (e as CustomEvent).detail; if (d?.name) setT({ kind: d.kind === 'vendor' ? 'vendor' : 'customer', name: String(d.name) }) }
    window.addEventListener('open-party', f)
    return () => window.removeEventListener('open-party', f)
  }, [])
  return t ? <Resolver kind={t.kind} name={t.name} onClose={() => setT(null)} /> : null
}
