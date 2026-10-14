import { describe, expect, it } from 'vitest'
import { gridFor, singleAspect, SINGLE_MAX_ASPECT, SINGLE_MIN_ASPECT } from '@/components/feed/imageGrid'

/** How the photos of a post lie in its card (components/feed/imageGrid.ts): pure. */

const size = (width: number, height: number) => ({ width, height })

describe('singleAspect', () => {
  it('keeps the photo’s own proportions between 4:5 and 16:9', () => {
    expect(singleAspect(1200, 900)).toBeCloseTo(4 / 3)
    expect(singleAspect(1000, 1000)).toBe(1)
  })
  it('holds a tall photo at 4:5 and a panorama at 16:9', () => {
    expect(singleAspect(900, 1600)).toBe(SINGLE_MIN_ASPECT)
    expect(singleAspect(3000, 600)).toBe(SINGLE_MAX_ASPECT)
  })
  it('reads a photo without a size as a square', () => {
    expect(singleAspect(0, 0)).toBe(1)
    expect(singleAspect(Number.NaN, 10)).toBe(1)
  })
})

describe('gridFor', () => {
  it('has no cells for no photos', () => {
    expect(gridFor([]).cells).toEqual([])
  })
  it('lays one photo out in its own frame', () => {
    const grid = gridFor([size(1200, 800)])
    expect(grid).toMatchObject({ columns: '1fr', rows: '1fr', cells: [{ column: '1', row: '1' }] })
    expect(grid.aspect).toBeCloseTo(1.5)
  })
  it('puts two photos side by side', () => {
    const grid = gridFor([size(1, 1), size(1, 1)])
    expect(grid.columns).toBe('1fr 1fr')
    expect(grid.rows).toBe('1fr')
    expect(grid.aspect).toBe(1.5)
    expect(grid.cells.map((c) => c.column)).toEqual(['1', '2'])
  })
  it('gives three the first one large on the left and two stacked on the right', () => {
    const grid = gridFor([size(1, 1), size(1, 1), size(1, 1)])
    expect(grid.columns).toBe('2fr 1fr')
    expect(grid.rows).toBe('1fr 1fr')
    expect(grid.cells).toEqual([
      { column: '1', row: '1 / span 2' },
      { column: '2', row: '1' },
      { column: '2', row: '2' },
    ])
  })
  it('lays four out two by two in squares', () => {
    const grid = gridFor([size(1, 1), size(1, 1), size(1, 1), size(1, 1)])
    expect(grid.aspect).toBe(1)
    expect(grid.cells).toEqual([
      { column: '1', row: '1' },
      { column: '2', row: '1' },
      { column: '1', row: '2' },
      { column: '2', row: '2' },
    ])
  })
  it('never lays out more than four (the database allows no more)', () => {
    expect(gridFor(Array.from({ length: 6 }, () => size(1, 1))).cells).toHaveLength(4)
  })
  it('does not let the proportions of the others change a layout of two or more', () => {
    expect(gridFor([size(4000, 100), size(100, 4000)])).toEqual(gridFor([size(1, 1), size(1, 1)]))
  })
})
