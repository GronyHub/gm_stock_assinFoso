'use client'
import { useEffect, useState } from 'react'

// An element by id, once it is on the page: lets a page put its small buttons into the head line above it (createPortal), so the head stays one line.
export function useSlot(id: string | undefined): HTMLElement | null {
  const [el, setEl] = useState<HTMLElement | null>(null)
  useEffect(() => { if (id) setEl(document.getElementById(id)) }, [id])
  return el
}
