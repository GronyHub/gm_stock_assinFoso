'use client'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { areaForGuide } from '@/lib/lawAreas'

// The Laws page of a Cash page: a sheet over the page with the page's laws. Each law carries its own record (done, not done, violations) and a Record violation button.

export function LawsSheet({ label, onClose }: { areaKey: string; label: string; onClose: () => void }) {
  // (226, 2 Jan 2027) The card view is retired: the page's tasks and rules are read in the Rules and tasks table. This opens that table and closes the sheet.
  useEffect(() => { window.dispatchEvent(new CustomEvent('open-rules', { detail: label })); onClose() }, [label, onClose])
  return null
}

// The "📜 Laws" button on a Cash page.
export default function PageGuide({ page }: { page: string }) {
  const area = areaForGuide(page)
  const [open, setOpen] = useState(false)
  if (!area) return null
  return (<>
    <button type="button" onClick={() => { const d = { area: area.key, handled: false }; window.dispatchEvent(new CustomEvent('open-todo', { detail: d })); if (!d.handled) setOpen(true) }} title={`The To do table of ${area.label}: its tasks and rules, with their settings`} aria-label="To do"
      className="shrink-0 rounded-lg bg-indigo-50 px-2 py-1 text-[12px] font-bold text-indigo-700 hover:bg-indigo-100">📜<span className="max-sm:hidden"> To do</span></button>
    {open && <LawsSheet areaKey={area.key} label={area.label} onClose={() => setOpen(false)} />}
  </>)
}
