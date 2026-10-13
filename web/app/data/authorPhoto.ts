import { OL_AUTHOR_KEY } from './authorSearch'

/**
 * An author's photo, derived from the Open Library key stored with her Auto-Buy row (`autobuy_authors.ol_key`),
 * nothing stored besides: the picture lives at Open Library, the phone loads it from there (the Datenschutz
 * says so, as for the book covers' proxy it deliberately does not: the phone's IP reaches Open Library here).
 * `?default=false` makes Open Library answer 404 where it has no photo, so the avatar falls back to the
 * initials (UiAvatar drops a failed image). `S` (58 px) is for the small avatars of lists, `M` (180 px) from
 * 40 px up. A free-text author (no key, or a malformed one) has no photo.
 */
export const AUTHOR_PHOTO_BASE = 'https://covers.openlibrary.org/a/olid'

export type AuthorPhotoSize = 'S' | 'M'

export function authorPhotoUrl(olKey: string | null | undefined, size: AuthorPhotoSize = 'M'): string | null {
  if (!olKey || !OL_AUTHOR_KEY.test(olKey)) return null
  return `${AUTHOR_PHOTO_BASE}/${olKey}-${size}.jpg?default=false`
}
