'use client'
import { useEffect, useState } from 'react'
import type { Analytics, Series } from '@/lib/analyticsData'

// A page's detailed analytics with trends, drawn from /api/analytics-detail: what the data says in words, the key figures (each with its change against the period before), trend charts
// (the last bar is marked, the dashed line is the average, the amber line is the trend), and ranked tables whose last column shows each row's movement.
const fmt = (n: number, unit: Series['unit']) => (unit === '₵' ? `₵${Math.round(n).toLocaleString('en-GB')}` : unit === '%' ? `${Math.round(n * 10) / 10}%` : unit === 'h' ? `${Math.round(n)}h` : Math.round(n * 10) / 10 === n ? n.toLocaleString('en-GB') : (Math.round(n * 10) / 10).toLocaleString('en-GB'))
const short = (n: number, unit: Series['unit']) => { const a = Math.abs(n); const s = a >= 1e6 ? `${Math.round(a / 1e5) / 10}m` : a >= 1e4 ? `${Math.round(a / 1e3)}k` : a >= 1e3 ? `${Math.round(a / 100) / 10}k` : String(Math.round(a * 10) / 10); return `${n < 0 ? '−' : ''}${unit === '₵' ? '₵' : ''}${s}` }
const tone = (d: number | null | undefined, good?: 'up' | 'down') => (d == null || Math.abs(d) < 0.5 ? 'text-gray-500' : (d > 0) === (good !== 'down') ? 'text-green-700' : 'text-red-600')

function Chart({ s }: { s: Series }) {
  const pts = s.points, n = pts.length
  if (!n) return null
  const vals = pts.map(p => p.y), max = Math.max(1, ...vals), min = Math.min(0, ...vals), range = max - min || 1
  const W = 340, H = 110, padL = 2, padB = 14, padT = 8, bw = (W - padL) / n
  const y = (v: number) => padT + (1 - (v - min) / range) * (H - padT - padB)
  const avg = vals.reduce((a, b) => a + b, 0) / n
  // Least-squares trend line.
  const xm = (n - 1) / 2; let num = 0, den = 0; vals.forEach((v, i) => { num += (i - xm) * (v - avg); den += (i - xm) ** 2 })
  const k = den ? num / den : 0, b0 = avg - k * xm
  const lastV = vals[n - 1], prevV = vals[n - 2]
  const d = prevV ? Math.round(((lastV - prevV) / Math.abs(prevV)) * 1000) / 10 : null
  const labelEvery = Math.ceil(n / 8)
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-2">
      <div className="mb-0.5 flex items-start justify-between gap-2">
        <p className="min-w-0 text-[12px] font-bold text-gray-800">{s.title}</p>
        <p className="shrink-0 text-right text-[11px] leading-tight text-gray-600"><b className="text-[13px] text-gray-900">{fmt(lastV, s.unit)}</b>{d != null && <span className={`ml-1 font-semibold ${tone(d)}`}>{d > 0 ? '▲' : d < 0 ? '▼' : ''}{Math.abs(d)}%</span>}<br />avg {fmt(avg, s.unit)}</p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={s.title}>
        {[0.25, 0.5, 0.75].map(f => <line key={f} x1={0} x2={W} y1={padT + f * (H - padT - padB)} y2={padT + f * (H - padT - padB)} stroke="#eef0f3" strokeWidth="1" />)}
        {min < 0 && <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="#cbd0d8" strokeWidth="1" />}
        {s.kind === 'bar'
          ? pts.map((p, i) => { const top = y(Math.max(p.y, 0)), bot = y(Math.min(p.y, 0)); return <rect key={i} x={padL + i * bw + bw * 0.12} y={top} width={bw * 0.76} height={Math.max(1, bot - top)} rx="1.5" fill={i === n - 1 ? '#14213D' : p.y < 0 ? '#e0a1a1' : '#9fb3d1'}><title>{`${p.x}: ${fmt(p.y, s.unit)}`}</title></rect> })
          : <polyline fill="none" stroke="#14213D" strokeWidth="1.6" strokeLinejoin="round" points={pts.map((p, i) => `${padL + i * bw + bw / 2},${y(p.y)}`).join(' ')} />}
        {s.kind === 'line' && pts.map((p, i) => (i === n - 1 ? <circle key={i} cx={padL + i * bw + bw / 2} cy={y(p.y)} r="2.6" fill="#14213D" /> : null))}
        <line x1={padL} x2={W} y1={y(avg)} y2={y(avg)} stroke="#7b8494" strokeWidth="1" strokeDasharray="3 3" />
        {n >= 4 && <line x1={padL + bw / 2} x2={padL + (n - 1) * bw + bw / 2} y1={y(b0)} y2={y(b0 + k * (n - 1))} stroke="#d98a00" strokeWidth="1.6" />}
        {pts.map((p, i) => (i % labelEvery === 0 || i === n - 1 ? <text key={i} x={padL + i * bw + bw / 2} y={H - 3} textAnchor="middle" fontSize="7.5" fill="#6b7280">{p.x}</text> : null))}
        <text x={W - 1} y={padT + 3} textAnchor="end" fontSize="8" fill="#6b7280">{short(max, s.unit)}</text>
      </svg>
      {s.note && <p className="text-[11px] text-gray-600">{s.note}</p>}
    </div>
  )
}

