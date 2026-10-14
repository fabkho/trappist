import { feed } from '../../copy/feed'

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
const pad = (n: number) => String(n).padStart(2, '0')

/**
 * When a post was written, the way the card says it: „gerade eben“, „vor 12 Min“, „vor 3 Std“, „gestern“,
 * „vor 2 Tagen“ (up to a week), then the date („12.03.“, with the year when it is not this one). Local time.
 */
export function postTime(iso: string, now: Date = new Date()): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  const ago = now.getTime() - at.getTime()
  if (ago < MIN) return feed.time.now
  if (ago < HOUR) return feed.time.minutes(Math.floor(ago / MIN))
  if (ago < DAY && startOfDay(now) === startOfDay(at)) return feed.time.hours(Math.floor(ago / HOUR))
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY)
  if (days <= 0) return feed.time.hours(Math.max(1, Math.floor(ago / HOUR)))
  if (days === 1) return feed.time.yesterday
  if (days < 7) return feed.time.days(days)
  const date = `${pad(at.getDate())}.${pad(at.getMonth() + 1)}.`
  return at.getFullYear() === now.getFullYear() ? date : `${date}${at.getFullYear()}`
}

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'] as const

/**
 * When a poll ends, as the card says it after „endet“: „heute, 18:00“, „morgen, 18:00“, „Fr, 18:00“ (within a week), then
 * the date („21.10., 18:00“, with the year when it is not this one). Local time.
 */
export function pollEndLabel(iso: string, now: Date = new Date()): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`
  const days = Math.round((startOfDay(at) - startOfDay(now)) / DAY)
  if (days <= 0) return `heute, ${time}`
  if (days === 1) return `morgen, ${time}`
  if (days < 7) return `${WEEKDAYS[at.getDay()]}, ${time}`
  const date = `${pad(at.getDate())}.${pad(at.getMonth() + 1)}.`
  return `${at.getFullYear() === now.getFullYear() ? date : `${date}${at.getFullYear()}`}, ${time}`
}

const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

/**
 * The day a buddy read starts, as the card says it after „ab“: „heute“, „morgen“, then „1. November“ (with the year when
 * it is not this one). `day` is `YYYY-MM-DD`; an unreadable day gives ''. A day already past reads as its date.
 */
export function startsLabel(day: string, now: Date = new Date()): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) return ''
  const at = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  if (Number.isNaN(at.getTime()) || at.getMonth() !== Number(match[2]) - 1) return ''
  const days = Math.round((startOfDay(at) - startOfDay(now)) / DAY)
  if (days === 0) return 'heute'
  if (days === 1) return 'morgen'
  const date = `${at.getDate()}. ${MONTHS[at.getMonth()]}`
  return at.getFullYear() === now.getFullYear() ? date : `${date} ${at.getFullYear()}`
}

/**
 * The pinned card splits its text into a headline and the rest: the first line when there is a line break, or the
 * whole text when it is short; a long text without a break has no headline (it reads as the body).
 */
export function announcementParts(body: string): { headline: string | null; rest: string } {
  const text = body.trim()
  const at = text.indexOf('\n')
  if (at > 0) return { headline: text.slice(0, at).trim(), rest: text.slice(at + 1).trim() }
  if (text.length <= 90) return { headline: text, rest: '' }
  return { headline: null, rest: text }
}
