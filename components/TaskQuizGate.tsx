'use client'
import { useEffect, useState } from 'react'

// The quiz cover (21 Dec 2026): a task the owner set to need a quiz after it is missed too often. The app is covered until the quiz is passed (pass mark 75%).
type Owed = { lawId: number; label: string; misses: number; n: number; days: number; questions: { q: string; options: string[] }[] }
type Res = { passed: boolean; score: number; total: number; results: { correct: boolean; why: string }[] }
export default function TaskQuizGate() {
  const [owed, setOwed] = useState<Owed[]>([])
  const [answers, setAnswers] = useState<number[]>([])
  const [res, setRes] = useState<Res | null>(null)
  const [busy, setBusy] = useState(false)
  const check = () => {
    if (window.location.pathname.startsWith('/login')) return
    fetch('/api/task-quiz', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(j => setOwed((((j?.data ?? j)?.owed) as Owed[] | undefined) ?? [])).catch(() => {})
  }
  useEffect(() => {
    check()
    const t = setInterval(check, 5 * 60000), v = () => { if (document.visibilityState === 'visible') check() }
    document.addEventListener('visibilitychange', v)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', v) }
  }, [])
  const q = owed[0]
  if (!q) return null
  async function submit() {
    setBusy(true)
    const r = await fetch('/api/task-quiz', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lawId: q.lawId, answers }) }).catch(() => null)
    const j = await r?.json().catch(() => null); setBusy(false)
    const d = (j?.data ?? j) as Res | null
    if (!r?.ok || !d) return
    if (d.passed) { setRes(null); setAnswers([]); check() } else setRes(d)
  }
  const ready = answers.filter(a => a != null).length >= q.questions.length
  return (
    <div className="fixed inset-0 z-[125] flex items-center justify-center bg-indigo-950/90 p-3 print:hidden">
      <div className="max-h-[94vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-3xl bg-white p-4">
        <p className="text-lg font-extrabold text-indigo-800">📝 A quiz before you carry on</p>
        <p className="text-sm text-gray-700">You missed “{q.label}” {q.misses} time{q.misses === 1 ? '' : 's'} in the last {q.days} days. Pass this short quiz to use the app again. The pass mark is 75%.</p>
        {res && !res.passed && <p className="rounded-xl bg-red-50 p-2 text-sm font-bold text-red-700">Not passed: {res.score} of {res.total} right. Read the notes and try again.</p>}
        {q.questions.map((qq, i) => (
          <div key={i}>
            <p className="text-sm font-semibold text-gray-900">{i + 1}. {qq.q}</p>
            <div className="mt-1 space-y-1">{qq.options.map((o, j) => (
              <button key={j} type="button" disabled={busy} onClick={() => { setRes(null); setAnswers(a => { const n = [...a]; n[i] = j; return n }) }} className={`block w-full rounded-lg border-2 p-2 text-left text-sm ${answers[i] === j ? 'border-indigo-500 bg-indigo-50' : 'border-gray-200'}`}>{o}</button>))}</div>
            {res && !res.results[i]?.correct && res.results[i]?.why && <p className="mt-1 text-[12px] text-red-700">✗ {res.results[i].why}</p>}
          </div>))}
        <button type="button" disabled={!ready || busy} onClick={() => void submit()} className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white disabled:opacity-40">{busy ? 'Marking…' : 'Submit the answers'}</button>
      </div>
    </div>
  )
}
