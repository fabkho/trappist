import { orga } from '../../../copy/orga'

/**
 * How the Orga screens write dates and names. Device-local time, German. An ISO
 * date (`2026-10-03`, a birthday or a weekend) is a calendar day and is read as
 * such, never through UTC; a timestamp is a moment and shown in local time.
 */

const pad = (n: number) => String(n).padStart(2, '0')
const DAY_MS = 24 * 60 * 60 * 1000
const { months, monthsShort, weekdays, weekdaysShort } = orga.time

/** A calendar day (`YYYY-MM-DD`, or the date part of a timestamp) at local midnight. */
export function calendarDay(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(y!, (m ?? 1) - 1, d ?? 1)
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
const isDateOnly = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso)
const toDate = (iso: string) => (isDateOnly(iso) ? calendarDay(iso) : new Date(iso))

/** Whole days from today to that day (0 today, negative in the past). */
export function daysUntil(iso: string, now: Date = new Date()): number {
  return Math.round((startOfDay(calendarDay(iso)) - startOfDay(now)) / DAY_MS)
}

/** "3. Oktober 2026"; `short` "3. Okt. 2026"; `year: false` drops the year. */
export function fmtDate(iso: string, { short = false, year = true }: { short?: boolean; year?: boolean } = {}): string {
  const d = toDate(iso)
  const month = (short ? monthsShort : months)[d.getMonth()]
  return year ? `${d.getDate()}. ${month} ${d.getFullYear()}` : `${d.getDate()}. ${month}`
}

/** "heute" · "gestern" · "12. Mai" (this year) · "12. Mai 2025": the stamp at the end of a row. */
export function relDay(iso: string, now: Date = new Date()): string {
  const d = toDate(iso)
  const n = Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS)
  if (n === 0) return orga.time.today
  if (n === 1) return orga.time.yesterday
  return fmtDate(iso, { short: true, year: d.getFullYear() !== now.getFullYear() })
}

/** "heute, 08:12" · "gestern, 20:02" · "3. Apr. 2026, 09:30". */
export function stamp(iso: string, now: Date = new Date()): string {
  const d = new Date(iso)
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  const n = Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS)
  if (n === 0) return `${orga.time.today}, ${time}`
  if (n === 1) return `${orga.time.yesterday}, ${time}`
  return `${fmtDate(iso, { short: true })}, ${time}`
}

/** "Samstag, 3. Oktober": the Übersicht's date line. */
export function longDay(now: Date = new Date()): string {
  return `${weekdays[now.getDay()]}, ${now.getDate()}. ${months[now.getMonth()]}`
}

/** "3. Oktober": today, on the birthday tile. */
export function dayMonth(now: Date = new Date()): string {
  return `${now.getDate()}. ${months[now.getMonth()]}`
}

/** "Sa, 10.": a birthday in this week's strip. */
export function shortWeekday(iso: string): string {
  const d = calendarDay(iso)
  return `${weekdaysShort[d.getDay()]}, ${d.getDate()}.`
}

/** "Oktober 2026": the Protokoll's month groups. */
export function monthLabel(iso: string): string {
  const d = new Date(iso)
  return `${months[d.getMonth()]} ${d.getFullYear()}`
}

/** "14.–16. Juni 2026" · "30. Mai – 1. Juni 2026" · "30. Dez. 2026 – 2. Jan. 2027". */
export function fmtRange(startsOn: string, endsOn: string): string {
  const a = calendarDay(startsOn)
  const b = calendarDay(endsOn)
  if (a.getFullYear() !== b.getFullYear()) return `${fmtDate(startsOn, { short: true })} – ${fmtDate(endsOn, { short: true })}`
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()}. ${months[a.getMonth()]} – ${fmtDate(endsOn)}`
  if (a.getDate() === b.getDate()) return fmtDate(endsOn)
  return `${a.getDate()}.–${fmtDate(endsOn)}`
}

/** Her first name, for the buttons that name her ("Clara sperren"). */
export function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? ''
}
