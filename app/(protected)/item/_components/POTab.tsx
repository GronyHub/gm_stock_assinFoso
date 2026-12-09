'use client'
import { useState, useEffect, useMemo, Fragment } from 'react'
import { fmtShortUtc as fmtShort } from '@/lib/fmtDate'
import Link from 'next/link'
import { usePolling } from '@/lib/usePolling'
import { useColumnPrefs, ColumnsPickerButton, ResizableTh, type ColumnDef } from './columnPrefs'
import ItemDetailModal from './ItemDetailModal'
import { useIsPhone } from '@/lib/useIsPhone'

type POLine = {
  id: number
  item_id: number | null
  item_name: string
  qty_ordered: string
  qty_received: string
  unit_price: string
  check_status?: 'same' | 'different' | null
  check_qty?: string | null
}

type Disc = { id: number; item_name: string; expected: string; received: string; diff: string; reported: boolean; created_by: string | null; created_at: string }

type ReceiptLine = {
  bill_id: number
  item_id: number | null
  item_name: string
  quantity: string
  unit_price: string
  item_total: string
}

type Receipt = {
  id: number
  received_date: string
  received_by: string | null
  bill_id: number | null
  bill_number: string | null
  lines: ReceiptLine[]
}

type PO = {
  id: number
  po_number: string
  vendor_id: number | null
  vendor_name: string | null
  order_date: string
  expected_date: string | null
  status: 'draft' | 'sent' | 'cancelled'
  notes: string | null
  created_by: string | null
  created_at: string
  lines: POLine[]
}

type Vendor = { id: number; display_name: string }
type SearchItem = { id: number; name: string; group: string; counted_week?: boolean }
type EditLine = { id: number | null; itemId: number | null; itemName: string; qty: string; price: string }


function fmt(val: string | number | null) {
  if (val == null) return '—'
  const n = typeof val === 'number' ? val : parseFloat(val)
  return isNaN(n) ? '—' : n.toLocaleString('en-GH', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
}

// Receiving progress is derived from the lines, never stored, so it can
// never drift out of sync with what's actually been received (see the same
// logic server-side in lib/purchaseOrders.ts -- not imported here since
// that module also pulls in the Neon client, which has no place in a
// client bundle).
type ReceivingState = 'not_started' | 'partial' | 'complete'
function receivingState(lines: POLine[]): ReceivingState {
  if (lines.length === 0) return 'not_started'
  const allComplete = lines.every(l => parseFloat(l.qty_received) >= parseFloat(l.qty_ordered) - 0.001)
  if (allComplete) return 'complete'
  const anyStarted = lines.some(l => parseFloat(l.qty_received) > 0.001)
  return anyStarted ? 'partial' : 'not_started'
}

function StatusBadge({ status }: { status: PO['status'] }) {
  const cls = status === 'draft' ? 'bg-gray-100 text-gray-600'
    : status === 'sent' ? 'bg-blue-50 text-blue-600'
    : 'bg-red-50 text-red-500'
  return <span className={`text-[12px] font-bold px-1.5 py-0.5 rounded ${cls}`}>{status.toUpperCase()}</span>
}

function ProgressBadge({ lines }: { lines: POLine[] }) {
  const state = receivingState(lines)
  if (state === 'complete') return <span className="text-[12px] font-bold px-1.5 py-0.5 rounded bg-green-50 text-green-600">RECEIVED</span>
  // Sent to the vendor but never received against -- no bill has ever been
  // created for it, flagged rather than left blank so it isn't mistaken
  // for "nothing to report yet" (a draft, or a PO that just hasn't shipped).
  if (state === 'not_started') return <span className="text-[12px] font-bold px-1.5 py-0.5 rounded bg-red-50 text-red-600">NOT BILLED</span>
  const ordered = lines.reduce((s, l) => s + parseFloat(l.qty_ordered), 0)
  const received = lines.reduce((s, l) => s + parseFloat(l.qty_received), 0)
  return <span className="text-[12px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-600">{fmt(received)}/{fmt(ordered)}</span>
}

// Flagged set for the header count/filter below -- a sent PO (draft/
// cancelled excluded, same gating ProgressBadge's caller already applies)
// that has never had a single item received against it, i.e. never turned
// into a bill.
function isNotBilled(p: PO): boolean {
  return p.status === 'sent' && receivingState(p.lines) === 'not_started'
}

// A draft never got sent to the vendor at all -- worth flagging separately
// from "not billed" (which only applies to a PO that's actually been sent),
// since a draft sitting around usually means it was started and forgotten.
function isDraftPo(p: PO): boolean {
  return p.status === 'draft'
}

const inputCls = 'w-full bg-gray-100 border border-gray-200 rounded px-2 py-1 text-[12px] text-gray-900 outline-none focus:ring-1 focus:ring-blue-400'

// Date stays sticky/always-visible (first column); these two are the only
// ones the picker can hide/reorder/rename.
type ColKey = 'vendor' | 'status' | 'receipt'
const PO_COLUMNS: ColumnDef<ColKey>[] = [
  { key: 'vendor', label: 'VENDOR' },
  { key: 'status', label: 'STATUS' },
  { key: 'receipt', label: 'RECEIPT' },
]
const PO_COL_DEFAULTS: Record<string, number> = { date: 64, vendor: 90, status: 56, receipt: 70 }

type Props = { search: string; openId?: number; onClose?: () => void }   // openId: show just that order's full screen (the Orders list opens it from a row)

// One line's delivery tick: "Same" (all that is still due arrived), or "Different" with the number that did.
function CheckCell({ line, onSet }: { line: POLine; onSet: (status: 'same' | 'different' | null, qty?: number) => void }) {
  const remaining = Math.max(0, parseFloat(line.qty_ordered) - parseFloat(line.qty_received))
  const [val, setVal] = useState(line.check_qty != null ? String(parseFloat(line.check_qty)) : String(remaining))
  if (!line.check_status) {
    return (
      <div className="flex gap-1">
        <button type="button" onClick={() => onSet('same')} className="rounded bg-green-100 px-1.5 py-0.5 text-[12px] font-bold text-green-700">Same</button>
        <button type="button" onClick={() => onSet('different', remaining)} className="rounded bg-amber-100 px-1.5 py-0.5 text-[12px] font-bold text-amber-700">Different</button>
      </div>
    )
  }
  const got = line.check_status === 'same' ? remaining : Number(line.check_qty ?? 0)
  const diff = got - remaining
  return (
    <div className="space-y-0.5">
      {line.check_status === 'same'
        ? <p className="whitespace-nowrap text-[12px] font-bold text-green-700">✓ Same ({fmt(String(remaining))})</p>
        : (
          <div className="flex items-center gap-1">
            <input type="number" min={0} inputMode="decimal" value={val} onChange={e => setVal(e.target.value)}
              onBlur={() => { if (Number(val) !== got && val !== '') onSet('different', Number(val)) }}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }}
              className="w-14 rounded border border-amber-300 bg-white px-1 py-0.5 text-[12px]" aria-label="Number received" />
            <span className={`whitespace-nowrap text-[12px] font-bold ${diff === 0 ? 'text-green-700' : diff < 0 ? 'text-red-600' : 'text-amber-600'}`}>
              {diff === 0 ? 'same' : diff < 0 ? `short ${fmt(String(-diff))}` : `extra ${fmt(String(diff))}`}
            </span>
          </div>
        )}
      <button type="button" onClick={() => onSet(null)} className="text-[12px] font-semibold text-gray-400 underline">undo</button>
    </div>
  )
}

