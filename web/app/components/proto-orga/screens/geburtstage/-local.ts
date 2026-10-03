import type { Member } from '../../-data'
import { TODAY, memberById } from '../../-data'

/**
 * What the Geburtstage screens need beyond `-data.ts`: the month grid of the
 * calendar, the wish Nina sends as "Orga", and the two or three conversations
 * that make Clara's Inbox look like an Inbox. Static, like everything here.
 */

export type Cell = {
  day: number | null
  member?: Member
  today?: boolean
  past?: boolean
}

/** Mon–Sun grid of one month; `members` are the ones with a birthday in it. */
export function monthGrid(year: number, month: number, members: Member[]): Cell[] {
  const first = new Date(year, month - 1, 1)
  const lead = (first.getDay() + 6) % 7
  const days = new Date(year, month, 0).getDate()
  const cells: Cell[] = Array.from({ length: lead }, () => ({ day: null }))
  for (let day = 1; day <= days; day++) {
    const date = new Date(year, month - 1, day)
    cells.push({
      day,
      member: members.find((m) => m.birthday?.d === day && m.birthday.m === month),
      today: date.getTime() === TODAY.getTime(),
      past: date < TODAY,
    })
  }
  while (cells.length % 7) cells.push({ day: null })
  return cells
}

export const WEEKDAYS_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']

/** The sentences of the Gratulieren chat and of Clara's Inbox. */
export const ORGA_CHAT = {
  as: 'Du schreibst als Orga',
  hint: 'Clara sieht diese Nachricht in ihrer Inbox von „Orga“.',
  wish: 'Liebe Clara, alles Gute zum Geburtstag. Wir wünschen dir ein schönes Jahr voller guter Bücher.',
}

export const PRIVACY_NOTE = 'Nur Tag und Monat. Sehen nur Nina und Helena.'

/** Clara's Inbox: the wish from Orga on top, two of her own conversations under it. */
export const CLARA_INBOX = [
  { kind: 'orga' as const, name: 'Orga', preview: ORGA_CHAT.wish, time: '09:12', unread: 1 },
  { kind: 'member' as const, member: memberById('m09'), name: 'Paula Neumann', preview: 'Das Buch kam heute an. Danke dir.', time: 'Gestern', unread: 0 },
  { kind: 'member' as const, member: memberById('m02'), name: 'Johanna Krüger', preview: 'Du: Bis zum Wochenende dann.', time: 'Mo', unread: 0 },
]
