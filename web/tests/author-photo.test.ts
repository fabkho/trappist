import { describe, expect, it } from 'vitest'
import { authorPhotoUrl } from '@/data/authorPhoto'

describe('author photo URL', () => {
  it('derives the Open Library photo from the key, 404 where there is none', () => {
    expect(authorPhotoUrl('OL19981A')).toBe('https://covers.openlibrary.org/a/olid/OL19981A-M.jpg?default=false')
    expect(authorPhotoUrl('OL7825177A', 'S')).toBe('https://covers.openlibrary.org/a/olid/OL7825177A-S.jpg?default=false')
  })
  it('has none for a free-text author or a malformed key', () => {
    expect(authorPhotoUrl(null)).toBeNull()
    expect(authorPhotoUrl(undefined)).toBeNull()
    expect(authorPhotoUrl('')).toBeNull()
    expect(authorPhotoUrl('OL19981W')).toBeNull()
    expect(authorPhotoUrl('../x?A')).toBeNull()
  })
})
