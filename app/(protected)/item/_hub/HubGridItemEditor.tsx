'use client'
import { useEffect, useRef, useState } from 'react'
import { isOwnerLevel } from '@/lib/roles'
import PageGuide from '@/components/PageGuide'
import { ItemDetailErrorBoundary } from '../_components/ItemDetailErrorBoundary'
import ItemCountRecords from '../_components/ItemCountRecords'
import ItemPicture from '../_components/ItemPicture'
import ItemBarcodes from '../_components/ItemBarcodes'
import { ItemDetailPanel, AliasPicker, MatchPicker, MergeItemPicker, LossTab, formatPrice, itemAttentionFlags, type Item, type Tap } from './hubShared'
import type { HubCtx } from './useHubState'
import { useJson } from './HubListKit'
import { liveOrder } from './liveOrder'

// Item 360: the item on one screen, no tabs. What is to fix, the ledger, then folded sections (a past sale, count records, aliases and services used,
// barcodes, photo). The item's details are edited in the Live list's columns ("About the item"); ✎ Edit keeps rename, aliases, services used, merge and delete.

export default function HubGridItemEditor({ h }: { h: HubCtx }) {
  const [showBackdate, setShowBackdate] = useState(false)   // backdating a sale is rare: folded until asked for
  const [showAliases, setShowAliases] = useState(false)
  const { liveCountStatus, openEditGridItem, isOwnerOrJoe: seesMoney, items, groups, session, liveAllItems, liveEditingGridItemId, setLiveEditingGridItemId, liveGridEditSaleTapRef, liveGridEditQtyInputRef, liveGridEditLoading, liveGridEditError, liveGridEditAliases, setLiveGridEditAliases, liveGridEditMatches, setLiveGridEditMatches, liveGridEditRelationsOpen, setLiveGridEditRelationsOpen, liveGridEditConfirmDelete, setLiveGridEditConfirmDelete, liveGridEditDeleting, liveGridEditDeleteError, setLiveGridEditDeleteError, liveGridEditCountQty, setLiveGridEditCountQty, liveGridEditCountError, liveGridEditCountSaving, liveQty, setLiveQty, livePrice, setLivePrice, liveSaving, liveTapStatus, liveTapTime, setLiveTapTime, setLiveTapTimeTouched, liveEditForm, setLiveEditForm, liveEditCurrentCountInterval, liveEditCurrentSoh, liveEditSaving, showToast, liveOverdueItems, liveGmcItemIds, recordTap, liveEditGroups, liveEditAllItemsList, deleteGridEditItem, recordCountFromModal, saveConversionTargetOnly, saveGridEditItem, liveGridEditStartTab, setLiveGridEditStartTab } = h
  // A different item always opens at the top (what to fix, then the ledger).
  useEffect(() => { setLiveGridEditStartTab('overview'); setShowAliases(false) }, [liveEditingGridItemId])
  // Previous / next item: the order Live last showed (its filter and sort). Arrows beside the name, or a swipe on the top part.
  const stepTo = (d: number) => { const ids = liveOrder.ids, i = liveEditingGridItemId == null ? -1 : ids.indexOf(liveEditingGridItemId), n = ids[i + d]; if (i >= 0 && n != null) openEditGridItem(n) }
  const posInList = liveEditingGridItemId == null ? -1 : liveOrder.ids.indexOf(liveEditingGridItemId)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const swipeProps = {
    onTouchStart: (e: React.TouchEvent) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } },
    onTouchEnd: (e: React.TouchEvent) => { const s0 = swipe.current; swipe.current = null; if (!s0) return; const dx = e.changedTouches[0].clientX - s0.x, dy = Math.abs(e.changedTouches[0].clientY - s0.y); if (Math.abs(dx) > 70 && dy < 40) stepTo(dx < 0 ? 1 : -1) },
  }
  const [jumpQ, setJumpQ] = useState('')
  const jumpHits = jumpQ.trim().length < 2 ? [] : liveAllItems.filter(i => i.name.toLowerCase().includes(jumpQ.trim().toLowerCase())).slice(0, 8)
  return (<>{liveEditingGridItemId != null && (() => {
            const editItem = liveAllItems.find(i => i.id === liveEditingGridItemId)
            const ownerLevel = isOwnerLevel(session?.user as any)
            const ready = !!editItem && !liveGridEditLoading
            return (
              <div className="fixed inset-0 z-[70] flex items-stretch justify-center bg-black/50 sm:items-center sm:p-2">
                <div className="h-full w-full overflow-y-auto bg-white pb-16 shadow-xl sm:pb-0 sm:h-auto sm:max-h-[90vh] sm:max-w-2xl sm:rounded-lg">
                  <div className="sticky top-0 z-10 border-b border-gray-200 bg-white" {...swipeProps}>
                    <div className="flex items-center gap-2 px-2 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:pt-2">
                      <button type="button" onClick={() => setLiveEditingGridItemId(null)} aria-label="Back"
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-2xl text-gray-700 hover:bg-gray-100 sm:hidden">←</button>
                      {liveGridEditRelationsOpen ? (
                        <input
                          value={liveEditForm.item_name}
                          onChange={e => setLiveEditForm({ ...liveEditForm, item_name: e.target.value })}
                          placeholder="Item name *"
                          className="min-w-0 flex-1 rounded border border-gray-300 bg-white px-2 py-1 text-base font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-400"
                        />
                      ) : (
                        <h2 className="min-w-0 flex-1 truncate text-base font-bold text-gray-900">{editItem?.name}</h2>
                      )}
                      {!liveGridEditRelationsOpen && posInList >= 0 && <span className="flex shrink-0 items-center gap-0.5">
                        <button type="button" onClick={() => stepTo(-1)} disabled={posInList <= 0} aria-label="Previous item" className="chip-sm flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-lg text-gray-700 disabled:opacity-30">‹</button>
                        <button type="button" onClick={() => stepTo(1)} disabled={posInList >= liveOrder.ids.length - 1} aria-label="Next item" className="chip-sm flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-lg text-gray-700 disabled:opacity-30">›</button>
                      </span>}
                      {ready && (liveGridEditRelationsOpen ? (
                        <button type="button" onClick={saveGridEditItem} disabled={liveEditSaving}
                          className="shrink-0 rounded-lg bg-green-600 px-3 py-2 text-sm font-bold text-white hover:bg-green-500 disabled:opacity-50">
                          {liveEditSaving ? 'Saving…' : '✓ Save'}
                        </button>
                      ) : (
                        <><PageGuide page="item360" />
                        <button type="button" onClick={() => setLiveGridEditRelationsOpen(true)}
                          className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100">
                          ✎ Edit
                        </button></>
                      ))}
                      <button type="button" onClick={() => setLiveEditingGridItemId(null)} aria-label="Close"
                        className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-full text-xl font-light text-gray-500 hover:bg-gray-100 hover:text-gray-700 sm:flex">×</button>
                    </div>
                    {!liveGridEditRelationsOpen && <div className="relative px-2 pb-1.5">
                      <input value={jumpQ} onChange={e => setJumpQ(e.target.value)} placeholder="Search another item…" aria-label="Search another item" className="h-8 w-full rounded-lg border border-gray-300 bg-gray-50 px-2 text-[14px] focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-400" />
                      {jumpHits.length > 0 && <div className="absolute inset-x-2 top-9 z-20 max-h-72 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">{jumpHits.map(i => <button key={i.id} type="button" onClick={() => { setJumpQ(''); openEditGridItem(i.id) }} className="block w-full border-b border-gray-100 px-3 py-2 text-left text-[14px] text-gray-900">{i.name}</button>)}</div>}
                    </div>}
                  </div>
                  {ready && editItem && <div {...swipeProps}><ItemToFix h={h} item={editItem} /></div>}
                  <div className="overflow-y-auto">
                    {liveGridEditError && <div className="mx-2 my-2 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-sm font-medium text-red-600">{liveGridEditError}</div>}
                    {ready && editItem && (
                      <div>
                        <div className="bg-gray-50">
                          {/* Wraps the WHOLE panel: a crash anywhere in ItemDetailPanel's body was blanking this entire page instead of just this section. */}
                          <ItemDetailErrorBoundary>
                            <ItemDetailPanel itemId={editItem.id} onItemGone={() => setLiveEditingGridItemId(null)} showRelationsEditor={false} hidePicture hideBarcodes />
                          </ItemDetailErrorBoundary>
                        </div>
                          <div ref={liveGridEditSaleTapRef} className="border-b border-gray-200 px-3 py-3">
                            <button type="button" onClick={() => setShowBackdate(o => !o)} className="flex w-full items-center justify-between text-left"><span className="text-sm font-semibold text-gray-700">Backdate a sale <span className="font-normal text-gray-400">· only if it wasn&apos;t tapped on the item card</span></span><span className="text-gray-400">{showBackdate ? '▾' : '▸'}</span></button>
                            {showBackdate && (<>
                            <div className="mb-2" />
                            {liveTapStatus.length > 0 && (
                              <div className="mb-2 max-h-24 overflow-y-auto rounded border border-gray-200 bg-gray-50 p-1.5 font-mono text-[12px] text-gray-600">
                                {liveTapStatus.map((msg, i) => (<div key={i}>{msg}</div>))}
                              </div>
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                ref={liveGridEditQtyInputRef}
                                type="number" inputMode="decimal" min="1" step="1"
                                value={liveQty}
                                onChange={e => setLiveQty(e.target.value)}
                                placeholder="Qty"
                                className="w-16 rounded border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-blue-400"
                              />
                              <div className="relative">
                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-sm text-gray-400">₵</span>
                                <input
                                  type="number" inputMode="decimal" min="0" step="0.01"
                                  value={livePrice}
                                  onChange={e => setLivePrice(e.target.value)}
                                  placeholder={editItem ? formatPrice(editItem.selling_price) : 'Price'}
                                  className="w-24 rounded border border-gray-300 bg-white py-1.5 pl-5 pr-2 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-blue-400"
                                />
                              </div>
                              <input
                                type="datetime-local"
                                value={liveTapTime}
                                onChange={e => { setLiveTapTime(e.target.value); setLiveTapTimeTouched(true) }}
                                title="Only sent to the server if you actually change it -- otherwise the tap records the real current time."
                                className="min-w-[10rem] flex-1 rounded border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-900 outline-none focus:ring-2 focus:ring-blue-400"
                              />
                              <button
                                onClick={async () => {
                                  try { await recordTap(editItem) } catch (e) {
                                    const err = e instanceof Error ? e.message : String(e)
                                    console.error('[SALE TAP] Error:', err)
                                    showToast(`Error: ${err}`, 'error')
                                  }
                                }}
                                disabled={!liveQty || liveSaving}
                                className="shrink-0 rounded bg-gray-700 px-3 py-2 text-sm font-medium text-white transition hover:bg-gray-800 disabled:opacity-50">
                                {liveSaving ? '…' : 'Tap'}
                              </button>
                            </div>
                            </>)}
                          </div>
                        <Fold title="Count records"><ItemCountRecords itemId={editItem.id} canEdit={!!seesMoney} canDelete={isOwnerLevel(session?.user as never)} /></Fold>
                      </div>
                    )}

                    {/* ── Links: aliases, services used (goods used); in ✎ Edit also merge and delete ── */}
                    {ready && editItem && (
                      <div>
                        <div className="border-b border-gray-200 bg-gray-50 px-3 py-3">
                          {!liveGridEditRelationsOpen ? (
                            <div className="space-y-2 text-[14px]">
                              {(() => {
                                // The same name saved twice shows once; names marked old are faded.
                                const uniq = Array.from(new Map(liveGridEditAliases.map(x => [x.name.trim().toLowerCase(), x])).values())
                                return uniq.length === 0 ? (
                                  <p className="text-gray-500"><span className="font-semibold text-gray-700">Aliases:</span> none</p>
                                ) : (
                                  <div>
                                    <button type="button" onClick={() => setShowAliases(v => !v)} aria-expanded={showAliases} className="flex items-center gap-1 font-semibold text-gray-700">
                                      Aliases ({uniq.length}) <span className="text-gray-400">{showAliases ? '▾' : '▸'}</span>
                                    </button>
                                    {showAliases && (
                                      <div className="mt-1 flex flex-wrap gap-1">
                                        {uniq.map(a => (
                                          <span key={a.id} className={`inline-block rounded-full px-2 py-0.5 text-[12px] font-semibold ${/\bold\b/i.test(a.name) ? 'bg-gray-100 text-gray-400' : 'bg-blue-50 text-blue-700'}`}>
                                            {a.name}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )
                              })()}
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="font-semibold text-gray-700">
                                  {editItem.product_type === 'service' ? 'Goods used:' : 'Services used:'}
                                </span>
                                {liveGridEditMatches.length === 0 ? (
                                  <span className="text-gray-400">none</span>
                                ) : (
                                  liveGridEditMatches.map(m => (
                                    <span key={m.id} className="inline-block rounded-full bg-purple-50 px-2 py-0.5 text-[12px] font-semibold text-purple-700">
                                      {m.name}
                                    </span>
                                  ))
                                )}
                              </div>
                              <p className="text-[13px] text-gray-500">To change these, tap ✎ Edit at the top.</p>
                            </div>
                          ) : (
                            <div className="space-y-3">
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div className="min-w-0">
                                  <p className="mb-1 text-[13px] font-semibold text-gray-700">Aliases</p>
                                  <AliasPicker itemId={editItem.id} current={liveGridEditAliases} onChange={setLiveGridEditAliases} />
                                </div>
                                <div className="min-w-0">
                                  <p className="mb-1 text-[13px] font-semibold text-gray-700">
                                    {editItem.product_type === 'service' ? 'Goods used' : 'Services used'}
                                  </p>
                                  <MatchPicker
                                    itemId={editItem.id}
                                    itemName={editItem.name}
                                    isService={editItem.product_type === 'service'}
                                    current={liveGridEditMatches}
                                    candidatePool={editItem.product_type === 'service' ? Array.from(liveGmcItemIds).map((id: number) => {
                                      const it = liveAllItems.find(i => i.id === id)
                                      return { item_id: id, item_name: it?.name ?? '', product_type: 'good' }
                                    }) : Array.from(liveGmcItemIds).map((id: number) => {
                                      const it = liveAllItems.find(i => i.id === id)
                                      return { item_id: id, item_name: it?.name ?? '', product_type: 'service' }
                                    })}
                                    onChange={setLiveGridEditMatches}
                                  />
                                </div>
                                {ownerLevel && (
                                  <div className="min-w-0">
                                    <p className="mb-1 text-[13px] font-semibold text-gray-700">Merge</p>
                                    <MergeItemPicker
                                      itemId={editItem.id}
                                      itemName={editItem.name}
                                      typeLabel={editItem.product_type === 'service' ? 'service' : 'good'}
                                      mergePool={liveAllItems.filter(i => i.id !== editItem.id).map(i => ({
                                        item_id: i.id,
                                        item_name: i.name,
                                        product_type: i.product_type
                                      }))}
                                      onMerged={() => { setLiveGridEditRelationsOpen(false); setLiveEditingGridItemId(null) }} />
                                  </div>
                                )}
                              </div>
                              {ownerLevel && (
                                <div className="flex justify-end">
                                  {!liveGridEditConfirmDelete ? (
                                    <button onClick={() => setLiveGridEditConfirmDelete(true)}
                                      className="rounded bg-gray-100 px-3 py-1.5 text-sm font-semibold text-red-600 transition hover:bg-red-50">
                                      Delete item
                                    </button>
                                  ) : (
                                    <div className="flex flex-wrap items-center justify-end gap-2">
                                      <p className="text-sm text-red-600">No sales/bills/counts?</p>
                                      <button onClick={deleteGridEditItem} disabled={liveGridEditDeleting}
                                        className="rounded bg-red-600 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-red-500 disabled:opacity-40">
                                        {liveGridEditDeleting ? 'Deleting…' : 'Confirm'}
                                      </button>
                                      <button onClick={() => { setLiveGridEditConfirmDelete(false); setLiveGridEditDeleteError('') }}
                                        className="rounded bg-gray-100 px-3 py-1.5 text-sm font-semibold text-gray-600">
                                        Cancel
                                      </button>
                                      {liveGridEditDeleteError && <p className="w-full text-right text-sm font-medium text-red-600">{liveGridEditDeleteError}</p>}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                        <Fold title="Barcodes"><ItemBarcodes itemId={editItem.id} canUnlink={ownerLevel} /></Fold>
                      </div>
                    )}

                    {/* ── Photo ── */}
                    {ready && editItem && (
                      <Fold title={(editItem as { image_url?: string | null }).image_url ? 'Photo' : 'Photo: none yet'}><ItemPicture itemId={editItem.id} name={editItem.name} group={(editItem as { cf_group?: string | null }).cf_group ?? null} /></Fold>
                    )}

                    {!ready && <p className="py-6 text-center text-sm text-gray-500">{liveGridEditLoading ? 'Loading…' : 'Item not found'}</p>}
                    <div className="h-[max(1.5rem,env(safe-area-inset-bottom))]" />
                  </div>
                </div>
              </div>
            )
          })()}</>)
}

// "To fix on this item": the fix tasks that belong to this one item (missing price, cost, group, photo, negative stock, a cost jump, selling below cost...), at the top of its card, so everything about the item is in one place.
function ItemToFix({ h, item }: { h: HubCtx; item: NonNullable<HubCtx['liveAllItems'][number]> }) {
  const labels = itemAttentionFlags(item, h.liveDuplicateItemIds, h.liveUnlinkedNamedIds, h.liveServiceViolationIdSet, h.liveNetGainByItemId, h.liveEmptyRowCountByItemId, h.liveSoldBelowCostDatesByItemId, h.liveVcpJumpDatesByItemId, h.liveGmcTargetStock, h.liveGmcOpenOverage, h.liveLowConfidenceAliasIds, h.livePrezohoNotesIds).map(f => f.label.replace(/^[^A-Za-z0-9]+/, '').trim())
  const noPhoto = item.product_type !== 'service' && !(item as { image_url?: string | null }).image_url
  const all = noPhoto ? [...labels, 'NO PHOTO'] : labels
  const { data: cr } = useJson<{ rows?: { item_id: number; kind: string; note: string; by: string; at: string }[]; data?: { rows?: { item_id: number; kind: string; note: string; by: string; at: string }[] } }>('/api/item-confirmations', {})
  const mine = (cr?.rows ?? cr?.data?.rows ?? []).filter(c => c.item_id === item.id)
  const KIND: Record<string, string> = { vcp: 'VCP jump', loss: 'Loss', review: 'Review', dup: 'Duplicates', dead: 'Dead stock', short: 'Low stock', grpok: 'Group right', spok: 'Price right', acpeq: 'ACP = VCP' }
  const confirmedBox = mine.length > 0 ? (
    <div className="border-b border-gray-200 bg-sky-50 px-3 py-1.5">
      <p className="text-[11px] font-extrabold uppercase text-sky-800">Confirmed checks · {mine.length}</p>
      {mine.map(c => <p key={c.kind} className="text-[12px] leading-snug text-gray-700"><b>{KIND[c.kind] ?? c.kind}</b>: fine, {String(c.at).slice(0, 10)} by {c.by}{c.note ? ` (${c.note})` : ''}</p>)}
    </div>) : null
  if (all.length === 0) return <>{confirmedBox ?? null}<p className="border-b border-gray-200 bg-green-50 px-3 py-1.5 text-[12px] font-semibold text-green-800">Nothing to fix on this item.</p></>
  return (
    <>{confirmedBox}<div className="border-b border-gray-200 bg-red-50 px-3 py-2">
      <p className="text-[11px] font-extrabold uppercase text-red-700">To fix on this item · {all.length}</p>
      <div className="mt-1 flex flex-wrap gap-1">{all.map((l, i) => <span key={i} className="rounded-full bg-white px-2 py-0.5 text-[12px] font-semibold text-red-800 ring-1 ring-red-200">{l.toLowerCase().replace(/^./, c => c.toUpperCase())}</span>)}</div>
    </div></>
  )
}

// One folded section of Item 360: a title row that opens and closes what is under it.
function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="border-b border-gray-200">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm font-semibold text-gray-800">
        <span>{title}</span><span className="text-gray-400">{open ? '▾' : '▸'}</span>
      </button>
      {open && <div>{children}</div>}
    </div>
  )
}
