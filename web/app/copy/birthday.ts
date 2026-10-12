import { orga } from './orga'

/**
 * A birthday as members read it: day and month, never the year („12. März“). `monthDay` is `MM-DD`
 * (`member_profile().birthday`); for her own date pass `birthDate.slice(5)`.
 */
export function birthdayLabel(monthDay: string | null | undefined): string | null {
  const match = /^(\d{2})-(\d{2})$/.exec(monthDay ?? '')
  if (!match) return null
  const month = orga.time.months[Number(match[1]) - 1]
  return month ? `${Number(match[2])}. ${month}` : null
}
