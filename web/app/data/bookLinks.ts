import type { Handles } from './more'

/**
 * Where "In <App> öffnen" leads (the sheet a book on another member's profile opens): the viewer's own book app,
 * taken from her own profile links, in this order. StoryGraph is not one of the six links a member can enter, so it
 * is not in the list. Framework-free: Vitest drives it in plain Node (tests/book-links.test.ts).
 *
 * What each app offers (checked with curl, 2026-10-13; docs/parity.md "Buchblatt"):
 * - Goodreads: `goodreads.com/book/isbn/<isbn>` redirects to the book's page (200); without an ISBN `goodreads.com/search?q=`.
 * - READO: a public site that answers every request with a Cloudflare challenge (403): no book or search URL could be
 *   verified, so the link is the app's home (`reado.app/de`), which the READO app takes over where it is installed.
 * - Fable: `fable.co/search?q=` answers 200 but ignores the query (the single-page app's home), so the link is `fable.co`.
 * - Bookie: no public book or search URL (`bookie.de/de` is the page); the link is that home.
 */
export const BOOK_APPS = ['goodreads', 'reado', 'fable', 'bookie'] as const
export type BookApp = (typeof BOOK_APPS)[number]

/** What the button says: "In Goodreads öffnen". */
export const BOOK_APP_NAMES: Record<BookApp, string> = { goodreads: 'Goodreads', reado: 'READO', fable: 'Fable', bookie: 'Bookie' }

/** The book as far as it is known: an older book has neither ISBN nor Klappentext. */
export type LinkedBook = { title: string; author?: string | null; isbn?: string | null }

/** The first app (Goodreads → READO → Fable → Bookie) the viewer has a link for; null when none. */
export function bookAppOf(handles: Partial<Pick<Handles, BookApp>> | null | undefined): BookApp | null {
  return BOOK_APPS.find((app) => (handles?.[app] ?? '').trim() !== '') ?? null
}

const ISBN = /^([0-9]{13}|[0-9]{9}[0-9Xx])$/

/** "Piranesi Susanna Clarke": what a search is asked for. */
function searchText(book: LinkedBook): string {
  return [book.title, book.author].map((part) => (part ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ')
}

/** The book's address in one of the apps (a search or the home where the app has no book URL), always https. */
export function bookUrl(app: BookApp, book: LinkedBook): string {
  const isbn = book.isbn && ISBN.test(book.isbn) ? book.isbn : null
  switch (app) {
    case 'goodreads':
      return isbn
        ? `https://www.goodreads.com/book/isbn/${isbn}`
        : `https://www.goodreads.com/search?q=${encodeURIComponent(searchText(book))}`
    case 'reado':
      return 'https://reado.app/de'
    case 'fable':
      return 'https://fable.co'
    case 'bookie':
      return 'https://www.bookie.de/de'
  }
}

/** Open Library, for a viewer with none of the apps: the edition by ISBN, else a search. */
export function openLibraryUrl(book: LinkedBook): string {
  const isbn = book.isbn && ISBN.test(book.isbn) ? book.isbn : null
  return isbn ? `https://openlibrary.org/isbn/${isbn}` : `https://openlibrary.org/search?q=${encodeURIComponent(searchText(book))}`
}

/** The button of the sheet: which app (null: Open Library) and where it leads. */
export function bookButton(handles: Partial<Pick<Handles, BookApp>> | null | undefined, book: LinkedBook): { app: BookApp | null; href: string } {
  const app = bookAppOf(handles)
  return { app, href: app ? bookUrl(app, book) : openLibraryUrl(book) }
}
