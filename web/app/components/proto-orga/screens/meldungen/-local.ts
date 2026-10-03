import { OPEN_REPORTS, TODAY, firstName, fmtDate, memberById, type Report } from '../../-data'

/**
 * Small helpers the Meldungen screens share. No new mock data: everything comes
 * out of `-data.ts`; these only shape it for a row.
 */

/** The reporter's name, or the honest placeholder when her account is gone. */
export const reporterName = (r: Report) => (r.reporterId ? memberById(r.reporterId).name : 'Gelöschtes Mitglied')
export const reporterShort = (r: Report) => (r.reporterId ? firstName(memberById(r.reporterId).name) : 'Gelöschtes Mitglied')

/** The stamp at the end of a list row: heute · gestern · 12. Mai. */
export function shortWhen(iso: string) {
  const d = new Date(iso)
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const n = Math.round((TODAY.getTime() - day.getTime()) / 86_400_000)
  if (n === 0) return 'heute'
  if (n === 1) return 'gestern'
  return fmtDate(iso, { short: true, year: false })
}

/** "3. April 2026, 09:30" — the full stamp a resolution is recorded with. */
export function fmtStamp(iso: string) {
  const d = new Date(iso)
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return `${fmtDate(iso)}, ${time}`
}

/** "Gesperrt von Nina, 3. Apr." — what a closed report shows in the queue. */
export function resolution(r: Report) {
  const done = r.resolved!
  const verb = done.action === 'gesperrt' ? 'Gesperrt' : 'Erledigt'
  return `${verb} von ${done.by}, ${fmtDate(done.at, { short: true, year: false })}`
}

/** Open reports, newest first, gathered per reported member (Bianca has two). */
export const OPEN_BY_MEMBER = OPEN_REPORTS.reduce<{ member: ReturnType<typeof memberById>; reports: Report[] }[]>((groups, r) => {
  const found = groups.find((g) => g.member.id === r.reportedId)
  if (found) found.reports.push(r)
  else groups.push({ member: memberById(r.reportedId), reports: [r] })
  return groups
}, [])

/** How often this member is already in the open queue. */
export const openAbout = (memberId: string) => OPEN_REPORTS.filter((r) => r.reportedId === memberId)
