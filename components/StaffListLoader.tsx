'use client'
import { useEffect } from 'react'
import { ACTIVE_STAFF, FORMER_STAFF, setStaffLists } from '@/lib/staffList'

// Reads the owner's staff list (139) once the app opens. If it differs from the list built into the app, the page reloads once so every screen shows the same people.
// The reload is remembered for the session, so it cannot loop.
export default function StaffListLoader() {
  useEffect(() => {
    let live = true
    fetch('/api/staff-list', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then((j: { active?: string[]; former?: string[] } | null) => {
      if (!live || !j?.active?.length) return
      const same = JSON.stringify(j.active) === JSON.stringify(ACTIVE_STAFF) && JSON.stringify(j.former ?? []) === JSON.stringify(FORMER_STAFF)
      if (same) return
      setStaffLists(j.active, j.former ?? [])
      const key = 'staff-list-applied'
      const tag = JSON.stringify(j.active)
      if (sessionStorage.getItem(key) !== tag) { sessionStorage.setItem(key, tag); window.location.reload() }
    }).catch(() => {})
    return () => { live = false }
  }, [])
  return null
}
