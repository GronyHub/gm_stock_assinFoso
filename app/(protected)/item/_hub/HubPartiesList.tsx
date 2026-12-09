'use client'
import PageAnalytics from '@/components/PageAnalytics'
import { useMemo, useState } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { c0, dShort, dash, how, useJson, InlineField, patchRecord } from './HubListKit'
import PageGuide from '@/components/PageGuide'
import HubPartySheet, { type Party } from './HubPartySheet'
import HubVendorProfile from './HubVendorProfile'
import HubCustomerProfile from './HubCustomerProfile'

// Customers and Vendors on the shared list engine (a row per person or business).
type Cust = { id: number; display_name: string | null; company_name: string | null; email: string | null; phone: string | null; location: string | null; status: string | null; whatsapp_group_added: boolean | null; last_visited: string | null
  receipt_count: number; receipt_total: string | number; receipt_balance: string | number; invoice_outstanding: string | number; is_internal?: boolean | null }
type Vend = { id: number; display_name: string | null; company_name: string | null; email: string | null; phone: string | null; location: string | null; status: string | null; is_internal?: boolean | null
  bill_count: number; bill_total: string | number; outstanding: string | number; payment_count: number; amount_paid: string | number }
type CRow = { id: number; name: string; phone: string; email: string; location: string; wa: boolean; last: string; visits: number; spent: number; owes: number; noPhone: boolean; noLoc: boolean; noEmail: boolean; noWa: boolean }
type VRow = { id: number; name: string; phone: string; email: string; location: string; bills: number; bought: number; paid: number; owed: number; noPhone: boolean; noLoc: boolean }
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const flag = (on: boolean) => (on ? <span className="font-bold text-red-600">⚠</span> : dash)
const daysSince = (iso: string) => (iso ? Math.floor((Date.now() - new Date(iso.slice(0, 10) + 'T00:00:00Z').getTime()) / 86400000) : null)

