import { describe, expect, it } from 'vitest'
import { birthdaysByDay } from '@/components/orga/birthdays'
import { dayMonth } from '@/components/orga/dates'
import type { Birthday } from '@/data/admin'

/**
 * The month view's rules (r10): how the loaded month groups into days (the face
 * under a day, "+n" for the rest, and the day's own list) and what a day is
 * called in the sheet's title. Plain functions, no stack.
 */

const birthday = (memberId: string, name: string, day: string, turning = 39): Birthday => ({
  memberId,
  name,
  avatarUrl: null,
  city: 'Leipzig',
  birthDate: `1987-${day.slice(5)}`,
  birthday: day,
  turning,
})

const march = [
  birthday('m1', 'Paula Neumann', '2026-03-03'),
  birthday('m2', 'Greta Hansen', '2026-03-03', 41),
  birthday('m3', 'Ida Brandt', '2026-03-17'),
  birthday('m4', 'Nina Berg', '2026-03-03', 33),
]

describe('the month view groups the loaded month by day', () => {
  const byDay = birthdaysByDay(march)

  it('keeps everyone of one day together, in the order the list has them', () => {
    expect(byDay.get('2026-03-03')?.map((b) => b.memberId)).toEqual(['m1', 'm2', 'm4'])
    expect(byDay.get('2026-03-17')?.map((b) => b.memberId)).toEqual(['m3'])
  })

  it('has no entry for a day nobody has her birthday on', () => {
    expect(byDay.get('2026-03-04')).toBeUndefined()
    expect(byDay.size).toBe(2)
  })

  it('leaves the list it was given alone', () => {
    const input = [birthday('m5', 'Ruth Adler', '2026-03-09')]
    birthdaysByDay(input)
    expect(input).toHaveLength(1)
  })
})

describe('a day of the month view is named without its year', () => {
  it('writes "3. März", the day the sheet is titled and the button labelled', () => {
    expect(dayMonth('2026-03-03')).toBe('3. März')
    expect(dayMonth('2026-01-01')).toBe('1. Januar')
    expect(dayMonth('2028-02-29')).toBe('29. Februar')
  })
})
