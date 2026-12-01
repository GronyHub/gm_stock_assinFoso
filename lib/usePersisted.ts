'use client'
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'

// Like useState, but the value survives a refresh of the page (kept in this tab's session storage, so a closed tab starts fresh).
// It starts on the default and switches to the saved value a moment after load, so the server and the browser draw the same first page.
export function usePersisted<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [v, setV] = useState<T>(initial)
  const ready = useRef(false)
  useEffect(() => {
    try { const s = sessionStorage.getItem('gm:' + key); if (s != null) setV(JSON.parse(s) as T) } catch { /* private window */ }
    ready.current = true
  }, [key])
  useEffect(() => {
    if (!ready.current) return
    try { sessionStorage.setItem('gm:' + key, JSON.stringify(v)) } catch { /* private window */ }
  }, [key, v])
  return [v, setV]
}
