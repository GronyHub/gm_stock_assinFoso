'use client'
import { useMemo, useState } from 'react'
import { c0, c2, dShort, useJson } from './HubListKit'
import HubPartySheet, { type Party } from './HubPartySheet'

// A customer's own page: everything about them in tabs. Overview (who they are and the totals), Goods (what they bought and at what prices), Receipts (each with its items), Jobs they left.
type Cust = Party & { customer_id_code?: string | null; status?: string | null; payment_terms_label?: string | null; opening_balance?: string | number | null; credit_limit?: string | number | null; created_at?: string | null; added_by?: string | null }
type Rcpt = { id: number; invoice_number: string; invoice_date: string; status: string | null; total: number; balance: number | null; sent: boolean; lines: { item: string; qty: number | string; price: number | string | null; total: number | string | null }[] }
type Good = { item: string; receipts: number; qty: number; spent: number; min_price: number | null; max_price: number | null; first_date: string; last_date: string; last_price: number | null }
type Job = { id: number; job: string; left_on: string | null; due_on: string | null; status: string | null; total: number; done_at: string | null; created_by: string | null; note: string | null; paid: number }
type DayR = { id: number; receipt_number: string | null; receipt_date: string; total: number; balance: number | null; payment_mode: string | null }
type Profile = { customer: Cust; receipts: Rcpt[]; goods: Good[]; jobs: Job[]; dayReceipts: DayR[] }

const TABS = [['overview', 'Overview'], ['goods', 'Goods'], ['receipts', 'Receipts'], ['jobs', 'Jobs']] as const
const th = 'whitespace-nowrap border-b border-gray-200 bg-gray-50 px-2 py-1.5 text-left text-[11px] font-bold uppercase tracking-wide text-gray-500'
const td = 'whitespace-nowrap border-b border-gray-100 px-2 py-1.5 text-[12px] text-gray-800'

