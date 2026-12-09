'use client'
import dynamic from 'next/dynamic'
import { useSession } from 'next-auth/react'
import { isOwnerLevel } from '@/lib/roles'

// A page's laws drawn inside the page (no frame), so a swipe works anywhere on them. The same laws list the Laws pages use, narrowed to the one area.
const LawsClient = dynamic(() => import('../../laws/LawsClient'), { ssr: false, loading: () => <p className="p-6 text-center text-sm text-gray-400">Loading the tasks and rules…</p> })

export default function HubLawsInline({ area }: { area: string }) {
  const { data: session } = useSession()
  return <LawsClient key={area} canManage={isOwnerLevel(session?.user as never)} initial={{ embedded: true, tile: area, subs: [], assign: '', nolaw: false, inline: true }} />
}
