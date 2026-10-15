/**
 * Her two places as the screens show and check them (Testrunde 10): the one label of the profile head
 * („Hannover · Greifswald“) and the one rule the forms own — the second place must be a *different*
 * place (two equal names are one place; the database drops a duplicate as the backstop, too).
 *
 * Pure and framework-free, so Vitest drives it in plain Node (tests/places.test.ts). The distance
 * between two places is not computed here: matching and every km a member sees are the database's
 * (`matching_km`, matching_compare), and the client only ever shows what it sends.
 */

/** What the label needs of a place: its name, spelled the way it is stored or picked. */
export type NamedPlace = { name: string }

/** How two places are joined where both are named at once (the profile head's mono line, a row's value). */
export const PLACE_SEPARATOR = ' · '

/**
 * Her places as one label: `'Hannover · Greifswald'`, `'Hannover'` for one, `''` for none. Blank
 * names (a field she has not filled) count as none.
 */
export function placeNames(...names: Array<string | null | undefined>): string {
  return names
    .map((name) => name?.trim() ?? '')
    .filter((name) => name !== '')
    .join(PLACE_SEPARATOR)
}

/**
 * Names as two places may be spelled and still be the same place: case, accents and the spaces
 * around them do not count. Not as generous as the database's `matching_fold` (no articles, no
 * punctuation beyond spaces): the forms only have to catch what she would otherwise type twice.
 */
const fold = (name: string) =>
  name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('de-DE')
    .replace(/\s+/g, ' ')
    .trim()

/** Whether two chosen places are the same place. Without both (or without a name) they never are. */
export function samePlace(a: NamedPlace | null | undefined, b: NamedPlace | null | undefined): boolean {
  if (!a || !b) return false
  const name = fold(a.name)
  return name !== '' && name === fold(b.name)
}
