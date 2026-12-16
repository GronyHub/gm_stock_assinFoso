// The developer's system checks (16 Dec 2026): what is unfinished in the task and rule book itself. Each is computed fresh, never stored, so a finding disappears the
// moment it is fixed. Every check is an owner setting (on or off, and its days); a finding can be snoozed. They show in Guide > App tasks > System checks.
export type AuditCfg = Record<string, { on: boolean; days: number }>
export const AUDIT_CHECKS: { key: string; label: string; what: string; daysLabel?: string; days?: number }[] = [
  { key: 'not_assigned', label: 'Not assigned', what: 'A live task or fix task that nobody owns (no who on the task, and no position or share set for its fix task).' },
  { key: 'no_schedule', label: 'No schedule', what: 'A recurring task with no how often, time of day or minutes, so it never reaches anyone\'s list.' },
  { key: 'no_deadline', label: 'No deadline', what: 'A live task with no deadline set, once it is older than the days below.', daysLabel: 'older than (days)', days: 7 },
  { key: 'never_done', label: 'Never done', what: 'A recurring task nobody ticked in the last days below.', daysLabel: 'not ticked for (days)', days: 30 },
  { key: 'draft', label: 'Draft waiting', what: 'A drafted task or rule that was never approved, so it is not in force.' },
]
export const DEFAULT_AUDIT: AuditCfg = Object.fromEntries(AUDIT_CHECKS.map(c => [c.key, { on: true, days: c.days ?? 0 }]))
export const cleanAudit = (b: unknown): AuditCfg => {
  const o = (b && typeof b === 'object' ? b : {}) as AuditCfg
  return Object.fromEntries(AUDIT_CHECKS.map(c => { const v = o[c.key]; return [c.key, { on: v?.on !== false, days: Math.min(3650, Math.max(0, Math.round(Number(v?.days ?? c.days ?? 0)) || 0)) }] }))
}