const goPage = (page: string) => window.dispatchEvent(new CustomEvent('goto-page', { detail: { page } }))
const CCOLS: Record<string, EngineCol<CRow>> = {
  spent: { from: { page: 'Sales Log', go: () => goPage('sales') }, label: 'Spent', w: 70, tip: 'Everything they have bought', render: r => <span className="font-semibold text-blue-700">{c0(r.spent)}</span>, sort: r => r.spent },
  visits: { from: { page: 'Sales Log', go: () => goPage('sales') }, label: 'Visits', w: 50, tip: 'Number of receipts', render: r => <span className="text-gray-700">{r.visits}</span>, sort: r => r.visits },
  last: { label: 'Last', w: 56, tip: 'Last visit', render: r => (r.last ? <span className="text-gray-700">{dShort(r.last)}</span> : dash), sort: r => r.last || null },
  owes: { label: 'Owes', w: 62, tip: 'What they still owe', render: r => (r.owes > 0.5 ? <span className="font-bold text-red-600">{c0(r.owes)}</span> : dash), sort: r => r.owes },
  phone: { label: 'Phone', w: 118, tip: 'Phone number. Missing: type it here', render: r => (r.phone ? <span className="text-gray-700">{r.phone}</span> : <InlineField kind="tel" placeholder="add phone" save={v => patchRecord(`/api/customers/${r.id}`, { phone: v }, ['/api/customers'])} />) },
  location: { label: 'Location', w: 110, tip: 'Where they are. Missing: type it here', render: r => (r.location ? <span className="block truncate text-gray-700">{r.location}</span> : <InlineField placeholder="add place" save={v => patchRecord(`/api/customers/${r.id}`, { location: v }, ['/api/customers'])} />) },
  email: { label: 'Email', w: 130, tip: 'Email address. Missing: type it here', render: r => (r.email ? <span className="block truncate text-gray-700">{r.email}</span> : <InlineField kind="email" placeholder="add email" save={v => patchRecord(`/api/customers/${r.id}`, { email: v }, ['/api/customers'])} />) },
  wa: { label: 'WhatsApp', w: 78, tip: 'Added to the WhatsApp group. Not yet: tick it here once you add them', render: r => (r.wa ? <span className="font-bold text-green-700">✓</span> : <InlineField kind="button" label="Added ✓" save={() => patchRecord(`/api/customers/${r.id}`, { whatsapp_group_added: true }, ['/api/customers'])} />) },
  nophone: { label: 'Phone', w: 50, tip: 'Fix task: no phone', render: r => flag(r.noPhone) },
  noloc: { label: 'Location', w: 56, tip: 'Fix task: no location', render: r => flag(r.noLoc) },
  noemail: { label: 'Email', w: 48, tip: 'Fix task: no email', render: r => flag(r.noEmail) },
  nowa: { label: 'WhatsApp', w: 62, tip: 'Fix task: not in the WhatsApp group', render: r => flag(r.noWa) },
}
const CPAGES: EnginePage[] = [
  { title: 'What did they buy?', line: 'Biggest customers first: tap a heading to sort.', keys: ['spent', 'visits', 'last', 'owes'], how: [how('Spent', 'Everything they have bought.'), how('Visits', 'How many receipts.'), how('Last', 'Their last visit.'), how('Owes', 'What they still owe. Red means a balance.')] },
  { title: 'Who are they?', line: 'Red "none" means a detail is missing: tap the customer and add it.', keys: ['phone', 'location', 'email', 'wa'], how: [how('Phone, Location, Email', 'How we reach them.'), how('WhatsApp', 'Whether they are in the group.')] },
  { title: "What's missing?", line: 'Tap a customer with a ⚠ and fill in the detail.', keys: ['nophone', 'noloc', 'noemail', 'nowa'], how: [how('Phone, Location, Email', 'The detail is missing.'), how('WhatsApp', 'Not yet added to the WhatsApp group.')] },
]
const CCHIPS: EngineChip<CRow>[] = [
  { key: 'nophone', kind: 'flag', label: 'No phone', test: r => r.noPhone, sort: { key: 'spent', dir: -1 }, fix: fix('Customers with no phone', 'Biggest first. Tap one and add the phone number.', ['spent', 'visits', 'phone']) },
  { key: 'noloc', kind: 'flag', label: 'No location', test: r => r.noLoc, sort: { key: 'spent', dir: -1 }, fix: fix('Customers with no location', 'Tap one and add where they are.', ['spent', 'visits', 'location']) },
  { key: 'noemail', kind: 'flag', label: 'No email', test: r => r.noEmail, sort: { key: 'spent', dir: -1 }, fix: fix('Customers with no email', 'Tap one and add their email.', ['spent', 'visits', 'email']) },
  { key: 'nowa', kind: 'flag', label: 'No WhatsApp', test: r => r.noWa, sort: { key: 'spent', dir: -1 }, fix: fix('Not in the WhatsApp group', 'Add them to the group, then tick it.', ['spent', 'phone', 'wa']) },
  { key: 'owes', kind: 'info', label: 'Owes', test: r => r.owes > 0.5, sort: { key: 'owes', dir: -1 }, fix: fix('Customers who owe', 'Largest balance first.', ['owes', 'spent', 'last']) },
  { key: 'top', kind: 'info', label: 'Top 20', test: r => r.spent >= TOP20, sort: { key: 'spent', dir: -1 }, fix: fix('Top customers', 'Your 20 biggest customers.', ['spent', 'visits', 'last']) },
  { key: 'quiet', kind: 'info', label: 'Quiet 90d', test: r => r.spent > 0 && (daysSince(r.last) ?? 9999) > 90, sort: { key: 'spent', dir: -1 }, fix: fix('Customers who went quiet', 'Bought before, not seen for 90 days. Biggest first.', ['spent', 'last', 'phone']) },
]
let TOP20 = 0

