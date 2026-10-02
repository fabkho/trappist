/**
 * The six warm fills for a member without a photo (docs/DESIGN.md, "Avatar
 * fallback palette"), as theme token names: `bg-avatar1` … `bg-avatar6` in
 * Tailwind, `--color-avatar1` … in CSS.
 */
export const AVATAR_FILLS = ['avatar1', 'avatar2', 'avatar3', 'avatar4', 'avatar5', 'avatar6'] as const
export type AvatarFill = (typeof AVATAR_FILLS)[number]

export type InitialsAvatar = { initials: string; fill: AvatarFill }

/**
 * 32-bit FNV-1a over the string's UTF-16 code units. Spelled out rather than
 * borrowed so a native port computes the same fill for the same member: the
 * colour is part of how members recognise each other.
 */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** The first letter of a word, skipping anything that is not one ("(Ida)" → "I"). */
function firstLetter(word: string): string {
  return word.match(/\p{L}/u)?.[0] ?? ''
}

/**
 * The fallback avatar: up to two initials (first and last word of the name)
 * and a fill picked from the user id, so it never changes when she renames
 * herself. `fill` is `AVATAR_FILLS[fnv1a(lowercased id) % 6]`.
 */
export function initialsAvatar(userId: string, name: string | null | undefined): InitialsAvatar {
  const words = (name ?? '').trim().split(/[\s-]+/).filter((w) => firstLetter(w) !== '')
  const first = words[0] ? firstLetter(words[0]) : ''
  const last = words.length > 1 ? firstLetter(words[words.length - 1]) : ''
  const initials = (first + last).toLocaleUpperCase('de-DE')
  const fill = AVATAR_FILLS[fnv1a(userId.toLowerCase()) % AVATAR_FILLS.length]
  return { initials, fill }
}