const cellTone = (c: string) => (/^[+−]\d/.test(c) ? (c.startsWith('+') ? 'text-green-700' : 'text-red-600') : c === '▲' ? 'text-red-600' : c === '▼' ? 'text-green-700' : '')

export default function PageAnalytics({ page, goodRising }: { page: string; goodRising?: boolean }) {
  const [d, setD] = useState<Analytics | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    let live = true
    setD(null); setErr('')
    void fetch(`/api/analytics-detail?page=${encodeURIComponent(page)}`, { cache: 'no-store' }).then(r => (r.ok ? r.json() : Promise.reject())).then(j => { if (live) setD(j) }).catch(() => { if (live) setErr('Could not load the analytics. Try again in a moment.') })
    return () => { live = false }
  }, [page])
  void goodRising
  if (err) return <p className="p-6 text-center text-sm text-red-600">{err}</p>
  if (!d) return <p className="p-6 text-center text-sm text-gray-400">Reading the data…</p>
  return (
    <div className="space-y-3 px-2 pb-28 pt-2">
      {d.notes.length > 0 && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-2.5">
          <p className="mb-1 text-[11px] font-extrabold uppercase tracking-wide text-indigo-900">What the data says</p>
          <ul className="list-disc space-y-0.5 pl-4 text-[12.5px] leading-snug text-gray-900">{d.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
        </div>
      )}
      <div className="grid grid-cols-2 gap-1.5">
        {d.kpis.map((k, i) => (
          <div key={i} className="rounded-xl border border-gray-200 bg-white px-2.5 py-1.5">
            <p className="text-[10.5px] font-bold uppercase tracking-wide text-gray-500">{k.label}</p>
            <p className="text-[18px] font-extrabold leading-tight text-gray-900">{k.value}{k.delta != null && <span className={`ml-1.5 text-[12px] font-bold ${tone(k.delta, k.good)}`}>{k.delta > 0 ? '▲' : k.delta < 0 ? '▼' : ''}{Math.abs(k.delta)}%</span>}</p>
            {k.sub && <p className="text-[11px] text-gray-500">{k.sub}</p>}
          </div>
        ))}
      </div>
      <div className="space-y-2">{d.series.map(s => <Chart key={s.key} s={s} />)}</div>
      {d.tables.map(t => (
        <div key={t.title} className="overflow-hidden rounded-xl border border-gray-200 bg-white">
          <p className="bg-gray-50 px-2.5 py-1.5 text-[12px] font-bold text-gray-800">{t.title}</p>
          {t.rows.length === 0 ? <p className="px-2.5 py-3 text-center text-[12px] text-gray-400">Nothing to show.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-max text-[11.5px] tabular-nums">
                <thead><tr className="border-b border-gray-200 text-gray-500">{t.columns.map((c, i) => <th key={i} className={`whitespace-nowrap px-2 py-1 font-bold ${i === 0 ? 'text-left' : 'text-right'}`}>{c}</th>)}</tr></thead>
                <tbody>{t.rows.map((r, ri) => <tr key={ri} className="border-b border-gray-100 last:border-0">{r.map((c, i) => <td key={i} className={`px-2 py-1 ${i === 0 ? 'max-w-[170px] truncate text-left font-semibold text-gray-900' : `whitespace-nowrap text-right text-gray-800 ${cellTone(c)}`}`}>{c}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
          {t.note && <p className="px-2.5 py-1 text-[11px] text-gray-500">{t.note}</p>}
        </div>
      ))}
      <p className="text-center text-[11px] text-gray-400">Read from the data {d.updated ? new Date(d.updated).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''}. Bars: the last one is dark; dashed line: the average; amber line: the trend.</p>
    </div>
  )
}
