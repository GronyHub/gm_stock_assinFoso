'use client'
import { useEffect, useState } from 'react'
import StaffAvatar from '@/components/StaffAvatar'

// Another person's profile, read-only, for the owner and Joe (on that person's page). Changing it is the person's own job; a forgotten PIN is reset on the PIN chip.
type U = { username: string; display_name: string | null; email: string | null; role: string | null; created_at?: string | null; active?: boolean | null; photo_url?: string | null }
export default function PersonProfileView({ who }: { who: string }) {
  const [u, setU] = useState<U | null | undefined>(undefined)
  useEffect(() => {
    let live = true
    fetch('/api/users', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => { const rows = (Array.isArray(j) ? j : j?.data) as U[] | undefined; if (live) setU(rows?.find(x => x.username.toLowerCase() === who.toLowerCase()) ?? null) }).catch(() => { if (live) setU(null) })
    return () => { live = false }
  }, [who])
  if (u === undefined) return <p className="p-3 text-[12px] text-gray-500">Loading…</p>
  if (!u) return <p className="p-3 text-[12px] text-gray-500">No profile found.</p>
  const row = (k: string, v: string | null | undefined) => <div className="grid grid-cols-[6rem_1fr] border-t border-gray-100 px-2 py-1 text-[12px]"><span className="font-semibold text-gray-500">{k}</span><span className="text-gray-900">{v || '—'}</span></div>
  return (
    <div className="bg-white">
      <div className="flex items-center gap-2 px-2 py-2"><StaffAvatar name={u.display_name || u.username} url={u.photo_url ?? null} size={44} /><div><p className="text-[14px] font-bold text-gray-900">{u.display_name || u.username}</p><p className="text-[11px] text-gray-500">Read only. They change their own profile.</p></div></div>
      {row('Username', u.username)}{row('Role', u.role)}{row('Email', u.email)}{row('Since', u.created_at ? String(u.created_at).slice(0, 10) : '')}{row('Account', u.active === false ? 'Not active' : 'Active')}
    </div>
  )
}
