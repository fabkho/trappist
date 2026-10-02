import { inbox } from '../../copy/inbox'

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
const pad = (n: number) => String(n).padStart(2, '0')
const DAY_MS = 24 * 60 * 60 * 1000

/**
 * When the last thing in a conversation happened, the way a chat list says it:
 * "10:42" today, "Gestern", the weekday ("Mo") within the last week, else the
 * date ("12.03." this year, "12.03.25" before). Local time of the device.
 */
export function activityLabel(iso: string, now: Date = new Date()): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS)
  if (days <= 0) return `${pad(at.getHours())}:${pad(at.getMinutes())}`
  if (days === 1) return inbox.time.yesterday
  if (days < 7) return inbox.time.weekdays[at.getDay()]!
  const date = `${pad(at.getDate())}.${pad(at.getMonth() + 1)}.`
  return at.getFullYear() === now.getFullYear() ? date : `${date}${pad(at.getFullYear() % 100)}`
}