// The purchase orders on a phone: one card per order (date and number, vendor, status, receiving progress). Tapping a card opens its details.
function POCards({ pos, selectedId, onOpen }: { pos: PO[]; selectedId: number | null; onOpen: (p: PO) => void }) {
  return (
    <div className="space-y-2 p-2 pb-24">
      {pos.map(p => (
        <button key={p.id} type="button" onClick={() => onOpen(p)}
          className={`block w-full rounded-xl border bg-white px-3 py-2.5 text-left shadow-sm active:bg-gray-50 ${selectedId === p.id ? 'border-blue-500 ring-2 ring-blue-300' : 'border-gray-200'}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">{fmtShort(p.order_date)} · {p.po_number}</p>
              <p className="mt-0.5 text-[15px] font-semibold leading-snug text-gray-900">{p.vendor_name ?? 'Unknown vendor'}</p>
            </div>
            <StatusBadge status={p.status} />
          </div>
          {p.status !== 'draft' && p.status !== 'cancelled' && <div className="mt-1.5"><ProgressBadge lines={p.lines} /></div>}
        </button>
      ))}
    </div>
  )
}

export default function POTab({ search, openId, onClose }: Props) {
  const [pos, setPos] = useState<PO[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [detail, setDetail] = useState<(PO & { receipts: Receipt[]; discrepancies?: Disc[] }) | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [receiveOpen, setReceiveOpen] = useState(false)
  const [receiveDate, setReceiveDate] = useState(new Date().toISOString().slice(0, 10))
  const [receiveQtys, setReceiveQtys] = useState<Record<number, string>>({})
  const [receivePrices, setReceivePrices] = useState<Record<number, string>>({})
  const [receiveError, setReceiveError] = useState('')
  const [viewingItemId, setViewingItemId] = useState<number | null>(null)
  // Full edit (vendor/dates/notes/lines) -- offered for a draft, and also
  // for a sent PO as long as nothing's been received against it yet (see
  // the Edit button's own gate below, and PATCH's matching server-side
  // check). Reuses the same add-item-by-search pattern as the New PO form.
  const [editMode, setEditMode] = useState(false)
  const [vendors, setVendors] = useState<Vendor[]>([])
  const [editOrderDate, setEditOrderDate] = useState('')
  const [editExpectedDate, setEditExpectedDate] = useState('')
  const [editVendorId, setEditVendorId] = useState('')
  const [editVendorName, setEditVendorName] = useState('')
  const [editNotes, setEditNotes] = useState('')
  const [editLines, setEditLines] = useState<EditLine[]>([])
  const [editQuery, setEditQuery] = useState('')
  const [editResults, setEditResults] = useState<SearchItem[]>([])
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState('')
  const [notBilledOnly, setNotBilledOnly] = useState(false)
  const [draftOnly, setDraftOnly] = useState(false)
  const colPrefs = useColumnPrefs<ColKey>('poTable', PO_COLUMNS)
  const phone = useIsPhone()   // a phone gets cards and a full-screen detail sheet; a larger screen keeps the table

  // Retries and only replaces the list with a real array (see BillsTab).
  const [listLoadError, setListLoadError] = useState(false)
  async function loadList(retries = 0): Promise<void> {
    for (let i = 0; i <= retries; i++) {
      try {
        const r = await fetch('/api/purchase-orders')
        if (r.ok) {
          const d = await r.json()
          if (Array.isArray(d)) { setPos(d); setListLoadError(false); setLoading(false); return }
        }
      } catch {}
      if (i < retries) await new Promise(res => setTimeout(res, 1000 * (i + 1)))
    }
    setListLoadError(true)
    setLoading(false)
  }

  useEffect(() => { void loadList(3) }, [])
  usePolling(() => { void loadList() }, 600000, !receiveOpen && !editMode)

  useEffect(() => {
    fetch('/api/vendors').then(r => r.json()).then(d => setVendors(Array.isArray(d) ? d : [])).catch(() => {})
  }, [])

  useEffect(() => {
    if (editQuery.length < 2) { setEditResults([]); return }
    const t = setTimeout(async () => {
      const r = await fetch(`/api/items/search?q=${encodeURIComponent(editQuery)}`)
      setEditResults(await r.json())
    }, 250)
    return () => clearTimeout(t)
  }, [editQuery])

  function loadDetail(id: number) {
    setDetailLoading(true)
    fetch(`/api/purchase-orders/${id}`).then(r => r.json()).then(d => {
      setDetail(d)
      setDetailLoading(false)
    }).catch(() => setDetailLoading(false))
  }

  useEffect(() => { if (openId != null) { setSelectedId(openId); loadDetail(openId) } }, [openId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Row click expands/collapses the same PO's detail inline underneath it
  // (one at a time -- detail is fetched per-PO on demand, so there's no
  // point supporting several open together). Clicking an already-open row
  // closes it back up.
  function toggleRow(po: PO) {
    if (selectedId === po.id) {
      setSelectedId(null)
      setDetail(null)
      setEditMode(false)
      setReceiveOpen(false)
      setReceiveError('')
      return
    }
    setSelectedId(po.id)
    setReceiveOpen(false)
    setReceiveError('')
    setEditMode(false)
    loadDetail(po.id)
  }

  function startEdit() {
    if (!detail) return
    setEditOrderDate(detail.order_date.slice(0, 10))
    setEditExpectedDate(detail.expected_date?.slice(0, 10) ?? '')
    setEditVendorId(detail.vendor_id != null ? String(detail.vendor_id) : '')
    setEditVendorName(detail.vendor_id == null ? (detail.vendor_name ?? '') : '')
    setEditNotes(detail.notes ?? '')
    setEditLines(detail.lines.map(l => ({
      id: l.id, itemId: l.item_id, itemName: l.item_name,
      qty: l.qty_ordered, price: l.unit_price,
    })))
    setEditQuery('')
    setEditError('')
    setEditMode(true)
  }

  function addEditLine(item: SearchItem) {
    setEditLines(prev => [...prev, { id: null, itemId: item.id, itemName: item.name, qty: '1', price: '0' }])
    setEditQuery('')
    setEditResults([])
  }
  function removeEditLine(idx: number) {
    setEditLines(prev => prev.filter((_, i) => i !== idx))
  }
  function updateEditLine(idx: number, field: 'qty' | 'price', val: string) {
    setEditLines(prev => prev.map((l, i) => i === idx ? { ...l, [field]: val } : l))
  }
  const editTotal = editLines.reduce((s, l) => s + (parseFloat(l.qty) || 0) * (parseFloat(l.price) || 0), 0)

  async function saveEdit() {
    if (!detail) return
    if (editLines.length === 0) { setEditError('Add at least one item.'); return }
    setEditSaving(true)
    setEditError('')
    const res = await fetch(`/api/purchase-orders/${detail.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderDate: editOrderDate, expectedDate: editExpectedDate || null,
        vendorId: editVendorId ? Number(editVendorId) : null, vendorName: editVendorName || null,
        notes: editNotes || null,
        lines: editLines.map(l => ({ itemId: l.itemId, itemName: l.itemName, qty: Number(l.qty) || 0, price: Number(l.price) || 0 })),
      }),
    })
    const d = await res.json().catch(() => ({}))
    setEditSaving(false)
    if (res.ok) {
      setEditMode(false)
      loadDetail(detail.id)
      loadList()
    } else {
      setEditError(d.error || 'Could not save changes. Please try again.')
    }
  }

  const notBilledCount = useMemo(() => pos.filter(isNotBilled).length, [pos])
  const draftCount = useMemo(() => pos.filter(isDraftPo).length, [pos])

  const filtered = useMemo(() => {
    let list = pos
    if (notBilledOnly) list = list.filter(isNotBilled)
    if (draftOnly) list = list.filter(isDraftPo)
    if (!search) return list
    const q = search.toLowerCase()
    return list.filter(p =>
      (p.vendor_name ?? '').toLowerCase().includes(q) ||
      p.po_number.toLowerCase().includes(q) ||
      p.lines.some(l => l.item_name.toLowerCase().includes(q))
    )
  }, [pos, search, notBilledOnly, draftOnly])

  // Delivery check: tick a line "same as ordered" or "different" (with the number that really arrived),
  // line by line while counting. Nothing is received until Confirm receipt.
  const [confirmDate, setConfirmDate] = useState(new Date().toISOString().slice(0, 10))
  async function setCheck(lineId: number, status: 'same' | 'different' | null, qty?: number) {
    if (!detail) return
    const res = await fetch(`/api/purchase-orders/${detail.id}/lines/${lineId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, qty }),
    })
    if (res.ok) loadDetail(detail.id)
    else alert((await res.json().catch(() => ({}))).error ?? 'Could not save the check.')
  }
  async function confirmChecked() {
    if (!detail) return
    const open = detail.lines.filter(l => parseFloat(l.qty_received) < parseFloat(l.qty_ordered) - 0.001)
    const checked = open.filter(l => l.check_status)
    if (!checked.length) { alert('Tick at least one line first.'); return }
    const unchecked = open.length - checked.length
    if (unchecked > 0 && !confirm(`${unchecked} line${unchecked === 1 ? ' is' : 's are'} not checked yet and will stay "not received". Continue?`)) return
    setBusy(true)
    if (detail.status === 'draft') {
      const r0 = await fetch(`/api/purchase-orders/${detail.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'sent' }) })
      if (!r0.ok) { setBusy(false); alert('Could not mark the order as sent.'); return }
    }
    const lines = checked.map(l => {
      const remaining = parseFloat(l.qty_ordered) - parseFloat(l.qty_received)
      return { poLineId: l.id, qty: Math.min(Number(l.check_qty ?? remaining), remaining), price: Number(l.unit_price) }
    }).filter(l => l.qty > 0)
    const res = await fetch(`/api/purchase-orders/${detail.id}/receive`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date: confirmDate, lines, fromCheck: true }),
    })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (!res.ok) { alert(d.error ?? 'Could not confirm the receipt.'); return }
    loadDetail(detail.id); loadList()
  }
  function reportText(d: Disc[]) {
    const lines = d.map(x => {
      const diff = parseFloat(x.diff)
      return `- ${x.item_name}: ordered ${fmt(x.expected)}, received ${fmt(x.received)} (${diff < 0 ? 'short by ' + fmt(-diff) : 'extra ' + fmt(diff)})`
    })
    return `Delivery check for ${detail?.po_number ?? 'purchase order'}${detail?.vendor_name ? ` (${detail.vendor_name})` : ''}:\n${lines.join('\n')}\nPlease advise. Thank you - Grony Multimedia`
  }
  async function markReported(ids: number[], reported: boolean) {
    if (!detail) return
    await fetch(`/api/purchase-orders/${detail.id}/discrepancies`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids, reported }) })
    loadDetail(detail.id)
  }

  async function setStatus(status: 'sent' | 'cancelled') {
    if (!detail) return
    setBusy(true)
    const res = await fetch(`/api/purchase-orders/${detail.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    setBusy(false)
    if (res.ok) { loadDetail(detail.id); loadList() }
  }

  async function deleteDraft() {
    if (!detail) return
    if (!confirm(`Delete draft ${detail.po_number}? This cannot be undone.`)) return
    setBusy(true)
    const res = await fetch(`/api/purchase-orders/${detail.id}`, { method: 'DELETE' })
    setBusy(false)
    if (res.ok) { setSelectedId(null); setDetail(null); loadList(); onClose?.() }
  }

  function openReceive() {
    if (!detail) return
    const qtys: Record<number, string> = {}
    const prices: Record<number, string> = {}
    for (const l of detail.lines) {
      const remaining = parseFloat(l.qty_ordered) - parseFloat(l.qty_received)
      qtys[l.id] = remaining > 0 ? String(remaining) : '0'
      prices[l.id] = l.unit_price
    }
    setReceiveQtys(qtys)
    setReceivePrices(prices)
    setReceiveDate(new Date().toISOString().slice(0, 10))
    setReceiveError('')
    setReceiveOpen(true)
  }

  async function submitReceive() {
    if (!detail) return
    const lines = detail.lines
      .map(l => ({ poLineId: l.id, qty: Number(receiveQtys[l.id] ?? 0), price: Number(receivePrices[l.id] ?? l.unit_price) }))
      .filter(l => l.qty > 0)
    if (lines.length === 0) { setReceiveError('Enter a quantity for at least one item.'); return }

    setBusy(true)
    setReceiveError('')
    const res = await fetch(`/api/purchase-orders/${detail.id}/receive`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: receiveDate, lines }),
    })
    const d = await res.json().catch(() => ({}))
    setBusy(false)
    if (res.ok) {
      setReceiveOpen(false)
      loadDetail(detail.id)
      loadList()
    } else {
      setReceiveError(d.error || 'Could not receive items. Please try again.')
    }
  }

  if (loading) return <div className="py-20 text-center text-gray-400 text-xs">Loading…</div>

  // The open purchase order's details and actions: shown under its row in the table, and full screen on a phone.
  const renderDetail = () => (
detailLoading || !detail ? (
                        <p className="text-[12px] text-gray-400 text-center py-6">Loading…</p>
                      ) : (
            <div>
              <div className="px-2 py-1.5 bg-gray-50 border-b border-gray-200 space-y-1">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[12px] font-bold text-gray-900">{detail.vendor_name ?? 'Unknown vendor'}</p>
                    <p className="text-[12px] text-gray-400">{fmtShort(detail.order_date)} · {detail.po_number}</p>
                  </div>
                  <StatusBadge status={detail.status} />
                </div>
                {detail.expected_date && (
                  <p className="text-[12px] text-gray-400">Expected: {fmtShort(detail.expected_date)}</p>
                )}
                {detail.notes && <p className="text-[12px] text-gray-500 italic">{detail.notes}</p>}
                {!editMode && (
                  <div className="flex gap-1 pt-1 flex-wrap">
                    {detail.status === 'draft' && (
                      <button onClick={() => setStatus('sent')} disabled={busy}
                        className="text-[12px] font-bold text-white bg-blue-600 px-2 py-0.5 rounded hover:bg-blue-700 disabled:opacity-40">
                        Send
                      </button>
                    )}
                    {/* Edit stays available after Send too, right up until
                        the vendor actually delivers something -- e.g. they
                        call ahead and say an item's out of stock, so it can
                        be dropped or lowered here before it's ever received
                        or turned into a Bill. Matches the server's own gate
                        (see PATCH's line-replacement check) exactly: once
                        anything's been received, editing is no longer safe
                        (it would wipe qty_received), so it's cancel-and-
                        redo from there instead, same as Delete already is. */}
                    {(detail.status === 'draft' || detail.status === 'sent') && receivingState(detail.lines) === 'not_started' && (
                      <button onClick={startEdit} disabled={busy}
                        className="text-[12px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded hover:bg-blue-100 disabled:opacity-40">
                        ✏️ Edit
                      </button>
                    )}
                    {detail.status === 'draft' && (
                      <button onClick={deleteDraft} disabled={busy}
                        className="text-[12px] font-semibold text-red-500 bg-red-50 px-2 py-0.5 rounded hover:bg-red-100 disabled:opacity-40">
                        Delete
                      </button>
                    )}
                    {detail.status === 'sent' && receivingState(detail.lines) !== 'complete' && (
                      <button onClick={openReceive} disabled={busy}
                        className="text-[12px] font-bold text-white bg-green-600 px-2 py-0.5 rounded hover:bg-green-700 disabled:opacity-40">
                        Receive Items
                      </button>
                    )}
                    {(detail.status === 'draft' || detail.status === 'sent') && receivingState(detail.lines) !== 'complete' && (
                      <button onClick={() => setStatus('cancelled')} disabled={busy}
                        className="text-[12px] font-semibold text-gray-500 bg-gray-100 px-2 py-0.5 rounded hover:bg-gray-200 disabled:opacity-40">
                        Cancel
                      </button>
                    )}
                    {detail.status === 'cancelled' && (
                      <button onClick={() => setStatus('sent')} disabled={busy}
                        title="Reopens this PO as Sent -- the same status it's in right before receiving items"
                        className="text-[12px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded hover:bg-blue-100 disabled:opacity-40">
                        ↺ Reopen
                      </button>
                    )}
                    <a href={`/purchase-orders/${detail.id}/print`} target="_blank" rel="noopener noreferrer"
                      className="text-[12px] font-semibold text-gray-600 bg-gray-100 px-2 py-0.5 rounded hover:bg-gray-200">
                      🖨️ Print / Download
                    </a>
                  </div>
                )}
              </div>

              {editMode && (
                <div className="p-2 bg-blue-50 border-b border-blue-100 space-y-2">
                  <p className="text-[12px] font-bold text-blue-800">Edit Purchase Order</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <p className="text-[12px] text-gray-500 mb-0.5">Order Date</p>
                      <input type="date" value={editOrderDate} onChange={e => setEditOrderDate(e.target.value)} className={inputCls} />
                    </div>
                    <div>
                      <p className="text-[12px] text-gray-500 mb-0.5">Expected Delivery</p>
                      <input type="date" value={editExpectedDate} onChange={e => setEditExpectedDate(e.target.value)} className={inputCls} />
                    </div>
                  </div>
                  <div>
                    <p className="text-[12px] text-gray-500 mb-0.5">Vendor</p>
                    <select value={editVendorId} onChange={e => { setEditVendorId(e.target.value); if (e.target.value) setEditVendorName('') }} className={inputCls}>
                      <option value="">Select vendor…</option>
                      {vendors.map(v => <option key={v.id} value={v.id}>{v.display_name}</option>)}
                    </select>
                  </div>
                  {!editVendorId && (
                    <div>
                      <p className="text-[12px] text-gray-500 mb-0.5">Or enter vendor name</p>
                      <input value={editVendorName} onChange={e => setEditVendorName(e.target.value)} placeholder="Vendor name" className={inputCls} />
                    </div>
                  )}

                  <table className="w-full border-collapse text-[12px]">
                    <thead>
                      <tr className="bg-gray-100 border-b border-gray-200">
                        <th className="text-left px-1 py-0.5 font-semibold text-gray-500">Item</th>
                        <th className="text-right px-1 py-0.5 font-semibold text-gray-500">Qty</th>
                        <th className="text-right px-1 py-0.5 font-semibold text-gray-500">Price</th>
                        <th className="text-right px-1 py-0.5 font-semibold text-gray-500">Total</th>
                        <th className="w-5" />
                      </tr>
                    </thead>
                    <tbody>
                      {editLines.map((l, idx) => (
                        <tr key={l.id ?? `new-${idx}`} className="border-b border-gray-100">
                          <td className="px-1 py-0.5 text-gray-800">{l.itemName}</td>
                          <td className="px-1 py-0.5">
                            <input type="number" min="0" step="any" value={l.qty} onChange={e => updateEditLine(idx, 'qty', e.target.value)}
                              className="w-full text-right bg-gray-50 border border-gray-200 rounded px-1 py-0.5 text-[12px] outline-none focus:ring-1 focus:ring-blue-400" />
                          </td>
                          <td className="px-1 py-0.5">
                            <input type="number" min="0" step="any" value={l.price} onChange={e => updateEditLine(idx, 'price', e.target.value)}
                              className="w-full text-right bg-gray-50 border border-gray-200 rounded px-1 py-0.5 text-[12px] outline-none focus:ring-1 focus:ring-blue-400" />
                          </td>
                          <td className="px-1 py-0.5 text-right text-gray-700">
                            {((parseFloat(l.qty) || 0) * (parseFloat(l.price) || 0)).toFixed(0)}
                          </td>
                          <td className="px-0.5 py-0.5 text-center">
                            <button onClick={() => removeEditLine(idx)} title="Remove item"
                              className="text-red-500 hover:text-red-700 font-bold leading-none">×</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-gray-200 bg-gray-50">
                        <td colSpan={3} className="px-1 py-0.5 text-right font-bold text-gray-600">Total</td>
                        <td className="px-1 py-0.5 text-right font-bold text-gray-900">{editTotal.toFixed(0)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>

                  <div className="relative">
                    <input value={editQuery} onChange={e => setEditQuery(e.target.value)}
                      placeholder="+ Search item to add…" className={inputCls} />
                    {editResults.length > 0 && (
                      <div className="absolute z-20 left-0 right-0 mt-0.5 bg-white border border-gray-200 rounded shadow-lg max-h-32 overflow-y-auto">
                        {editResults.map(item => (
                          <button key={item.id} onClick={() => { if (item.counted_week === false) { alert(`${item.name} has not been counted this week. Count it first, then order it.`); return } addEditLine(item) }}
                            className={`w-full text-left px-2 py-1 text-[12px] hover:bg-blue-50 border-b border-gray-100 last:border-0 ${item.counted_week === false ? 'text-gray-400' : 'text-gray-800'}`}>
                            {item.name}{item.counted_week === false && <span className="ml-1.5 text-red-600">not counted this week</span>}
                            <span className="text-gray-400 ml-1.5">{item.group}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <p className="text-[12px] text-gray-500 mb-0.5">Notes</p>
                    <textarea value={editNotes} onChange={e => setEditNotes(e.target.value)} rows={2} className={inputCls} />
                  </div>

                  {editError && <p className="text-[12px] text-red-500 font-medium">{editError}</p>}
                  <div className="flex gap-1">
                    <button onClick={saveEdit} disabled={editSaving}
                      className="flex-1 bg-green-600 text-white text-[12px] font-bold rounded py-1 disabled:opacity-40">
                      {editSaving ? 'Saving…' : 'Save'}
                    </button>
                    <button onClick={() => setEditMode(false)} disabled={editSaving}
                      className="px-3 py-1 bg-gray-100 text-gray-600 text-[12px] font-semibold rounded">Cancel</button>
                  </div>
                </div>
              )}

              {!editMode && receiveOpen && (
                <div className="p-2 bg-green-50 border-b border-green-100 space-y-2">
                  <p className="text-[12px] font-bold text-green-800">Receive Items</p>
                  <div>
                    <p className="text-[12px] text-gray-500 mb-0.5">Date received (pick any past day)</p>
                    <input type="date" value={receiveDate} max={new Date().toISOString().slice(0, 10)} onChange={e => setReceiveDate(e.target.value)} className={inputCls} />
                    <div className="mt-1 flex gap-1">
                      {[['Today', 0], ['Yesterday', 1], ['2 days ago', 2]].map(([label, n]) => (
                        <button key={label as string} type="button" onClick={() => setReceiveDate(new Date(Date.now() - (n as number) * 86400000).toISOString().slice(0, 10))}
                          className="rounded bg-white px-1.5 py-0.5 text-[12px] font-semibold text-green-800 border border-green-200">{label}</button>
                      ))}
                    </div>
                  </div>
                  {detail.lines.map(l => {
                    const remaining = parseFloat(l.qty_ordered) - parseFloat(l.qty_received)
                    if (remaining <= 0.001) return null
                    return (
                      <div key={l.id} className="bg-white border border-green-100 rounded p-1.5">
                        <p className="text-[12px] text-gray-800 font-medium mb-1">{l.item_name} <span className="text-gray-400 font-normal">({remaining} left)</span></p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <div>
                            <p className="text-[12px] text-gray-400 mb-0.5">Qty received</p>
                            <input type="number" min="0" max={remaining} step="any" value={receiveQtys[l.id] ?? ''}
                              onChange={e => setReceiveQtys(q => ({ ...q, [l.id]: e.target.value }))} className={inputCls} />
                          </div>
                          <div>
                            <p className="text-[12px] text-gray-400 mb-0.5">Unit price</p>
                            <input type="number" min="0" step="any" value={receivePrices[l.id] ?? ''}
                              onChange={e => setReceivePrices(q => ({ ...q, [l.id]: e.target.value }))} className={inputCls} />
                          </div>
                        </div>
                      </div>
                    )
                  })}
                  {receiveError && <p className="text-[12px] text-red-500 font-medium">{receiveError}</p>}
                  <div className="flex gap-1">
                    <button onClick={submitReceive} disabled={busy}
                      className="flex-1 bg-green-600 text-white text-[12px] font-bold rounded py-1 disabled:opacity-40">
                      {busy ? 'Saving…' : 'Confirm Receipt'}
                    </button>
                    <button onClick={() => setReceiveOpen(false)}
                      className="px-3 py-1 bg-gray-100 text-gray-600 text-[12px] font-semibold rounded">Cancel</button>
                  </div>
                </div>
              )}

              {!editMode && (
                <>
                  <table className="w-full border-collapse text-[12px]">
                    <thead>
                      <tr>
                        <th className="text-left px-1.5 py-0.5 font-semibold text-gray-500 border-b border-gray-200">item</th>
                        <th className="text-right px-1.5 py-0.5 font-semibold text-gray-500 border-b border-gray-200">ord</th>
                        <th className="text-right px-1.5 py-0.5 font-semibold text-gray-500 border-b border-gray-200">recv</th>
                        <th className="text-right px-1.5 py-0.5 font-semibold text-gray-500 border-b border-gray-200">price</th>
                        <th className="text-right px-1.5 py-0.5 font-semibold text-gray-500 border-b border-gray-200">receipt</th>
                        <th className="text-left px-1.5 py-0.5 font-semibold text-gray-500 border-b border-gray-200">check</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.lines.map((l, i) => (
                        <tr key={i} className="border-b border-gray-100">
                          <td className="px-1.5 py-0 text-gray-900">
                            {l.item_id ? (
                              <button type="button" onClick={() => setViewingItemId(l.item_id!)} className="text-blue-600 hover:underline">
                                {l.item_name}
                              </button>
                            ) : l.item_name}
                          </td>
                          <td className="px-1.5 py-0 text-right text-gray-700">{fmt(l.qty_ordered)}</td>
                          <td className={`px-1.5 py-0 text-right font-semibold ${parseFloat(l.qty_received) >= parseFloat(l.qty_ordered) ? 'text-green-600' : parseFloat(l.qty_received) > 0 ? 'text-amber-600' : 'text-gray-400'}`}>
                            {fmt(l.qty_received)}
                          </td>
                          <td className="px-1.5 py-0 text-right text-gray-700">{fmt(l.unit_price)}</td>
                          <td className="px-1.5 py-0 text-right whitespace-nowrap text-[12px] font-bold">
                            {parseFloat(l.qty_received) >= parseFloat(l.qty_ordered) - 0.001
                              ? <span className="text-green-600">Received</span>
                              : parseFloat(l.qty_received) > 0.001
                                ? <span className="text-amber-600">Part {fmt(l.qty_received)}/{fmt(l.qty_ordered)}</span>
                                : <span className="text-red-600">Not received
                                    {detail.status !== 'cancelled' && detail.lines.length > 1 && (
                                      <button type="button" title="Delete this line from the order" className="ml-1.5 rounded bg-red-50 px-1 text-red-600"
                                        onClick={async e => {
                                          e.stopPropagation()
                                          if (!confirm(`Delete "${l.item_name}" from this order? It was not received.`)) return
                                          const r = await fetch(`/api/purchase-orders/${detail.id}/lines/${l.id}`, { method: 'DELETE' })
                                          const d = await r.json().catch(() => ({}))
                                          if (!r.ok) { alert(d.error ?? 'Could not delete the line.'); return }
                                          loadDetail(detail.id); void loadList()
                                        }}>Delete</button>
                                    )}
                                  </span>}
                          </td>
                          <td className="px-1.5 py-0.5 align-top">
                            {detail.status !== 'cancelled' && parseFloat(l.qty_received) < parseFloat(l.qty_ordered) - 0.001
                              ? <CheckCell key={`${l.id}-${l.check_status}-${l.check_qty}`} line={l} onSet={(st, q) => void setCheck(l.id, st, q)} />
                              : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {detail.status !== 'cancelled' && detail.lines.some(l => parseFloat(l.qty_received) < parseFloat(l.qty_ordered) - 0.001) && (() => {
                    const open = detail.lines.filter(l => parseFloat(l.qty_received) < parseFloat(l.qty_ordered) - 0.001)
                    const checked = open.filter(l => l.check_status)
                    const diffs = checked.filter(l => l.check_status === 'different' && Math.abs(Number(l.check_qty ?? 0) - (parseFloat(l.qty_ordered) - parseFloat(l.qty_received))) > 0.0001)
                    return (
                      <div className="space-y-1 border-t border-gray-200 bg-green-50 p-2">
                        <p className="text-[12px] font-bold text-green-800">Delivery check: {checked.length} of {open.length} lines ticked{diffs.length ? ` · ${diffs.length} difference${diffs.length === 1 ? '' : 's'}` : ''}</p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[12px] text-gray-500">Date received</span>
                          <input type="date" value={confirmDate} max={new Date().toISOString().slice(0, 10)} onChange={e => setConfirmDate(e.target.value)} className={inputCls + ' !w-auto'} />
                          <button onClick={() => void confirmChecked()} disabled={busy || checked.length === 0}
                            className="text-[12px] font-bold text-white bg-green-600 px-3 py-1 rounded hover:bg-green-700 disabled:opacity-40">
                            Confirm receipt{detail.status === 'draft' ? ' (marks the order as sent)' : ''}
                          </button>
                        </div>
                      </div>
                    )
                  })()}

                  {(detail.discrepancies ?? []).some(x => !x.reported) && (() => {
                    const open = (detail.discrepancies ?? []).filter(x => !x.reported)
                    const text = reportText(open)
                    return (
                      <div className="space-y-1 border-t border-gray-200 bg-red-50 p-2">
                        <p className="text-[12px] font-bold text-red-700">Differences to report to the supplier</p>
                        {open.map(x => {
                          const diff = parseFloat(x.diff)
                          return <p key={x.id} className="text-[12px] text-gray-800"><b>{x.item_name}</b>: ordered {fmt(x.expected)}, received {fmt(x.received)} <span className={`font-bold ${diff < 0 ? 'text-red-600' : 'text-amber-600'}`}>({diff < 0 ? `short by ${fmt(-diff)}` : `extra ${fmt(diff)}`})</span></p>
                        })}
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          <button onClick={() => { void navigator.clipboard?.writeText(text); alert('Report copied.') }} className="text-[12px] font-bold text-gray-700 bg-white border border-gray-300 px-2 py-0.5 rounded">Copy report</button>
                          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="text-[12px] font-bold text-white bg-green-600 px-2 py-0.5 rounded">Send on WhatsApp</a>
                          <button onClick={() => void markReported(open.map(x => x.id), true)} className="text-[12px] font-bold text-white bg-blue-600 px-2 py-0.5 rounded">Mark as reported</button>
                        </div>
                      </div>
                    )
                  })()}

                  {detail.receipts.length > 0 && (
                    <div className="border-t border-gray-200">
                      <p className="text-[12px] font-bold text-gray-500 px-1.5 py-0.5 bg-gray-50">Receiving History</p>
                      {detail.receipts.map(r => (
                        <div key={r.id} className="px-1.5 py-0.5 border-b border-gray-100 text-[12px]">
                          <p className="text-gray-700">
                            <span className="font-semibold text-gray-900">{fmtShort(r.received_date)}</span>
                            {r.received_by && <span className="text-gray-400"> · {r.received_by}</span>}
                            {r.bill_number && <span className="text-gray-400"> · {r.bill_number}</span>}
                          </p>
                          <p className="text-gray-400">
                            {r.lines.map(l => `${l.item_name} (${fmt(l.quantity)})`).join(', ')}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
                      )
  )

  if (openId != null) return (
    <div className="fixed inset-0 z-[85] flex flex-col bg-white">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2">
        <p className="min-w-0 truncate text-[15px] font-bold text-[#14213D]">{detail?.po_number ?? 'Purchase order'}</p>
        <button type="button" onClick={() => onClose?.()} className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-bold text-gray-700">Close</button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">{renderDetail()}</div>
      {viewingItemId != null && <ItemDetailModal itemId={viewingItemId} onClose={() => setViewingItemId(null)} />}
    </div>
  )

  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center justify-between px-2 py-1 border-b border-gray-100 bg-gray-50 shrink-0">
        <span className="text-[12px] font-semibold text-gray-400">{filtered.length} purchase order{filtered.length !== 1 ? 's' : ''}</span>
        <div className="flex items-center gap-1.5">
          {draftCount > 0 && (
            <label title="Still in draft -- never sent to the vendor at all"
              className="flex items-center gap-1 text-[12px] font-bold text-red-600 cursor-pointer select-none whitespace-nowrap">
              <input type="checkbox" checked={draftOnly} onChange={e => setDraftOnly(e.target.checked)}
                className="cursor-pointer w-2.5 h-2.5" />
              Draft ({draftCount})
            </label>
          )}
          {notBilledCount > 0 && (
            <label title="Sent to the vendor but never received against -- no bill exists for it yet"
              className="flex items-center gap-1 text-[12px] font-bold text-red-600 cursor-pointer select-none whitespace-nowrap">
              <input type="checkbox" checked={notBilledOnly} onChange={e => setNotBilledOnly(e.target.checked)}
                className="cursor-pointer w-2.5 h-2.5" />
              Not Billed ({notBilledCount})
            </label>
          )}
          <button type="button" title="Compares every purchase order with the bills. Any order marked received whose bill is missing goes back to not received."
            onClick={async () => {
              try {
                const r = await fetch('/api/purchase-orders/reconcile', { method: 'POST' })
                const d = await r.json()
                if (!r.ok) throw new Error()
                const fixed = (d.fixed ?? []) as { po_number: string }[]
                alert(fixed.length ? `Put back to "not received" (no bill found): ${fixed.map(f => f.po_number).join(', ')}` : 'Every received purchase order has its bill. Nothing to fix.')
                void loadList()
              } catch { alert('Could not check. Try again.') }
            }}
            className="text-[12px] font-bold text-blue-700 whitespace-nowrap">Check vs Bills</button>
          {!phone && <ColumnsPickerButton prefs={colPrefs} />}
          <Link href="/purchase-orders/new"
            className="text-[12px] font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded hover:bg-blue-100">
            + New PO
          </Link>
        </div>
      </div>
      <div className="flex-1 overflow-auto min-h-0">
        {phone ? <POCards pos={filtered} selectedId={selectedId} onOpen={toggleRow} /> : (
        <table className="border-collapse text-[12px]" style={{
          tableLayout: 'fixed',
          width: colPrefs.getWidth('date', PO_COL_DEFAULTS.date) + colPrefs.shownColumns.reduce((s, c) => s + colPrefs.getWidth(c.key, PO_COL_DEFAULTS[c.key] ?? 90), 0),
        }}>
          <colgroup>
            <col style={{ width: colPrefs.getWidth('date', PO_COL_DEFAULTS.date) }} />
            {colPrefs.shownColumns.map(c => <col key={c.key} style={{ width: colPrefs.getWidth(c.key, PO_COL_DEFAULTS[c.key] ?? 90) }} />)}
          </colgroup>
          <thead className="sticky top-0 bg-gray-100 z-10">
            <tr>
              <ResizableTh onResize={d => colPrefs.resizeWidth('date', d, PO_COL_DEFAULTS.date)} onReset={() => colPrefs.resetWidth('date')}
                className="text-gray-500">PO</ResizableTh>
              {colPrefs.shownColumns.map((c, i) => (
                <ResizableTh key={c.key} align="left" noDivider={i === colPrefs.shownColumns.length - 1}
                  className="text-gray-500"
                  onResize={d => colPrefs.resizeWidth(c.key, d, PO_COL_DEFAULTS[c.key] ?? 90)} onReset={() => colPrefs.resetWidth(c.key)}>
                  {c.label}
                </ResizableTh>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map(p => (
              <Fragment key={p.id}>
                <tr onClick={() => toggleRow(p)}
                  className={`cursor-pointer border-b border-gray-100 transition ${selectedId === p.id ? 'bg-blue-50' : 'hover:bg-gray-50'}`}>
                  <td className="px-0.5 py-0 text-gray-700 truncate">{fmtShort(p.order_date)}</td>
                  {colPrefs.shownColumns.map(c => c.key === 'vendor' ? (
                    <td key={c.key} className="px-0.5 py-0 text-gray-700 truncate">{p.vendor_name ?? '—'}</td>
                  ) : c.key === 'status' ? (
                    <td key={c.key} className="px-0.5 py-0 overflow-hidden whitespace-nowrap"><StatusBadge status={p.status} /></td>
                  ) : (
                    <td key={c.key} className="px-0.5 py-0 overflow-hidden whitespace-nowrap">
                      {p.status !== 'draft' && p.status !== 'cancelled' ? <ProgressBadge lines={p.lines} /> : null}
                    </td>
                  ))}
                </tr>
                {selectedId === p.id && (
                  <tr className="bg-white">
                    <td colSpan={1 + colPrefs.shownColumns.length} className="p-0 border-b border-gray-200">
                      {renderDetail()}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
        )}
        {filtered.length === 0 && pos.length === 0 && listLoadError ? (
          <div className="text-center py-10 space-y-2">
            <p className="text-sm text-red-600">Couldn&apos;t load purchase orders.</p>
            <button onClick={() => { setLoading(true); void loadList(3) }}
              className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg">Try again</button>
          </div>
        ) : filtered.length === 0 && <p className="text-[12px] text-gray-400 text-center py-10">No purchase orders</p>}
      </div>
      {phone && selectedId != null && (
        <div className="fixed inset-0 z-[70] flex flex-col bg-white">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 px-3 py-2">
            <p className="min-w-0 truncate text-[15px] font-bold text-[#14213D]">{detail?.po_number ?? 'Purchase order'}</p>
            <button type="button" onClick={() => { const po = pos.find(x => x.id === selectedId); if (po) toggleRow(po) }} className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-[13px] font-bold text-gray-700">Close</button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">{renderDetail()}</div>
        </div>
      )}
      {viewingItemId != null && (
        <ItemDetailModal itemId={viewingItemId} onClose={() => setViewingItemId(null)} />
      )}
    </div>
  )
}
