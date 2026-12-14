// The clock-in sanctions that hold a person out until they have caught up (last week's targets, a passed deadline). The time spent locked out is the sanction,
// so a supervisor clock-in must not quietly cancel it: only the owner can clock a locked person in, after a warning (14 Dec 2026).
export async function clockLockMessage(who: string): Promise<string | null> {
  const cu = await (await import('@/lib/catchup')).catchupClockInMessage(who).catch(() => null)
  if (cu) return cu
  return (await (await import('@/lib/deadlines')).deadlineClockInMessage(who).catch(() => null)) ?? null
}
