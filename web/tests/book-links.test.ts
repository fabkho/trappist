import { describe, expect, it } from 'vitest'
import { bookAppOf, bookButton, bookUrl, openLibraryUrl } from '@/data/bookLinks'

const none = { goodreads: null, reado: null, fable: null, bookie: null }
const book = { title: 'Piranesi', author: 'Susanna Clarke', isbn: '9781635575637' }

describe('which app the sheet opens', () => {
  it('Goodreads → READO → Fable → Bookie, the first link she has', () => {
    expect(bookAppOf({ ...none, goodreads: 'https://www.goodreads.com/user/show/1-x', reado: 'x', fable: 'y', bookie: 'z' })).toBe('goodreads')
    expect(bookAppOf({ ...none, reado: 'x', fable: 'y', bookie: 'z' })).toBe('reado')
    expect(bookAppOf({ ...none, fable: 'y', bookie: 'z' })).toBe('fable')
    expect(bookAppOf({ ...none, bookie: 'z' })).toBe('bookie')
    expect(bookAppOf({ ...none, reado: '   ' })).toBeNull()
    expect(bookAppOf(null)).toBeNull()
    expect(bookAppOf(undefined)).toBeNull()
  })
})

describe('where it leads', () => {
  it('Goodreads: the ISBN page, else a search with title and author', () => {
    expect(bookUrl('goodreads', book)).toBe('https://www.goodreads.com/book/isbn/9781635575637')
    expect(bookUrl('goodreads', { title: 'Über Bord & so', author: 'A B' })).toBe('https://www.goodreads.com/search?q=%C3%9Cber%20Bord%20%26%20so%20A%20B')
    expect(bookUrl('goodreads', { title: 'X', isbn: 'nonsense' })).toBe('https://www.goodreads.com/search?q=X')
  })

  it('READO, Fable and Bookie have no book URL: their home', () => {
    expect(bookUrl('reado', book)).toBe('https://reado.app/de')
    expect(bookUrl('fable', book)).toBe('https://fable.co')
    expect(bookUrl('bookie', book)).toBe('https://www.bookie.de/de')
  })

  it('no app: Open Library, by ISBN or search', () => {
    expect(openLibraryUrl(book)).toBe('https://openlibrary.org/isbn/9781635575637')
    expect(openLibraryUrl({ title: 'Piranesi' })).toBe('https://openlibrary.org/search?q=Piranesi')
    expect(bookButton(none, book)).toEqual({ app: null, href: 'https://openlibrary.org/isbn/9781635575637' })
    expect(bookButton({ ...none, goodreads: 'g' }, book)).toEqual({ app: 'goodreads', href: 'https://www.goodreads.com/book/isbn/9781635575637' })
  })
})
