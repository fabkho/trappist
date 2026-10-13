import { BOOK_APP_NAMES, type BookApp } from '~/data/bookLinks'

/** The sheet a book on another member's profile opens (components/profile/BookSheet.vue). */
export const bookSheet = {
  title: 'Buch',
  done: 'Fertig',
  by: (author: string) => `von ${author}`,
  blurbHeading: 'Klappentext',
  noBlurb: 'Zu diesem Buch haben wir keinen Klappentext.',
  open: (app: BookApp | null) => (app ? `In ${BOOK_APP_NAMES[app]} öffnen` : 'Bei Open Library ansehen'),
  openHint: 'Öffnet sich in einem neuen Tab, die App übernimmt, wenn sie installiert ist.',
}
