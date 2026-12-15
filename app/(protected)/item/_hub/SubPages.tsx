'use client'
import { useRef, useState, type ReactNode } from 'react'

// Two or more pages under one chip: a thin line of page names, and a left or right swipe moves to the next page.
// Used where chips were merged (Tasks and rules: Rules, To-dos, Questions; Guide: Guide, App info).
export default function SubPages({ pages }: { pages: { key: string; label: string; node: ReactNode }[] }) {
  const [i, setI] = useState(0)
  const start = useRef<{ x: number; y: number } | null>(null)
  const go = (n: number) => setI(Math.max(0, Math.min(pages.length - 1, n)))
  const cur = pages[i] ?? pages[0]
  return (
    <div
      onTouchStart={e => { const t = e.touches[0]; start.current = { x: t.clientX, y: t.clientY } }}
      onTouchEnd={e => {
        const s = start.current; start.current = null; if (!s) return
        const t = e.changedTouches[0]; const dx = t.clientX - s.x; const dy = t.clientY - s.y
        if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) go(i + (dx < 0 ? 1 : -1))
      }}
    >
      <div className="flex border-b border-gray-200 bg-gray-50">
        {pages.map((p, n) => (
          <button key={p.key} type="button" onClick={() => go(n)}
            className={`flex-1 px-2 py-1 text-[11px] font-bold ${n === i ? 'border-b-2 border-amber-500 text-[#14213D]' : 'text-gray-500'}`}>{p.label}</button>
        ))}
      </div>
      <div key={cur?.key}>{cur?.node}</div>
    </div>
  )
}
