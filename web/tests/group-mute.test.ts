import { describe, expect, it } from 'vitest'
import { isMuted, MUTE_CHOICES, muteChoiceOf, muteSummary, muteUntil } from '@/utils/groupMute'

/** A group's mute (docs/plans/groups.md, D12): the times the four choices stand for, and the sentence a stored time makes. */

const NOW = new Date(2027, 4, 3, 14, 0, 0) // 3 May 2027, 14:00 local

describe('the choices', () => {
  it('are „8 Stunden“, „1 Woche“, „Immer“ and „Ton an“', () => {
    expect(MUTE_CHOICES).toEqual(['hours8', 'week', 'always', 'off'])
    expect(muteUntil('hours8', NOW)).toBe(new Date(NOW.getTime() + 8 * 3_600_000).toISOString())
    expect(muteUntil('week', NOW)).toBe(new Date(NOW.getTime() + 7 * 24 * 3_600_000).toISOString())
    expect(muteUntil('always', NOW)).toBe('infinity')
    expect(muteUntil('off', NOW)).toBeNull()
  })
})

describe('whether a mute holds', () => {
  it('is none for null, for a time that has passed and for nonsense; it holds for „infinity“ and a time to come', () => {
    expect(isMuted(null, NOW)).toBe(false)
    expect(isMuted(undefined, NOW)).toBe(false)
    expect(isMuted(new Date(NOW.getTime() - 1000).toISOString(), NOW)).toBe(false)
    expect(isMuted('not a time', NOW)).toBe(false)
    expect(isMuted(new Date(NOW.getTime() + 1000).toISOString(), NOW)).toBe(true)
    expect(isMuted('infinity', NOW)).toBe(true)
  })

  it('has a choice of its own only when it has no time: sound on or always', () => {
    expect(muteChoiceOf(null, NOW)).toBe('off')
    expect(muteChoiceOf(new Date(NOW.getTime() - 1000).toISOString(), NOW)).toBe('off')
    expect(muteChoiceOf('infinity', NOW)).toBe('always')
    expect(muteChoiceOf(muteUntil('hours8', NOW), NOW)).toBeNull()
  })
})

describe('the row\'s value', () => {
  it('says „Ton an“, „Immer stumm“, the time today and the date later', () => {
    expect(muteSummary(null, NOW)).toBe('Ton an')
    expect(muteSummary(new Date(NOW.getTime() - 1000).toISOString(), NOW)).toBe('Ton an')
    expect(muteSummary('infinity', NOW)).toBe('Immer stumm')
    expect(muteSummary(new Date(2027, 4, 3, 21, 30).toISOString(), NOW)).toBe('Stumm bis 21:30')
    expect(muteSummary(new Date(2027, 4, 10, 14, 0).toISOString(), NOW)).toBe('Stumm bis 10.05.')
  })
})
