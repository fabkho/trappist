import type { Birthday } from '~/data/admin'

/**
 * Who has her birthday on which day. The month view reads it for its cells (the
 * first face under a day, "+n" for the rest) and hands a day's list to the sheet
 * that day opens, so the grouping is written once and tested once. A day's list
 * keeps the order the database gave (the Orga list's own).
 */
export function birthdaysByDay(birthdays: Birthday[]): Map<string, Birthday[]> {
  const byDay = new Map<string, Birthday[]>()
  for (const birthday of birthdays) byDay.set(birthday.birthday, [...(byDay.get(birthday.birthday) ?? []), birthday])
  return byDay
}
