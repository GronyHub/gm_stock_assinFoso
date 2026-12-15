// Contracts of employment (15 Dec 2026). The owner and Joe fill each person's Terms as fields; the app writes the contract from them and the
// shop's Conditions of service (the same for everyone). Each change makes a new version, which the staff member accepts and the owner or Joe
// countersigns. Payslips read the rate and allowances from the accepted Terms.
// Not legal advice: the wording is a plain template to be read once by a Ghanaian employment lawyer or labour officer.
export type Terms = {
  job_title: string; start_date: string; contract_end: string; probation_end: string
  rate_per_hour: string; overtime_rate: string; duty_allowance: string; data_allowance: string; childcare_allowance: string; ssnit: string
  work_days: string; work_hours: string; days_off: string; leave_days: string; notice: string; pay_day: string
}
export const EMPTY_TERMS: Terms = {
  job_title: '', start_date: '', contract_end: '', probation_end: '', rate_per_hour: '', overtime_rate: '', duty_allowance: '', data_allowance: '', childcare_allowance: '',
  ssnit: 'Yes', work_days: 'Monday to Saturday, as on the rota', work_hours: 'As on the rota', days_off: 'As on the rota', leave_days: '15 working days a year', notice: 'Two weeks in writing', pay_day: 'The last working day of the month',
}
export const TERM_FIELDS: { key: keyof Terms; label: string; hint?: string; type?: 'date' }[] = [
  { key: 'job_title', label: 'Job title' }, { key: 'start_date', label: 'Start date', type: 'date' }, { key: 'probation_end', label: 'Probation ends', type: 'date' },
  { key: 'contract_end', label: 'Contract ends', type: 'date', hint: 'Leave empty if it does not end on a set day' },
  { key: 'rate_per_hour', label: 'Pay per hour (₵)' }, { key: 'overtime_rate', label: 'Overtime per hour (₵)' },
  { key: 'duty_allowance', label: 'Duty allowance (₵ a month)' }, { key: 'data_allowance', label: 'Data allowance (₵ a month)' }, { key: 'childcare_allowance', label: 'Childcare allowance (₵ a month)' },
  { key: 'ssnit', label: 'SSNIT deducted', hint: 'Yes or No' }, { key: 'pay_day', label: 'Pay day' },
  { key: 'work_days', label: 'Working days' }, { key: 'work_hours', label: 'Working hours' }, { key: 'days_off', label: 'Days off' },
  { key: 'leave_days', label: 'Annual leave' }, { key: 'notice', label: 'Notice to end the contract' },
]
export const DEFAULT_CONDITIONS = [
  'Pay is worked out from the hours recorded on the app: the time between clocking in and clocking out, less breaks. Extra time before the rostered start or after the rostered finish is paid only when the owner or the manager approves it.',
  'Every working day, clock in when you arrive and clock out when you leave, on the app. Times written in later must be approved.',
  'If you will be late or absent, tell the shop on the app before your shift starts. Late or absent without telling the shop earns penalty points, as set out in the Rules.',
  'Sick leave is given when the shop is told the same day and a medical note is shown when you return, if asked.',
  'Annual leave is agreed with the owner or the manager in advance, on dates that keep the shop open.',
  'Follow the Rules of the shop. Breaking a rule earns the points stated on it; points add up to the sanctions stated in the Rules.',
  'Wear the company T-shirt and employee tag at work.',
  'Shop money, stock, customer details and passwords are kept private and used only for the shop\'s work.',
  'Either side ends this contract by giving the notice stated above. Serious misconduct, such as theft, may end it at once.',
  'A change to these terms is made by a new version of this contract, which both sides accept on the app.',
].join('\n')
export type ContractVersion = { id: number; staff: string; version: number; terms: Terms; conditions: string; employer: string; full_name: string | null; created_at: string; created_by: string | null
  staff_accepted_at: string | null; owner_signed_at: string | null; owner_signed_by: string | null }

const cedi = (v: string) => (v.trim() ? `₵${v.trim()}` : '')
// The contract as numbered clauses (screen and print use the same words).
export function contractClauses(c: ContractVersion): { head: string; lines: string[] }[] {
  const t = { ...EMPTY_TERMS, ...c.terms }, who = c.full_name || c.staff.charAt(0).toUpperCase() + c.staff.slice(1)
  const pay = [cedi(t.rate_per_hour) && `${cedi(t.rate_per_hour)} for each hour worked`, cedi(t.overtime_rate) && `${cedi(t.overtime_rate)} for each approved overtime hour`].filter(Boolean)
  const allow = [cedi(t.duty_allowance) && `duty allowance ${cedi(t.duty_allowance)}`, cedi(t.data_allowance) && `data allowance ${cedi(t.data_allowance)}`, cedi(t.childcare_allowance) && `childcare allowance ${cedi(t.childcare_allowance)}`].filter(Boolean)
  return [
    { head: 'The parties', lines: [`This contract is between ${c.employer} (the employer) and ${who} (the employee).`] },
    { head: 'The job', lines: [`Job title: ${t.job_title || '—'}.`, `Start date: ${t.start_date || '—'}.${t.probation_end ? ` Probation ends on ${t.probation_end}.` : ''}`, t.contract_end ? `This contract ends on ${t.contract_end} unless renewed.` : 'This contract continues until ended with notice.'] },
    { head: 'Pay', lines: [pay.length ? `Pay: ${pay.join('; ')}.` : 'Pay: —.', allow.length ? `Allowances each month: ${allow.join(', ')}.` : 'No monthly allowances.', `SSNIT: ${/^n/i.test(t.ssnit) ? 'not deducted' : 'deducted as the law requires'}.`, `Pay day: ${t.pay_day || '—'}.`] },
    { head: 'Working time and leave', lines: [`Working days: ${t.work_days || '—'}.`, `Working hours: ${t.work_hours || '—'}.`, `Days off: ${t.days_off || '—'}.`, `Annual leave: ${t.leave_days || '—'}.`] },
    { head: 'Ending the contract', lines: [`Notice: ${t.notice || '—'}.`] },
    { head: 'Conditions of service', lines: c.conditions.split('\n').map(x => x.trim()).filter(Boolean) },
  ]
}
