'use client'
import { useMemo, useState } from 'react'
import ListEngine, { type EngineChip, type EngineCol, type EnginePage } from './ListEngine'
import { dash, how, useJson } from './HubListKit'
import TrainingRecords, { RecordTraining } from './TrainingRecords'
import TrainingSession from './TrainingSession'

// Training: one row per person. The owner and Joe see everyone; staff see only their own record. Pages: training given, quiz results, skills.
type P = { name: string; n: number; hours: number; last: string | null; tried: number; passed: number; known: number; levels: Record<string, number> }
const nm = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const daysAgo = (d: string | null) => (d ? Math.floor((Date.now() - new Date(d + 'T12:00:00').getTime()) / 86400000) : null)
const COLS: Record<string, EngineCol<P>> = {
  n: { label: 'Trainings', w: 56, tip: 'Trainings recorded', render: r => (r.n ? <span className="font-semibold text-gray-800">{r.n}</span> : <span className="font-bold text-red-600">0</span>), sort: r => r.n },
  hours: { label: 'Hours', w: 46, tip: 'Hours of training', render: r => (r.hours ? <span className="text-gray-800">{r.hours}</span> : dash), sort: r => r.hours },
  last: { align: 'left', label: 'Last', w: 76, tip: 'Date of the last training', render: r => (r.last ? <span className="text-gray-700">{r.last.slice(5)}</span> : dash), sort: r => r.last ?? '' },
  tried: { label: 'Quizzes', w: 52, tip: 'Task or rule quizzes taken', render: r => (r.tried ? <span className="text-gray-800">{r.tried}</span> : dash), sort: r => r.tried },
  passed: { label: 'Passed', w: 50, tip: 'Task or rule quizzes passed', render: r => (r.tried ? <span className={r.passed === r.tried ? 'font-semibold text-green-700' : 'font-semibold text-orange-600'}>{r.passed}/{r.tried}</span> : dash), sort: r => r.passed },
  known: { label: 'Skills', w: 48, tip: 'Skills they can do (level 2 or 3)', render: r => (r.known ? <span className="font-semibold text-blue-700">{r.known}</span> : dash), sort: r => r.known },
}
const PAGES: EnginePage[] = [
  { title: 'Training given', line: 'Tap a person to open their record.', keys: ['n', 'hours', 'last'], how: [how('Trainings', 'Trainings recorded for them.'), how('Hours', 'Hours of training.'), how('Last', 'Date of the last one.')] },
  { title: 'Quiz results', line: 'Task or rule quizzes taken in the app.', keys: ['tried', 'passed'], how: [how('Quizzes', 'Taken.'), how('Passed', 'Passed out of taken.')] },
  { title: 'Skills', line: 'Skills they can do on their own.', keys: ['known'], how: [how('Skills', 'Skills at level 2 (can do it) or 3 (can teach it).')] },
]
const fix = (title: string, line: string, keys: string[]): EnginePage => ({ title, line, keys, how: [] })
const CHIPS: EngineChip<P>[] = [
  { key: 'none', kind: 'flag', label: 'No training', test: r => r.n === 0, fix: fix('No training recorded', 'Nothing recorded for them yet.', ['n', 'known']) },
  { key: 'stale', kind: 'flag', label: 'Over 90 days', test: r => { const d = daysAgo(r.last); return d != null && d > 90 }, sort: { key: 'last', dir: 1 }, fix: fix('No training for 90 days', 'Oldest first.', ['last', 'n']) },
  { key: 'failed', kind: 'flag', label: 'Quiz not passed', test: r => r.tried > r.passed, fix: fix('Quizzes not passed', 'They need more help.', ['passed', 'tried']) },
]

export default function HubTrainingList({ mgr, me }: { mgr: boolean; me: string }) {
  const { data, loading, reload } = useJson<{ people: P[] }>(mgr ? '/api/trainings?summary=1' : '/api/trainings?summary=0', { people: [] })
  const rows = useMemo(() => (data?.people ?? []).slice().sort((a, b) => a.name.localeCompare(b.name)), [data])
  const [sel, setSel] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [view, setView] = useState<'session' | 'records'>('session')
  if (!mgr) return <div className="h-full overflow-y-auto"><p className="px-3 pt-3 text-[15px] font-bold text-[#14213D]">🎓 My training</p><TrainingSession readOnlyFor={me} /><TrainingRecords person={me} canRecord={false} /></div>
  const toggle = <div className="flex shrink-0 gap-1">{([['session', 'Session'], ['records', 'Records']] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setView(k)} className={`!min-h-0 h-6 rounded-full px-3 text-[11px] font-bold leading-6 ${view === k ? 'bg-white text-[#14213D]' : 'border border-white/60 text-white'}`}>{l}</button>)}</div>
  if (view === 'session') return <div className="flex h-full flex-col"><div className="flex items-center gap-2 bg-slate-800 px-3 py-1 text-white"><span className="min-w-0 flex-1 text-[13px] font-bold">🎓 Training session</span>{toggle}</div><div className="min-h-0 flex-1 overflow-y-auto"><TrainingSession /></div></div>
  return (
    <>
      <ListEngine<P> lawsArea="staff" persistKey="training" rows={rows} rowKey={r => r.name} leftHeader="Person" leftWidth={100} leftSort={r => r.name}
        leftCell={r => <span className="min-w-0 truncate pl-2 pr-1 font-semibold text-blue-700">{nm(r.name)}</span>} cols={COLS} pages={PAGES} chips={CHIPS} chipsOneLine searchText={r => r.name}
        onRowClick={r => setSel(r.name)} edgeClass={r => (r.n === 0 ? 'border-l-red-400' : 'border-l-transparent')}
        titleExtra={<span className="flex items-center gap-1">{toggle}<button type="button" onClick={() => setAdding(true)} className="chip-sm shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#14213D]">＋ Record</button></span>}
        emptyText={loading ? 'Loading…' : 'Nobody to show.'} />
      {(sel || adding) && (
        <div className="fixed inset-0 z-[90] flex items-end bg-black/40" onClick={() => { setSel(null); setAdding(false); reload() }}>
          <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-white pb-3 shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-2 px-3 pt-3"><p className="text-[15px] font-bold text-gray-900">🎓 {sel ? `${nm(sel)}'s training` : 'Record a training'}</p><button type="button" onClick={() => { setSel(null); setAdding(false); reload() }} className="rounded-full bg-gray-100 px-3 py-1 text-[13px] font-semibold text-gray-700">Close</button></div>
            {sel ? <TrainingRecords person={sel} canRecord /> : <div className="p-2"><RecordTraining people={rows.map(r => r.name)} onDone={() => { setAdding(false); reload() }} /></div>}
          </div>
        </div>
      )}
    </>
  )
}