export function HubCustomersList({ onClassic }: { onClassic: (search?: string) => void }) {
  const { data, loading, reload } = useJson<Cust[]>('/api/customers', [])
  const [sel, setSel] = useState<CRow | null>(null)
  const rows: CRow[] = useMemo(() => {
    const r = (Array.isArray(data) ? data : []).filter(c => !c.is_internal).map(c => ({
      id: c.id, name: c.display_name || c.company_name || `Customer ${c.id}`, phone: c.phone ?? '', email: c.email ?? '', location: c.location ?? '', wa: !!c.whatsapp_group_added, last: c.last_visited ?? '',
      visits: Number(c.receipt_count ?? 0), spent: Number(c.receipt_total ?? 0), owes: Number(c.receipt_balance ?? 0) + Number(c.invoice_outstanding ?? 0),
      noPhone: !c.phone, noLoc: !c.location, noEmail: !c.email, noWa: !c.whatsapp_group_added,
    }))
    const spent = r.map(x => x.spent).sort((a, b) => b - a)
    TOP20 = spent[19] ?? spent[spent.length - 1] ?? 0
    return r.sort((a, b) => b.spent - a.spent)
  }, [data])
  return (
    <>
      <ListEngine<CRow> sidePage={{ label: 'Analytics', render: () => <PageAnalytics page="customers" /> }} lawsArea="customers" searchText={r => `${r.name} ${r.phone} ${r.email} ${r.location}`} titleExtra={<PageGuide page="customers" />} persistKey="customers" rows={rows} rowKey={r => String(r.id)} leftHeader="Customer" leftWidth={150} leftSort={r => r.name.toLowerCase()}
        leftCell={r => <span className="min-w-0 truncate pl-2 pr-1 font-semibold text-blue-700">{r.name}</span>} cols={CCOLS} pages={CPAGES} chips={CCHIPS}
        onRowClick={r => setSel(r)} edgeClass={r => (r.owes > 0.5 ? 'border-l-red-400' : r.noPhone ? 'border-l-orange-400' : 'border-l-transparent')} emptyText={loading ? 'Loading…' : 'No customers match.'} />
      {sel && <HubCustomerProfile key={sel.id} customerId={sel.id} onChanged={reload} onClose={() => setSel(null)} />}
    </>
  )
}

