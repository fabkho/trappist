import { describe, expect, it } from 'vitest'
import { PLACE_SEPARATOR, placeNames, samePlace } from '@/utils/places'

/**
 * The two places as the screens show and check them (Testrunde 10): the label of the profile head
 * („Hannover · Greifswald“) and the one rule the forms own — the second place must be another place.
 * Pure, no stack.
 */

describe('the label of her places', () => {
  it('joins her two places with the separator of the mono line', () => {
    expect(placeNames('Hannover', 'Greifswald')).toBe(`Hannover${PLACE_SEPARATOR}Greifswald`)
    expect(PLACE_SEPARATOR).toBe(' · ')
  })

  it('names one place alone, and none for a missing one', () => {
    expect(placeNames('Freiburg im Breisgau', null)).toBe('Freiburg im Breisgau')
    expect(placeNames('Freiburg im Breisgau', undefined)).toBe('Freiburg im Breisgau')
    expect(placeNames(null, 'Greifswald')).toBe('Greifswald')
    expect(placeNames(null, null)).toBe('')
    expect(placeNames()).toBe('')
  })

  it('treats a blank name as no place, and trims what it shows', () => {
    expect(placeNames('', '   ')).toBe('')
    expect(placeNames('  Hannover  ', ' Greifswald ')).toBe('Hannover · Greifswald')
  })
})

describe('two places that are the same place', () => {
  it('is true for the same name, however it is spelled', () => {
    expect(samePlace({ name: 'Hannover' }, { name: 'hannover' })).toBe(true)
    expect(samePlace({ name: 'Hannover' }, { name: ' HANNOVER ' })).toBe(true)
    expect(samePlace({ name: 'Freiburg im Breisgau' }, { name: 'Freiburg im  Breisgau' })).toBe(true)
    expect(samePlace({ name: 'Zürich' }, { name: 'Zurich' })).toBe(true)
  })

  it('is false for another place, and for anything it cannot compare', () => {
    expect(samePlace({ name: 'Hannover' }, { name: 'Greifswald' })).toBe(false)
    expect(samePlace({ name: 'Freiburg im Breisgau' }, { name: 'Freiburg (Elbe)' })).toBe(false)
    expect(samePlace({ name: 'Hannover' }, null)).toBe(false)
    expect(samePlace(null, null)).toBe(false)
    expect(samePlace({ name: '' }, { name: '' })).toBe(false)
  })

  it('ignores the point: two entries of one name are one place wherever the search put them', () => {
    expect(samePlace({ name: 'Hannover', lat: 52.37, lng: 9.73 }, { name: 'Hannover', lat: 52.4, lng: 9.8 })).toBe(true)
  })
})
