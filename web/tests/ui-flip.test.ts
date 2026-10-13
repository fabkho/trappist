import { describe, expect, it } from 'vitest'
import { flipTransform } from '../layers/ui/utils/flip'

describe('flipTransform', () => {
  it('draws the large box where the small one is', () => {
    const from = { left: 100, top: 50, width: 72, height: 72 }
    const to = { left: 0, top: 200, width: 360, height: 360 }
    expect(flipTransform(from, to)).toBe('translate(100px, -150px) scale(0.2, 0.2)')
  })
  it('is the identity for a box with no size', () => {
    expect(flipTransform({ left: 0, top: 0, width: 0, height: 0 }, { left: 0, top: 0, width: 10, height: 10 })).toBe('none')
  })
})
