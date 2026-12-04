'use client'
import { useCallback, useEffect, useState } from 'react'
import { TRAINING_KINDS } from '@/lib/trainingKinds'

// One person's training: the records (entered by hand, plus quiz results the app already holds), their skills, and, for the owner and Joe, a form to record a new training.
type Rec = { id: string; day: string; topic: string; kind: string; law_id: number | null; trainer: string | null; hours: number | null; result: string | null; notes: string | null; auto: boolean }
const nm = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const LEVELS = ['Not yet', 'Learning', 'Can do it', 'Can teach it']
const kindLabel = (k: string) => TRAINING_KINDS.find(x => x[0] === k)?.[1] ?? k
const today = () => new Date().toISOString().slice(0, 10)

export function RecordTraining({ person, lawId, lawTitle, people, onDone }: { person?: string; lawId?: number; lawTitle?: string; people?: string[]; onDone: () => void }) {
  const [staff, setStaff] = useState(person ?? '')
  const [topic, setTopic] = useState(lawTitle ?? '')
  const [kind, setKind] = useState('coaching')
  const [day, setDay] = useState(today())
  const [hours, setHours] = useState('')
  const [result, setResult] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const save = async () => {
    setBusy(true); setErr('')
    const r = await fetch('/api/trainings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ staff, topic, kind, day, hours, result, notes, law_id: lawId }) }).catch(() => null)
    setBusy(false)
    if (r && r.ok) { setTopic(lawTitle ?? ''); setHours(''); setResult(''); setNotes(''); onDone() } else setErr(((await r?.json().catch(() => null))?.error as string) || 'Could not save. Check who and what.')
  }
  const inp = 'rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-[13px]'
  return (
    <div className="space-y-1.5 rounded-xl border border-blue-200 bg-blue-50 p-2.5">
      <p className="text-[12px] font-bold uppercase text-blue-800">Record a training</p>
      {!person && <select value={staff} onChange={e => setStaff(e.target.value)} className={inp + ' w-full'}><option value="">Who was trained?</option>{(people ?? []).map(p => <option key={p} value={p}>{nm(p)}</option>)}</select>}
      <input value={topic} onChange={e => setTopic(e.target.value)} placeholder="What was the training about?" className={inp + ' w-full'} />
      <div className="flex gap-1.5">
        <select value={kind} onChange={e => setKind(e.target.value)} className={inp + ' min-w-0 flex-1'}>{TRAINING_KINDS.filter(k => k[0] !== 'quiz').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input type="date" value={day} onChange={e => setDay(e.target.value)} className={inp + ' min-w-0 flex-1'} />
      </div>
      <div className="flex gap-1.5">
        <input value={hours} onChange={e => setHours(e.target.value)} inputMode="decimal" placeholder="Hours" className={inp + ' w-20'} />
        <input value={result} onChange={e => setResult(e.target.value)} placeholder="Result (passed, 8/10, needs more practice)" className={inp + ' min-w-0 flex-1'} />
      </div>
      <input value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notes (optional)" className={inp + ' w-full'} />
      {err && <p className="text-[12px] font-semibold text-red-600">{err}</p>}
      <button type="button" disabled={busy || !staff || !topic.trim()} onClick={save} className="w-full rounded-lg bg-blue-600 py-2 text-[14px] font-bold text-white disabled:opacity-40">{busy ? 'Saving…' : 'Save training'}</button>
    </div>
  )
}

export default function TrainingRecords({ person, canRecord, lawId, lawTitle, hideSkills }: { person: string; canRecord: boolean; lawId?: number; lawTitle?: string; hideSkills?: boolean }) {
  const [rows, setRows] = useState<Rec[] | null>(null)
  const [skills, setSkills] = useState<{ skills: string[]; levels: Record<string, number> } | null>(null)
  const [adding, setAdding] = useState(false)
  const load = useCallback(async () => {
    const q = `staff=${encodeURIComponent(person)}${lawId ? `&law=${lawId}` : ''}`
    const r = await fetch('/api/trainings?' + q).then(x => x.json()).catch(() => null)
    setRows(r?.data?.rows ?? r?.rows ?? [])
    if (!lawId && !hideSkills) { const s = await fetch('/api/staff-skills?staff=' + encodeURIComponent(person)).then(x => x.json()).catch(() => null); setSkills(s?.data ?? s ?? null) }
  }, [person, lawId, hideSkills])
  useEffect(() => { void load() }, [load])
  const setLevel = async (skill: string, level: number) => {
    setSkills(s => s && { ...s, levels: { ...s.levels, [skill]: level } })
    await fetch('/api/staff-skills', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ staff: person, skill, level }) }).catch(() => null)
  }
  const del = async (id: string) => { if (!confirm('Delete this training record?')) return; await fetch('/api/trainings?id=' + id, { method: 'DELETE' }).catch(() => null); void load() }
  const hours = (rows ?? []).reduce((s, r) => s + (r.hours ?? 0), 0)
  return (
    <div className="space-y-2 p-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] text-gray-600">{rows ? `${rows.filter(r => !r.auto).length} training${rows.filter(r => !r.auto).length === 1 ? '' : 's'}${hours ? ` · ${hours}h` : ''}${rows.some(r => r.auto) ? ` · ${rows.filter(r => r.auto).length} quiz result${rows.filter(r => r.auto).length === 1 ? '' : 's'}` : ''}` : 'Loading…'}</p>
        {canRecord && <button type="button" onClick={() => setAdding(a => !a)} className="shrink-0 rounded-full bg-blue-600 px-3 py-1 text-[12px] font-bold text-white">{adding ? 'Close' : '＋ Record training'}</button>}
      </div>
      {canRecord && adding && <RecordTraining person={person} lawId={lawId} lawTitle={lawTitle} onDone={() => { setAdding(false); void load() }} />}
      {rows && rows.length === 0 && <p className="py-4 text-center text-[13px] text-gray-400">No training recorded yet.</p>}
      <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
        {(rows ?? []).map(r => (
          <div key={r.id} className="flex items-start gap-2 px-2.5 py-1.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-gray-900">{r.topic}</p>
              <p className="text-[11px] text-gray-500">{r.day} · {kindLabel(r.kind)}{r.trainer ? ` · by ${nm(r.trainer)}` : ''}{r.hours ? ` · ${r.hours}h` : ''}{r.result ? ` · ${r.result}` : ''}</p>
              {r.notes && <p className="text-[11px] text-gray-600">{r.notes}</p>}
            </div>
            {canRecord && !r.auto && <button type="button" onClick={() => del(r.id)} className="shrink-0 text-[12px] font-bold text-red-500" aria-label="Delete">✕</button>}
          </div>
        ))}
      </div>
      {skills && (
        <div>
          <p className="mb-1 text-[12px] font-bold uppercase text-gray-500">Skills</p>
          <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
            {skills.skills.map(s => { const lv = skills.levels[s] ?? 0; return (
              <div key={s} className="flex items-center justify-between gap-2 px-2.5 py-1">
                <span className="text-[12px] text-gray-800">{s}</span>
                {canRecord
                  ? <span className="flex gap-0.5">{LEVELS.map((l, i) => <button key={l} type="button" title={l} onClick={() => setLevel(s, i)} className={`h-6 w-6 rounded text-[11px] font-bold ${lv === i ? (i === 0 ? 'bg-gray-400 text-white' : i === 1 ? 'bg-amber-500 text-white' : i === 2 ? 'bg-green-600 text-white' : 'bg-blue-700 text-white') : 'bg-gray-100 text-gray-500'}`}>{i}</button>)}</span>
                  : <span className={`text-[11px] font-semibold ${lv >= 2 ? 'text-green-700' : lv === 1 ? 'text-amber-600' : 'text-gray-400'}`}>{LEVELS[lv]}</span>}
              </div>) })}
          </div>
          {canRecord && <p className="mt-1 text-[11px] text-gray-500">0 not yet · 1 learning · 2 can do it · 3 can teach it</p>}
        </div>
      )}
    </div>
  )
}

