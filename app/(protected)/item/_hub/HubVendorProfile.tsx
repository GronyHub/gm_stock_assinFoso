'use client'
import { useMemo, useState } from 'react'
import { c0, c2, dShort, useJson } from './HubListKit'
import HubPartySheet, { type Party } from './HubPartySheet'

// A vendor's own page: everything about them in tabs. Overview (who they are and the totals), Goods (what was bought from them and at what prices), Orders, Bills, Payments, Expenses.
type Vendor = Party & { status?: string | null; payment_terms_label?: string | null; opening_balance?: string | number | null }
type Bill = { id: number; bill_number: string | null; bill_date: string; status: string | null; total: number; balance: number | null; entered_by: string | null; lines: number }
type Good = { item: string; item_id: number | null; bills: number; qty: number; spent: number; min_price: number | null; max_price: number | null; first_date: string; last_date: string; last_price: number | null }
type Order = { id: number; po_number: string | null; order_date: string | null; expected_date: string | null; status: string | null; notes: string | null; created_by: string | null; lines: { item: string; ordered: number; received: number; price: number }[] }
type Pay = { id: number; payment_date: string; payment_number: string | null; amount: number; mode: string | null; paid_through: string | null; reference_number: string | null; bill_number: string | null; payment_status: string | null; description: string | null }
type Exp = { id: number; expense_date: string; expense_account: string | null; description: string | null; amount: number | null }
type Profile = { forbidden?: boolean; vendor: Vendor; bills: Bill[]; goods: Good[]; orders: Order[]; payments: Pay[]; expenses: Exp[] }

const TABS = [['overview', 'Overview'], ['goods', 'Goods'], ['orders', 'Orders'], ['bills', 'Bills'], ['pay', 'Payments'], ['exp', 'Expenses']] as const
const th = 'whitespace-nowrap border-b border-gray-200 bg-gray-50 px-2 py-1.5 text-left text-[11px] font-bold uppercase tracking-wide text-gray-500'
const td = 'whitespace-nowrap border-b border-gray-100 px-2 py-1.5 text-[12px] text-gray-800'
const num = 'text-right tabular-nums'

