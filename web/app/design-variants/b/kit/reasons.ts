import { drinkNames, hobbyNames } from '~/copy/more'
import type { Book } from '~/data/profile'
import type { MoreAboutMe } from '~/data/more'
import { fold } from './covers'

/**
 * "Was euch verbindet" for the layout-B prototype, worked out in the browser from what both may
 * see anyway. A stand-in for the matching task's `shared_with()` (docs/matching/decision.md on
 * branch fabkho/bookretreats-matching): the same kinds of reasons, strongest first, no number.
 */
export type Side = {
  weekends: string[]
  genres: string[]
  top: Book[]
  hate: Book[]
  sub: Book[]
  more: MoreAboutMe | null
  city: string | null
}

export type Reason = { text: string; book?: Book }

const sameBook = (a: Book, b: Book) => fold(a.title) === fold(b.title)
const lastName = (author: string | null) => fold(author).split(' ').pop() ?? ''

function list(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`
}

export function reasonsBetween(me: Side, her: Side): Reason[] {
  const reasons: Reason[] = []
  for (const book of her.top) {
    if (me.top.some((mine) => sameBook(mine, book))) reasons.push({ text: `Ihr liebt beide ${book.title}`, book })
  }
  const weekends = her.weekends.filter((title) => me.weekends.includes(title))
  if (weekends.length) reasons.push({ text: `Ihr wart beide bei ${list(weekends)}` })
  for (const book of her.hate) {
    if (me.hate.some((mine) => sameBook(mine, book))) reasons.push({ text: `Ihr könnt beide mit ${book.title} nichts anfangen`, book })
  }
  for (const book of her.sub) {
    if (me.sub.some((mine) => sameBook(mine, book))) reasons.push({ text: `Bei euch beiden liegt ${book.title} ungelesen`, book })
  }
  if (!reasons.some((reason) => reason.book)) {
    const authors = her.top.filter((book) => book.author && me.top.some((mine) => lastName(mine.author) === lastName(book.author)))
    if (authors[0]) reasons.push({ text: `Ihr mögt beide ${authors[0].author}`, book: authors[0] })
  }
  const genres = her.genres.filter((genre) => me.genres.includes(genre))
  if (genres.length) reasons.push({ text: `Ihr lest beide gern ${list(genres)}` })
  if (her.city && me.city && fold(her.city) === fold(me.city)) reasons.push({ text: `Ihr wohnt beide in ${her.city}` })
  if (me.more && her.more) {
    const screens = her.more.screens.filter((title) => me.more!.screens.some((mine) => fold(mine) === fold(title)))
    if (screens[0]) reasons.push({ text: `Ihr schaut beide ${screens[0]}` })
    const hobbies = hobbyNames(her.more).filter((name) => hobbyNames(me.more!).includes(name))
    if (hobbies.length) reasons.push({ text: `Ihr mögt beide ${list(hobbies)}` })
    const drinks = drinkNames(her.more).filter((name) => drinkNames(me.more!).includes(name))
    if (drinks[0] && reasons.length < 3) reasons.push({ text: `${drinks[0]} für beide` })
  }
  return reasons
}

/** The reasons as one or two short sentences for a card; the first book for its cover. */
export function summary(reasons: Reason[]): { lead: string; more: string | null; book: Book | null } | null {
  if (!reasons.length) return null
  return {
    lead: reasons[0]!.text,
    more: reasons[1] ? reasons[1].text.replace(/^Ihr /, 'und ').replace(/^Bei euch beiden /, 'und bei beiden ') : null,
    book: reasons.find((reason) => reason.book)?.book ?? null,
  }
}
