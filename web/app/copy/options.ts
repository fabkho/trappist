import { shallowRef } from 'vue'
import { optionLabel, optionNames, type OptionKind, type ProfileOption } from '~/data/options'

/**
 * What a genre, drink or hobby key reads as, for every screen at once (owner's test round 2). The
 * labels are no copy any more: the Orga keeps them in the database (`app/data/options.ts`). The
 * options store reads them (cached on the device) and lays them here (`setOptionBook`); the
 * functions below read this book, so the sheet, Mein Profil, the wizard's preview, the Orga's
 * member page and the sentences of „Was euch verbindet“ all say the same, and follow a rename.
 * The book is reactive: a `computed` that names a key updates when the lists arrive or change.
 */
const book = shallowRef<readonly ProfileOption[]>([])

/** The options store lays the lists it has here. */
export function setOptionBook(options: readonly ProfileOption[]): void {
  book.value = options
}

/** The lists as the book holds them now. */
export function optionBook(): readonly ProfileOption[] {
  return book.value
}

/** "andere" before she has written her own word. */
export const OTHER_LABEL = 'Andere'

/** One key as it reads (an unknown one as its words, "red-bull" → "Red bull"). */
export function labelOf(kind: OptionKind, key: string): string {
  return key === 'andere' ? OTHER_LABEL : optionLabel(book.value, kind, key)
}

/** Keys as they read, in her order, "andere" as her own word. */
export function namesOf(kind: OptionKind, keys: readonly string[], other: string | null | undefined): string[] {
  return optionNames(book.value, kind, keys, other, OTHER_LABEL)
}