// On a law's sheet: who has been trained on this law, and a way to record training for it (the owner and Joe).
export function LawTraining({ lawId, title }: { lawId: number; title: string }) {
  const [rows, setRows] = useState<(Rec & { staff?: string })[] | null>(null)
  const [people, setPeople] = useState<string[] | null>(null)
  const [adding, setAdding] = useState(false)
  const load = useCallback(async () => {
    const s = await fetch('/api/trainings?summary=1').then(x => x.json()).catch(() => null)
    const names: string[] = (s?.people ?? []).map((p: { name: string }) => p.name)
    setPeople(names)
    const all = await Promise.all(names.map(n => fetch(`/api/trainings?staff=${encodeURIComponent(n)}&law=${lawId}`).then(x => x.json()).then(j => (j.rows ?? []).map((r: Rec) => ({ ...r, staff: n }))).catch(() => [])))
    setRows(all.flat())
  }, [lawId])
  useEffect(() => { void load() }, [load])
  const trained = Array.from(new Set((rows ?? []).map(r => r.staff!)))
  if (people && people.length === 0) return null
  return (
    <div className="mt-3 rounded-xl border border-gray-200 p-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-bold uppercase text-gray-500">🎓 Training on this law</p>
        <button type="button" onClick={() => setAdding(a => !a)} className="rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white">{adding ? 'Close' : '＋ Record training'}</button>
      </div>
      <p className="mt-1 text-[12px] text-gray-700">{rows == null ? 'Loading…' : trained.length ? `Trained: ${trained.map(nm).join(', ')}` : 'Nobody trained on this law yet.'}{rows && people && people.length > trained.length && trained.length ? ` · Not yet: ${people.filter(p => !trained.includes(p)).map(nm).join(', ')}` : ''}</p>
      {adding && <div className="mt-2"><RecordTraining lawId={lawId} lawTitle={title} people={people ?? []} onDone={() => { setAdding(false); void load() }} /></div>}
    </div>
  )
}
