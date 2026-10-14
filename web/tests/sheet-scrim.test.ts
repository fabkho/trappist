import { describe, expect, it } from 'vitest'
import { scrimAt } from '../app/components/member/detents'

/**
 * The member sheet's dim over the map (components/member/detents.ts): the value the sheet writes
 * inline while a finger drags it and when it lets go. It is never left to Vaul's stylesheet, which
 * hides the overlay as soon as the sheet stands above `fadeFromIndex` — the large detent (r10).
 */
describe('scrimAt', () => {
  // Medium stands 400 px below large and is 300 px tall.
  const medium = 400
  const height = 300

  it('is full at both detents', () => {
    expect(scrimAt(0, medium, height)).toBe(1)
    expect(scrimAt(medium, medium, height)).toBe(1)
  })

  it('thins over medium’s height under medium, and no further', () => {
    expect(scrimAt(medium + 150, medium, height)).toBe(0.5)
    expect(scrimAt(medium + height, medium, height)).toBe(0)
    expect(scrimAt(medium + height * 2, medium, height)).toBe(0)
  })

  it('does not go above full for a sheet pulled past its tallest place (the rubber band)', () => {
    expect(scrimAt(-30, medium, height)).toBe(1)
  })
})
