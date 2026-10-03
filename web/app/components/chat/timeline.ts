import { chat } from '../../copy/chat'

/**
 * The chat's pure helpers (docs/parity.md, Chat): how the thread is cut into
 * days, how a day and a time read, how a shared number is written. No Vue, no
 * clock of their own (`now` comes in), so Vitest drives them in plain Node and a
 * native port can copy them rule for rule. Days are the device's calendar days.
 */

const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']
const MONTHS = [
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
]

/** The local calendar day of `at`, `2026-03-04`: what a separator is drawn per. */
export function dayKey(at: Date): string {
  const m = String(at.getMonth() + 1).padStart(2, '0')
  const d = String(at.getDate()).padStart(2, '0')
  return `${at.getFullYear()}-${m}-${d}`
}

/** Whole calendar days from `at` to `now` (0 today, 1 yesterday), across a clock change too. */
export function daysAgo(at: Date, now: Date): number {
  const a = Date.UTC(at.getFullYear(), at.getMonth(), at.getDate())
  const b = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((b - a) / 86_400_000)
}

/**
 * A day separator: "Heute", "Gestern", the weekday within the last week
 * ("Montag"), else the date ("4. März"), with the year once it is not this
 * one ("4. März 2025"). A day in the future (a clock that is off) reads as
 * the date.
 */
export function dayLabel(at: Date, now: Date): string {
  const ago = daysAgo(at, now)
  if (ago === 0) return chat.today
  if (ago === 1) return chat.yesterday
  if (ago > 1 && ago < 7) return WEEKDAYS[at.getDay()]!
  const date = `${at.getDate()}. ${MONTHS[at.getMonth()]}`
  return at.getFullYear() === now.getFullYear() ? date : `${date} ${at.getFullYear()}`
}

/** The time of a message, 24 hours: "9:05", "14:30". */
export function clockTime(at: Date): string {
  return `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`
}

/** A row of the thread: a day separator, or a message (whatever the screen keeps in it). */
export type TimelineRow<T> =
  | { type: 'day'; key: string; label: string }
  | { type: 'item'; key: string; item: T }

/**
 * The thread with a separator before the first message of each day. `items`
 * come oldest first; `keyOf` gives each its stable key (the client id, so an
 * optimistic bubble keeps its element when the stored row replaces it).
 */
export function timeline<T extends { createdAt: string }>(
  items: readonly T[],
  now: Date,
  keyOf: (item: T) => string,
): TimelineRow<T>[] {
  const rows: TimelineRow<T>[] = []
  let day: string | null = null
  for (const item of items) {
    const at = new Date(item.createdAt)
    const key = dayKey(at)
    if (key !== day) {
      day = key
      rows.push({ type: 'day', key: `day-${key}`, label: dayLabel(at, now) })
    }
    rows.push({ type: 'item', key: keyOf(item), item })
  }
  return rows
}

/**
 * Messages oldest first, by the server's time. `createdAt` carries
 * microseconds, which a `Date` drops; equal milliseconds fall back to the
 * string, which sorts right within one format.
 */
export function compareCreated(a: { createdAt: string }, b: { createdAt: string }): number {
  const diff = Date.parse(a.createdAt) - Date.parse(b.createdAt)
  if (diff !== 0) return diff
  return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0
}

/**
 * A shared number as it is read out (the card): a German mobile number
 * `+4915123456789` → `+49 151 2345 6789` (country code, the three-digit network
 * code `15x`/`16x`/`17x`, the rest in fours). Area codes elsewhere have no fixed
 * length, so any other number only gets the space after its country code
 * (`+49 30 …` is not guessed): `+49301234567` → `+49 301234567`; a number
 * from outside Germany, Austria and Switzerland keeps its E.164 form. Calling
 * and copying always use the E.164 form itself.
 */
export function formatPhone(e164: string): string {
  const mobile = /^\+49(1[567]\d)(\d+)$/.exec(e164)
  if (mobile) return ['+49', mobile[1]!, ...(mobile[2]!.match(/.{1,4}/g) ?? [])].join(' ')
  const known = /^\+(49|43|41)(\d+)$/.exec(e164)
  return known ? `+${known[1]} ${known[2]}` : e164
}