function Table({ head, rows, empty }: { head: { label: string; right?: boolean }[]; rows: React.ReactNode[][]; empty: string }) {
  if (rows.length === 0) return <p className="p-4 text-center text-[13px] text-gray-500">{empty}</p>
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full border-collapse">
        <thead className="sticky top-0"><tr>{head.map((h, i) => <th key={i} className={`${th} ${h.right ? 'text-right' : ''}`}>{h.label}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className={i % 2 ? 'bg-slate-50' : 'bg-white'}>{r.map((c, j) => <td key={j} className={`${td} ${head[j]?.right ? 'text-right tabular-nums' : ''}`}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

export default function HubCustomerProfile({ customerId, onChanged, onClose }: { customerId: number; onChanged: () => void; onClose: () => void }) {
  const { data, loading, reload } = useJson<Profile>(`/api/customers/${customerId}/profile`, null as never)
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('overview')
  const [edit, setEdit] = useState(false)
  const [openR, setOpenR] = useState<number | null>(null)
  const p = data && data.customer ? data : null
  const t = useMemo(() => {
    if (!p) return null
    const spent = p.receipts.reduce((s, r) => s + r.total, 0)
    const owes = p.receipts.reduce((s, r) => s + (r.balance ?? 0), 0) + p.dayReceipts.reduce((s, r) => s + (r.balance ?? 0), 0)
    const openJobs = p.jobs.filter(j => j.status !== 'done').length
    return { spent, owes, openJobs, last: p.receipts[0]?.invoice_date ?? p.customer.last_visited ?? null }
  }, [p])
  const c = p?.customer
  return (
    <div className="fixed inset-0 z-[85] flex flex-col bg-white">
      <div className="flex shrink-0 items-center gap-2 border-b border-gray-200 px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onClose} aria-label="Back" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-2xl text-gray-700 hover:bg-gray-100">←</button>
        <div className="min-w-0 flex-1"><p className="truncate text-[17px] font-bold text-[#14213D]">{c?.display_name ?? 'Customer'}</p><p className="truncate text-[12px] text-gray-500">{[c?.customer_id_code, c?.company_name && c.company_name !== c.display_name ? c.company_name : null].filter(Boolean).join(' · ')}</p></div>
        {c && <button type="button" onClick={() => setEdit(true)} className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700">✎ Edit</button>}
      </div>
      <div className="flex shrink-0 overflow-x-auto border-b border-gray-200 bg-white">
        {TABS.map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`shrink-0 whitespace-nowrap border-b-2 px-4 py-2 text-[14px] font-semibold ${tab === k ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500'}`}>{l}{p && k === 'goods' ? ` ${p.goods.length}` : p && k === 'receipts' ? ` ${p.receipts.length}` : p && k === 'jobs' ? ` ${p.jobs.length}` : ''}</button>)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-white pb-24">
        {loading && !p && <p className="p-6 text-center text-sm text-gray-400">Loading…</p>}
        {!loading && !p && <p className="p-6 text-center text-sm text-gray-500">Could not load this customer.</p>}
        {p && t && tab === 'overview' && (
          <div className="space-y-3 p-3">
            <div className="grid grid-cols-2 gap-2">
              {[['Spent', c0(t.spent), 'text-blue-700'], ['Receipts', String(p.receipts.length), 'text-gray-900'], ['Owes', t.owes > 0.5 ? c0(t.owes) : '—', t.owes > 0.5 ? 'text-red-600' : 'text-gray-400'], ['Open jobs', String(t.openJobs), 'text-gray-900']].map(([k, val, cls]) => (
                <div key={k} className="rounded-xl border border-gray-200 bg-gray-50 p-3"><p className="text-[11px] font-bold uppercase text-gray-500">{k}</p><p className={`text-[20px] font-extrabold ${cls}`}>{val}</p></div>))}
            </div>
            <div className="rounded-xl border border-gray-200">
              {[['Phone', c?.phone], ['Email', c?.email], ['Location', c?.location], ['Company', c?.company_name], ['Buys', c?.service_goods], ['WhatsApp group', c?.whatsapp_group_added ? 'Added' : 'Not yet'], ['Last visit', t.last ? dShort(t.last) : null], ['Customer since', c?.created_at ? dShort(c.created_at) : null], ['Added by', c?.added_by], ['Notes', c?.notes]].map(([k, val]) => (
                <div key={String(k)} className="flex gap-3 border-b border-gray-100 px-3 py-2 last:border-b-0"><span className="w-28 shrink-0 text-[12px] font-bold uppercase text-gray-500">{k}</span><span className={`min-w-0 break-words text-[14px] ${val ? 'text-gray-900' : 'font-bold text-red-600'}`}>{val || 'none'}</span></div>))}
            </div>
            {p.goods.length > 0 && <div><p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">Buys most</p><div className="rounded-xl border border-gray-200">{p.goods.slice(0, 5).map(g => <div key={g.item} className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-1.5 last:border-b-0 text-[13px]"><span className="min-w-0 truncate text-gray-900">{g.item}</span><span className="shrink-0 font-semibold text-blue-700">{c0(g.spent)}</span></div>)}</div></div>}
          </div>)}
        {p && tab === 'goods' && <Table empty="No receipts with items for this customer yet." head={[{ label: 'Item' }, { label: 'Qty', right: true }, { label: 'Spent', right: true }, { label: 'Last price', right: true }, { label: 'Lowest', right: true }, { label: 'Highest', right: true }, { label: 'Receipts', right: true }, { label: 'First' }, { label: 'Last' }]}
          rows={p.goods.map(g => [<span key="i" className="font-semibold text-blue-700">{g.item}</span>, g.qty, c2(g.spent), g.last_price != null ? c2(g.last_price) : '—', g.min_price != null ? c2(g.min_price) : '—', g.max_price != null ? c2(g.max_price) : '—', g.receipts, dShort(g.first_date), dShort(g.last_date)])} />}
        {p && tab === 'receipts' && (p.receipts.length === 0 ? <p className="p-4 text-center text-[13px] text-gray-500">No receipts for this customer yet.</p> : (
          <div>{p.receipts.map(r => { const open = openR === r.id; return (
            <div key={r.id} className="border-b border-gray-200">
              <button type="button" onClick={() => setOpenR(open ? null : r.id)} className="flex w-full items-center gap-2 bg-sky-50 px-3 py-2 text-left">
                <span className="text-[12px] text-gray-500">{open ? '▾' : '▸'}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-bold text-gray-900">{r.invoice_number} · {dShort(r.invoice_date)}</span><span className="block text-[11px] text-gray-500">{r.status ?? '—'}{r.sent ? ' · sent on WhatsApp' : ''}{(r.balance ?? 0) > 0.005 ? ` · owes ${c2(r.balance ?? 0)}` : ''}</span></span>
                <span className="shrink-0 text-[13px] font-semibold text-blue-700">{c0(r.total)}</span>
              </button>
              {open && <><Table empty="No items." head={[{ label: 'Item' }, { label: 'Qty', right: true }, { label: 'Price', right: true }, { label: 'Total', right: true }]} rows={r.lines.map(l => [l.item, Number(l.qty), l.price != null ? c2(Number(l.price)) : '—', l.total != null ? c2(Number(l.total)) : '—'])} />
                <div className="px-3 py-2"><a href={`/receipts/${r.id}/print`} target="_blank" rel="noopener noreferrer" className="rounded bg-blue-50 px-2 py-1 text-[12px] font-bold text-blue-700">View / print</a></div></>}
            </div>) })}</div>))}
        {p && tab === 'jobs' && <Table empty="This customer has left no jobs." head={[{ label: 'Left' }, { label: 'Job' }, { label: 'Promised' }, { label: 'Total', right: true }, { label: 'Paid', right: true }, { label: 'Status' }, { label: 'Collected' }]}
          rows={p.jobs.map(j => [j.left_on ? dShort(j.left_on) : '—', <span key="j" className="block max-w-[180px] truncate">{j.job}</span>, j.due_on ? dShort(j.due_on) : '—', c2(j.total), c2(j.paid), j.status ?? '—', j.done_at ? dShort(j.done_at) : '—'])} />}
      </div>
      {edit && c && <HubPartySheet key={c.id} kind="customer" rec={c} onChanged={() => { reload(); onChanged() }} onClose={() => setEdit(false)} />}
    </div>
  )
}
