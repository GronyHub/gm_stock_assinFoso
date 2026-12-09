'use client'
import { useEffect, useState } from 'react'
import TaskRuleCard from './TaskRuleCard'
import type { FullLaw } from '../../laws/LawsClient'

// Mounted once in the hub: any ⓘ in the app can ask for a task's or rule's card (see openTaskCard in components/TaskTile.tsx).
export default function TaskRuleCardHost() {
  const [law, setLaw] = useState<FullLaw | null>(null)
  useEffect(() => {
    (window as unknown as { __taskCardHost?: boolean }).__taskCardHost = true
    const f = (e: Event) => {
      const id = (e as CustomEvent<{ lawId: number }>).detail?.lawId; if (!id) return
      void fetch(`/api/page-laws?id=${id}`, { cache: 'no-store' }).then(r => r.json()).then(d => { const row = (Array.isArray(d) ? d : d?.data ?? [])[0]; if (row) setLaw(row as FullLaw) }).catch(() => {})
    }
    window.addEventListener('open-task-card', f)
    return () => { window.removeEventListener('open-task-card', f); (window as unknown as { __taskCardHost?: boolean }).__taskCardHost = false }
  }, [])
  return law ? <TaskRuleCard law={law} onClose={() => setLaw(null)} /> : null
}
