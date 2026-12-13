'use client'
import StaffAvatar from '@/components/StaffAvatar'

// The row of faces on the Waiting page: Everyone, then each person with their photo and the number of things waiting for them (red when something is due now).
export default function WaitingPeople({ names, person, self, roster, counts, nm, onPick }: { names: string[]; person: string; self: string; roster?: { username: string; photo_url?: string | null }[]; counts?: Record<string, { total: number; now: number }>; nm: (n: string | null) => string; onPick: (n: string) => void }) {
  return (
    <div role="tablist" aria-label="Whose tasks" className="flex min-w-0 flex-1 items-start gap-2 overflow-x-auto pb-0.5 pt-2">
      {['', ...names].map(n => {
        const on = person === n, c = n ? counts?.[n] : undefined, photo = n ? roster?.find(x => x.username.toLowerCase() === n)?.photo_url ?? null : null
        return (
          <button key={n || 'all'} type="button" role="tab" aria-selected={on} onClick={() => onPick(n)} className="flex w-[3.6rem] shrink-0 flex-col items-center gap-0.5">
            <span className="relative">
              {n ? <StaffAvatar name={n} url={photo} size={40} className={on ? 'ring-[3px] ring-blue-600' : 'ring-1 ring-gray-300'} /> : <span className={`inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#14213D] text-[18px] ${on ? 'ring-[3px] ring-blue-600' : 'ring-1 ring-gray-300'}`}>👥</span>}
              {c && c.total > 0 && <span className={`absolute -right-1.5 -top-1 min-w-[16px] rounded-full px-1 text-center text-[10px] font-bold leading-4 text-white ${c.now > 0 ? 'bg-red-600' : 'bg-amber-500'}`}>{c.total}</span>}
            </span>
            <span className={`max-w-full truncate text-[11px] font-bold ${on ? 'text-blue-700' : 'text-gray-700'}`}>{n ? nm(n) : 'Everyone'}</span>
            {n === self && <span className="-mt-0.5 text-[9px] font-semibold text-gray-500">me</span>}
          </button>)
      })}
    </div>
  )
}
