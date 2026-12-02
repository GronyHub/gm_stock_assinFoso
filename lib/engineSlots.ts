'use client'
import { useSyncExternalStore } from 'react'

// Two places inside a list (the front of its chip line, and the right of its title strip) where the page's own controls can sit, so the toolbar row above the list is not needed.
// The list registers the elements; a toolbar renders its controls into them with a portal. Its state stays where it was; only where it is drawn changes.
const els: Record<string, HTMLElement | null> = {}
const subs = new Set<() => void>()
export function setSlotEl(key: string, el: HTMLElement | null) {
  if (els[key] === el) return
  els[key] = el
  subs.forEach(f => f())
}
export const useSlotEl = (key: string): HTMLElement | null =>
  useSyncExternalStore(cb => { subs.add(cb); return () => { subs.delete(cb) } }, () => els[key] ?? null, () => null)
