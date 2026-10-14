/**
 * Dates as the Orga's content screens write them, German. Every day the
 * database hands over is an ISO date (`YYYY-MM-DD`) without a time: it is read
 * and written in UTC so no time zone can move it by a day. Timestamps
 * (`createdAt`, `joinedAt`) are shown as the day in Germany.
 */

export const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
] as const

const WEEKDAYS_SHORT = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const

const pad = (n: number) => String(n).padStart(2, '0')

/** `YYYY-MM-DD` as a UTC midnight. */
export function dayOf(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d!))
}

export const isoOf = (date: Date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`

/** Today on the device, as `YYYY-MM-DD`. */
export function todayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function addDays(iso: string, days: number): string {
  const date = dayOf(iso)
  date.setUTCDate(date.getUTCDate() + days)
  return isoOf(date)
}

/** First and last day of a month (`month` 1–12). */
export function monthBounds(year: number, month: number): { from: string; to: string } {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  return { from: `${year}-${pad(month)}-01`, to: `${year}-${pad(month)}-${pad(last)}` }
}

/** "Sa, 16. Mai" */
export function weekdayDate(iso: string): string {
  const d = dayOf(iso)
  return `${WEEKDAYS_SHORT[d.getUTCDay()]}, ${d.getUTCDate()}. ${MONTHS[d.getUTCMonth()]}`
}

/** "16. Juni 2026" */
export function longDate(iso: string): string {
  const d = dayOf(iso)
  return `${d.getUTCDate()}. ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

/** "3. März": one day of a month without its year — a day's own list is labelled with it. */
export function dayMonth(iso: string): string {
  const d = dayOf(iso)
  return `${d.getUTCDate()}. ${MONTHS[d.getUTCMonth()]}`
}

/** "14.–16. Juni 2026", "30. Mai – 2. Juni 2026", "30. Dezember 2025 – 2. Januar 2026". */
export function dateRange(startIso: string, endIso: string): string {
  const a = dayOf(startIso)
  const b = dayOf(endIso)
  if (startIso === endIso) return longDate(startIso)
  if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${longDate(startIso)} – ${longDate(endIso)}`
  if (a.getUTCMonth() !== b.getUTCMonth()) {
    return `${a.getUTCDate()}. ${MONTHS[a.getUTCMonth()]} – ${longDate(endIso)}`
  }
  return `${a.getUTCDate()}.–${longDate(endIso)}`
}

/** "Mai 2026" */
export const monthYear = (year: number, month: number) => `${MONTHS[month - 1]} ${year}`

/** A timestamp as the day in Germany: "4. Mai 2026". */
export function dayInGermany(timestamp: string): string {
  return new Intl.DateTimeFormat('de-DE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  }).format(new Date(timestamp))
}

/** The end of a picked day in Germany as an ISO timestamp, for an invite's expiry. */
export function endOfDayInGermany(iso: string): string {
  // 23:59:59 local in Berlin: try both offsets and keep the one that lands on that day.
  for (const offset of ['+02:00', '+01:00']) {
    const candidate = new Date(`${iso}T23:59:59${offset}`)
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(candidate)
    const hour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(candidate)
    if (day === iso && hour === '23') return candidate.toISOString()
  }
  return new Date(`${iso}T23:59:59+01:00`).toISOString()
}

/** One cell of the month view: a day (with its ISO date) or an empty lead/trail cell. */
export type MonthCell = { iso: string; day: number } | null

/** The month as Monday-first weeks: leading and trailing cells are null. */
export function monthGrid(year: number, month: number): MonthCell[] {
  const first = new Date(Date.UTC(year, month - 1, 1))
  const lead = (first.getUTCDay() + 6) % 7
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells: MonthCell[] = Array.from({ length: lead }, () => null)
  for (let day = 1; day <= days; day++) cells.push({ iso: `${year}-${pad(month)}-${pad(day)}`, day })
  while (cells.length % 7) cells.push(null)
  return cells
}