function Table({ head, rows, empty }: { head: { label: string; right?: boolean }[]; rows: React.ReactNode[][]; empty: string }) {
  if (rows.length === 0) return <p className="p-4 text-center text-[13px] text-gray-500">{empty}</p>
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full border-collapse">
        <thead className="sticky top-0"><tr>{head.map((h, i) => <th key={i} className={`${th} ${h.right ? 'text-right' : ''}`}>{h.label}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className={i % 2 ? 'bg-slate-50' : 'bg-white'}>{r.map((c, j) => <td key={j} className={`${td} ${head[j]?.right ? num : ''}`}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

export default function HubVendorProfile({ vendorId, onChanged, onClose }: { vendorId: number; onChanged: () => void; onClose: () => void }) {
  const { data, loading, reload } = useJson<Profile>(`/api/vendors/${vendorId}/profile`, null as never)
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('overview')
  const [edit, setEdit] = useState(false)
  const [openPo, setOpenPo] = useState<number | null>(null)
  const p = data && !('forbidden' in data && data.forbidden) && data.vendor ? data : null
  const t = useMemo(() => {
    if (!p) return null
    const bought = p.bills.reduce((s, b) => s + b.total, 0), paid = p.payments.reduce((s, x) => s + x.amount, 0)
    const owe = p.bills.reduce((s, b) => s + (b.balance ?? 0), 0)
    const open = p.orders.filter(o => !/cancel|receiv|complete|closed/i.test(o.status ?? '') && !(o.lines.length > 0 && o.lines.every(l => Number(l.received) >= Number(l.ordered))))
    return { bought, paid, owe, open: open.length, last: p.bills[0]?.bill_date ?? null }
  }, [p])
  const v = p?.vendor
  return (
    <div className="fixed inset-0 z-[85] flex flex-col bg-white">
      <div className="flex shrink-0 items-center gap-2 border-b border-gray-200 px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button type="button" onClick={onClose} aria-label="Back" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-2xl text-gray-700 hover:bg-gray-100">←</button>
        <div className="min-w-0 flex-1"><p className="truncate text-[17px] font-bold text-[#14213D]">{v?.display_name ?? 'Vendor'}</p>{v?.company_name && v.company_name !== v.display_name && <p className="truncate text-[12px] text-gray-500">{v.company_name}</p>}</div>
        {v && <button type="button" onClick={() => setEdit(true)} className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm font-semibold text-gray-700">✎ Edit</button>}
      </div>
      <div className="flex shrink-0 overflow-x-auto border-b border-gray-200 bg-white">
        {TABS.map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={`shrink-0 whitespace-nowrap border-b-2 px-4 py-2 text-[14px] font-semibold ${tab === k ? 'border-blue-600 text-blue-700' : 'border-transparent text-gray-500'}`}>{l}{p && k === 'orders' ? ` ${p.orders.length}` : p && k === 'bills' ? ` ${p.bills.length}` : p && k === 'goods' ? ` ${p.goods.length}` : p && k === 'pay' ? ` ${p.payments.length}` : p && k === 'exp' ? ` ${p.expenses.length}` : ''}</button>)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-white pb-24">
        {loading && !p && <p className="p-6 text-center text-sm text-gray-400">Loading…</p>}
        {!loading && !p && <p className="p-6 text-center text-sm text-gray-500">Nothing to show. Vendor pages with money are for the owner and Joe.</p>}
        {p && t && tab === 'overview' && (
          <div className="space-y-3 p-3">
            <div className="grid grid-cols-2 gap-2">
              {[['Bought', c0(t.bought), 'text-blue-700'], ['Paid', c0(t.paid), 'text-green-700'], ['We owe', t.owe > 0.5 ? c0(t.owe) : '—', t.owe > 0.5 ? 'text-red-600' : 'text-gray-400'], ['Open orders', String(t.open), 'text-gray-900']].map(([k, val, cls]) => (
                <div key={k} className="rounded-xl border border-gray-200 bg-gray-50 p-3"><p className="text-[11px] font-bold uppercase text-gray-500">{k}</p><p className={`text-[20px] font-extrabold ${cls}`}>{val}</p></div>))}
            </div>
            <div className="rounded-xl border border-gray-200">
              {[['Phone', v?.phone], ['Email', v?.email], ['Location', v?.location], ['Company', v?.company_name], ['Status', v?.status], ['Payment terms', v?.payment_terms_label], ['Opening balance', v?.opening_balance != null && Number(v.opening_balance) !== 0 ? c2(Number(v.opening_balance)) : null], ['Last bill', t.last ? dShort(t.last) : null], ['Bills / orders', `${p.bills.length} / ${p.orders.length}`], ['Notes', v?.notes]].map(([k, val]) => (
                <div key={String(k)} className="flex gap-3 border-b border-gray-100 px-3 py-2 last:border-b-0"><span className="w-28 shrink-0 text-[12px] font-bold uppercase text-gray-500">{k}</span><span className={`min-w-0 break-words text-[14px] ${val ? 'text-gray-900' : 'font-bold text-red-600'}`}>{val || 'none'}</span></div>))}
            </div>
            {p.goods.length > 0 && <div><p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-gray-500">Most bought from them</p><div className="rounded-xl border border-gray-200">{p.goods.slice(0, 5).map(g => <div key={g.item} className="flex items-center justify-between gap-2 border-b border-gray-100 px-3 py-1.5 last:border-b-0 text-[13px]"><span className="min-w-0 truncate text-gray-900">{g.item}</span><span className="shrink-0 font-semibold text-blue-700">{c0(g.spent)}</span></div>)}</div></div>}
          </div>)}
        {p && tab === 'goods' && <Table empty="Nothing bought from this vendor yet." head={[{ label: 'Item' }, { label: 'Qty', right: true }, { label: 'Spent', right: true }, { label: 'Last price', right: true }, { label: 'Lowest', right: true }, { label: 'Highest', right: true }, { label: 'Bills', right: true }, { label: 'First' }, { label: 'Last' }]}
          rows={p.goods.map(g => [<span key="i" className="font-semibold text-blue-700">{g.item}</span>, g.qty, c2(g.spent), g.last_price != null ? c2(g.last_price) : '—', g.min_price != null ? c2(g.min_price) : '—', g.max_price != null ? c2(g.max_price) : '—', g.bills, dShort(g.first_date), dShort(g.last_date)])} />}
        {p && tab === 'orders' && (p.orders.length === 0 ? <p className="p-4 text-center text-[13px] text-gray-500">No purchase orders to this vendor.</p> : (
          <div>{p.orders.map(o => {
            const value = o.lines.reduce((s, l) => s + Number(l.ordered) * Number(l.price), 0), open = openPo === o.id
            return (
              <div key={o.id} className="border-b border-gray-200">
                <button type="button" onClick={() => setOpenPo(open ? null : o.id)} className="flex w-full items-center gap-2 bg-sky-50 px-3 py-2 text-left">
                  <span className="text-[12px] text-gray-500">{open ? '▾' : '▸'}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-bold text-gray-900">{o.po_number ?? `Order ${o.id}`} · {o.order_date ? dShort(o.order_date) : '—'}</span><span className="block text-[11px] text-gray-500">{o.status ?? '—'}{o.expected_date ? ` · expected ${dShort(o.expected_date)}` : ''}{o.created_by ? ` · by ${o.created_by}` : ''}</span></span>
                  <span className="shrink-0 text-[13px] font-semibold text-blue-700">{c0(value)}</span>
                </button>
                {open && <Table empty="No items." head={[{ label: 'Item' }, { label: 'Ordered', right: true }, { label: 'Got', right: true }, { label: 'Price', right: true }, { label: 'Value', right: true }]} rows={o.lines.map(l => [l.item, Number(l.ordered), Number(l.received), c2(Number(l.price)), c2(Number(l.ordered) * Number(l.price))])} />}
              </div>)
          })}</div>))}
        {p && tab === 'bills' && <Table empty="No bills from this vendor." head={[{ label: 'Date' }, { label: 'Bill' }, { label: 'Total', right: true }, { label: 'Owing', right: true }, { label: 'Lines', right: true }, { label: 'Status' }, { label: 'By' }]}
          rows={p.bills.map(b => [dShort(b.bill_date), b.bill_number ?? `#${b.id}`, c2(b.total), (b.balance ?? 0) > 0.005 ? <span key="o" className="font-bold text-red-600">{c2(b.balance ?? 0)}</span> : '—', b.lines, b.status ?? '—', b.entered_by ?? '—'])} />}
        {p && tab === 'pay' && <Table empty="No payments recorded to this vendor." head={[{ label: 'Date' }, { label: 'Amount', right: true }, { label: 'How' }, { label: 'For bill' }, { label: 'Reference' }, { label: 'Status' }]}
          rows={p.payments.map(x => [dShort(x.payment_date), c2(x.amount), [x.mode, x.paid_through].filter(Boolean).join(' · ') || '—', x.bill_number ?? '—', x.reference_number ?? x.payment_number ?? '—', x.payment_status ?? '—'])} />}
        {p && tab === 'exp' && <Table empty="No expenses recorded against this vendor." head={[{ label: 'Date' }, { label: 'Account' }, { label: 'What' }, { label: 'Amount', right: true }]}
          rows={p.expenses.map(e => [dShort(e.expense_date), e.expense_account ?? '—', e.description ?? '—', e.amount != null ? c2(e.amount) : 'hidden'])} />}
      </div>
      {edit && v && <HubPartySheet key={v.id} kind="vendor" rec={v} onChanged={() => { reload(); onChanged() }} onClose={() => setEdit(false)} />}
    </div>
  )
}
