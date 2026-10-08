/** The initials of a member without a photo, so every screen and a native port write the same two letters. */
export type InitialsAvatar = { initials: string }

/** The first letter of a word, skipping anything that is not one ("(Ida)" → "I"). */
function firstLetter(word: string): string {
  return word.match(/\p{L}/u)?.[0] ?? ''
}

/**
 * The letters of a member's fallback face: up to two initials, the first and
 * the last word of her name. Layout C has no coloured faces (the owner), so
 * there is nothing to pick from her id: the letters are all there is.
 */
export function initialsAvatar(name: string | null | undefined): InitialsAvatar {
  const words = (name ?? '').trim().split(/[\s-]+/).filter((w) => firstLetter(w) !== '')
  const first = words[0] ? firstLetter(words[0]) : ''
  const last = words.length > 1 ? firstLetter(words[words.length - 1]) : ''
  const initials = (first + last).toLocaleUpperCase('de-DE')
  return { initials }
}
