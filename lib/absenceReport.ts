// Opens the "late, absent or a change in my availability" form of the Time page from anywhere (21 Dec 2026): the Time page answers at once when it is open, otherwise it is opened first.
export function openAbsenceReport() {
  const d = { handled: false }
  window.dispatchEvent(new CustomEvent('open-absence-report', { detail: d }))
  if (d.handled) return
  window.dispatchEvent(new Event('close-team'))
  window.dispatchEvent(new CustomEvent('open-bar-tab', { detail: { key: 'times' } }))
  setTimeout(() => window.dispatchEvent(new CustomEvent('open-absence-report', { detail: { handled: false } })), 900)
}