const VCOLS: Record<string, EngineCol<VRow>> = {
  bought: { from: { page: 'Bills', go: () => goPage('bills') }, label: 'Bought', w: 70, tip: 'Everything bought from them', render: r => <span className="font-semibold text-blue-700">{c0(r.bought)}</span>, sort: r => r.bought },
  bills: { from: { page: 'Bills', go: () => goPage('bills') }, label: 'Bills', w: 48, tip: 'Number of bills', render: r => <span className="text-gray-700">{r.bills}</span>, sort: r => r.bills },
  paid: { label: 'Paid', w: 66, tip: 'Paid so far', render: r => <span className="text-gray-700">{c0(r.paid)}</span>, sort: r => r.paid },
  owed: { label: 'We owe', w: 66, tip: 'What we still owe them', render: r => (r.owed > 0.5 ? <span className="font-bold text-red-600">{c0(r.owed)}</span> : dash), sort: r => r.owed },
  phone: { label: 'Phone', w: 118, tip: 'Phone number. Missing: type it here', render: r => (r.phone ? <span className="text-gray-700">{r.phone}</span> : <InlineField kind="tel" placeholder="add phone" save={v => patchRecord(`/api/vendors/${r.id}`, { phone: v }, ['/api/vendors'])} />) },
  location: { label: 'Location', w: 110, tip: 'Where they are. Missing: type it here', render: r => (r.location ? <span className="block truncate text-gray-700">{r.location}</span> : <InlineField placeholder="add place" save={v => patchRecord(`/api/vendors/${r.id}`, { location: v }, ['/api/vendors'])} />) },
  email: { label: 'Email', w: 110, tip: 'Email address', render: r => (r.email ? <span className="block truncate text-gray-700">{r.email}</span> : dash) },
  nophone: { label: 'Phone', w: 52, tip: 'Fix task: no phone', render: r => flag(r.noPhone) },
  noloc: { label: 'Location', w: 58, tip: 'Fix task: no location', render: r => flag(r.noLoc) },
}
const VPAGES: EnginePage[] = [
  { title: 'What did we buy?', line: 'Biggest suppliers first: tap a heading to sort.', keys: ['bought', 'bills', 'paid', 'owed'], how: [how('Bought', 'Everything bought from them.'), how('Bills', 'How many bills.'), how('Paid', 'What we have paid.'), how('We owe', 'What we still owe. Red means a balance.')] },
  { title: 'How do we reach them?', line: 'Red "none" means a detail is missing: tap the vendor and add it.', keys: ['phone', 'location', 'email'], how: [how('Phone, Location', 'Required for every vendor.'), how('Email', 'Optional.')] },
  { title: "What's missing?", line: 'Tap a vendor with a ⚠ and fill in the detail.', keys: ['nophone', 'noloc'], how: [how('Phone', 'No phone number.'), how('Location', 'No location.')] },
]
const VCHIPS: EngineChip<VRow>[] = [
  { key: 'nophone', kind: 'flag', label: 'No phone', test: r => r.noPhone, sort: { key: 'bought', dir: -1 }, fix: fix('Vendors with no phone', 'Biggest first. Tap one and add the phone.', ['bought', 'bills', 'phone']) },
  { key: 'noloc', kind: 'flag', label: 'No location', test: r => r.noLoc, sort: { key: 'bought', dir: -1 }, fix: fix('Vendors with no location', 'Tap one and add where they are.', ['bought', 'bills', 'location']) },
  { key: 'owed', kind: 'info', label: 'We owe', test: r => r.owed > 0.5, sort: { key: 'owed', dir: -1 }, fix: fix('Vendors we owe', 'Largest balance first.', ['owed', 'bought', 'paid']) },
  { key: 'big', kind: 'info', label: 'Big', test: r => r.bought >= 5000, sort: { key: 'bought', dir: -1 }, fix: fix('Big suppliers', 'Vendors we bought ₵5,000 or more from.', ['bought', 'bills', 'paid']) },
]
export function HubVendorsList({ onClassic }: { onClassic: (search?: string) => void }) {
  const { data, loading, reload } = useJson<Vend[]>('/api/vendors', [])
  const [sel, setSel] = useState<VRow | null>(null)
  const [adding, setAdding] = useState(false)
  const rows: VRow[] = useMemo(() => (Array.isArray(data) ? data : []).filter(v => !v.is_internal).map(v => ({
    id: v.id, name: v.display_name || v.company_name || `Vendor ${v.id}`, phone: v.phone ?? '', email: v.email ?? '', location: v.location ?? '',
    bills: Number(v.bill_count ?? 0), bought: Number(v.bill_total ?? 0), paid: Number(v.amount_paid ?? 0), owed: Number(v.outstanding ?? 0), noPhone: !v.phone, noLoc: !v.location,
  })).sort((a, b) => b.bought - a.bought), [data])
  return (
    <>
      <ListEngine<VRow> sidePage={{ label: 'Analytics', render: () => <PageAnalytics page="vendors" /> }} lawsArea="vendors" searchText={r => `${r.name} ${r.phone} ${r.email} ${r.location}`} titleExtra={<><PageGuide page="vendors" /><button type="button" onClick={() => setAdding(true)} className="shrink-0 rounded bg-blue-600 px-2 py-0.5 text-[12px] font-bold text-white">＋ Vendor</button></>} persistKey="vendors" rows={rows} rowKey={r => String(r.id)} leftHeader="Vendor" leftWidth={150} leftSort={r => r.name.toLowerCase()}
        leftCell={r => <span className="min-w-0 truncate pl-2 pr-1 font-semibold text-blue-700">{r.name}</span>} cols={VCOLS} pages={VPAGES} chips={VCHIPS}
        onRowClick={r => setSel(r)} edgeClass={r => (r.owed > 0.5 ? 'border-l-red-400' : r.noPhone || r.noLoc ? 'border-l-orange-400' : 'border-l-transparent')} emptyText={loading ? 'Loading…' : 'No vendors match.'} />
      {sel && <HubVendorProfile key={sel.id} vendorId={sel.id} onChanged={reload} onClose={() => setSel(null)} />}
      {adding && <HubPartySheet kind="vendor" rec={null} onChanged={reload} onClose={() => setAdding(false)} />}
    </>
  )
}
