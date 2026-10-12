import type { Reason, ReasonKind } from '~/data/matching'
import { genreNames } from './genres'
import { drinkNames, hobbyNames } from './more'
import { volumeLabel } from './volumes'

/**
 * „Was euch verbindet“ and „Vielleicht passt ihr zusammen“ (docs/matching/decision.md):
 * the database sends reasons as data (`app/data/matching.ts`), this turns each into a
 * sentence for her ("du" = the signed-in member, "sie" = the other one). German, "du";
 * no number, never the word „Match“. Book titles in German single quotes, ‚…‘.
 */
export const matching = {
  /** The tile on the profile sheet and in the request cards. */
  title: 'Was euch verbindet',
  /** The tile when they share nothing yet (a quiet tile, not hidden). */
  nothingYet: 'Noch nicht viel. Vielleicht findet ihr es im Gespräch heraus.',
  /** The label of the one playful line under the reasons (kind `spark`). */
  spark: 'Gesprächsstoff',

  /** The cover shelf in Friends. */
  suggestions: {
    title: 'Vielleicht passt ihr zusammen',
    open: 'Ansehen',
  },

  /** The switch in Einstellungen. */
  optOut: {
    label: 'In Vorschlägen erscheinen',
    note: 'Aus: Du wirst niemandem mehr vorgeschlagen. Was ihr gemeinsam habt, sehen andere weiter auf deinem Profil, so wie du auf ihrem.',
    saveFailed: '„In Vorschlägen erscheinen“ konnte nicht gespeichert werden. Bitte versuch es noch einmal.',
  },
}

const quote = (title: string) => `‚${title}‘`

/** "A", "A und B", "A, B und C". */
export function andList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} und ${items.at(-1)}`
}

/**
 * The shared genres in a sentence: any member may list as many as she likes (no maximum), so more than
 * three shared ones say the first three and „und mehr“ instead of a line that never ends.
 */
const MOST_GENRES_SAID = 3
export function sharedGenres(names: readonly string[]): string {
  if (names.length <= MOST_GENRES_SAID) return andList(names)
  return `${names.slice(0, MOST_GENRES_SAID).join(', ')} und mehr`
}

/** The Volumes after „Ihr wart beide …“: „bei Volume 3“, „bei Volume 1 und Volume 3“. */
const atVolumes = (volumes: readonly number[]) => `bei ${andList(volumes.map(volumeLabel))}`

const SENTENCES: { [K in ReasonKind]: (reason: Extract<Reason, { kind: K }>) => string } = {
  book: (r) => `Ihr liebt beide ${quote(r.title)}`,
  weekend: (r) => `Ihr wart beide ${atVolumes(r.volumes)}`,
  dislike: (r) => `Ihr könnt beide nichts mit ${quote(r.title)} anfangen`,
  sub: (r) => `Bei euch beiden liegt ${quote(r.title)} ungelesen`,
  city: (r) => `Ihr wohnt beide in ${r.city}`,
  autobuy: (r) => `Von ${r.name} kauft ihr beide jedes Buch ungesehen`,
  author: (r) => `Ihr mögt beide ${r.name}`,
  near: (r) => `Ihr wohnt nur etwa ${r.km} km auseinander`,
  sub_love: (r) =>
    r.loves === 'her'
      ? `${quote(r.title)} ist eins ihrer Lieblingsbücher und liegt auf deinem SuB`
      : `${quote(r.title)} liegt auf ihrem SuB, und du liebst es`,
  genre: (r) => `Ihr lest beide gern ${sharedGenres(genreNames(r.keys, r.other))}`,
  screen: (r) => `Ihr schaut beide gern ${quote(r.title)}`,
  hobby: (r) => `Ihr mögt beide ${andList(hobbyNames({ hobbies: r.keys, hobbyOther: r.other }))}`,
  language: (r) =>
    r.language === 'en' ? 'Ihr lest beide am liebsten auf Englisch' : 'Ihr lest beide mal auf Deutsch, mal auf Englisch',
  drink: (r) => `Beim Lesen trinkt ihr beide am liebsten ${andList(drinkNames({ drinks: r.keys, drinkOther: r.other }))}`,
  emoji: (r) => `Ihr habt dieselben Lieblings-Emojis: ${r.emojis.join(' ')}`,
  spark: (r) =>
    r.loves === 'her'
      ? `Sie liebt ${quote(r.title)}, du konntest nichts damit anfangen`
      : `Du liebst ${quote(r.title)}, sie konnte nichts damit anfangen`,
}

/**
 * One reason as she reads it, without a full stop (the tile lists them with ✦).
 * A `spark` comes without its label: show `matching.spark` with it.
 */
export function reasonSentence(reason: Reason): string {
  return (SENTENCES[reason.kind] as (r: Reason) => string)(reason)
}

/**
 * The reasons for the tile: the sentences (at most `max`, Gesprächsstoff not
 * counted) and the Gesprächsstoff line apart, or null without one.
 */
export function reasonLines(reasons: readonly Reason[], max = 4): { lines: string[]; spark: string | null } {
  const spark = reasons.find((r) => r.kind === 'spark')
  return {
    lines: reasons.filter((r) => r.kind !== 'spark').slice(0, max).map(reasonSentence),
    spark: spark ? reasonSentence(spark) : null,
  }
}

/** A sentence in pieces, book titles apart, so a screen can set a title in the serif (without its quotes). */
export type SentencePart = { text: string; title: boolean }

/** „Ihr liebt beide ‚Altes Land‘“ → „Ihr liebt beide “ + the title „Altes Land“. */
export function sentenceParts(sentence: string): SentencePart[] {
  const parts: SentencePart[] = []
  let at = 0
  for (const hit of sentence.matchAll(/‚([^‘]+)‘/g)) {
    if (hit.index > at) parts.push({ text: sentence.slice(at, hit.index), title: false })
    parts.push({ text: hit[1]!, title: true })
    at = hit.index + hit[0].length
  }
  if (at < sentence.length) parts.push({ text: sentence.slice(at), title: false })
  return parts
}

/**
 * A second reason after a first, as one runs on from the other on a card:
 * „Ihr wart beide bei …“ → „und wart beide bei …“, „Bei euch beiden …“ →
 * „und bei euch beiden …“.
 */
export function andSentence(reason: Reason): string {
  const sentence = reasonSentence(reason)
  if (sentence.startsWith('Ihr ')) return `und ${sentence.slice(4)}`
  if (/^(Bei(m)?|Von) /.test(sentence)) return `und ${sentence[0]!.toLowerCase()}${sentence.slice(1)}`
  return `und ${sentence}`
}

const ABOUT_HER: { [K in ReasonKind]: (reason: Extract<Reason, { kind: K }>) => string } = {
  book: (r) => `liebt auch ${quote(r.title)}`,
  weekend: (r) => `war auch ${atVolumes(r.volumes)}`,
  dislike: (r) => `kann auch nichts mit ${quote(r.title)} anfangen`,
  sub: (r) => `hat ${quote(r.title)} auch ungelesen liegen`,
  city: (r) => `wohnt auch in ${r.city}`,
  autobuy: (r) => `kauft auch jedes Buch von ${r.name}`,
  author: (r) => `mag auch ${r.name}`,
  near: (r) => `wohnt nur etwa ${r.km} km entfernt`,
  sub_love: (r) =>
    r.loves === 'her' ? `liebt ${quote(r.title)} von deinem SuB` : `hat ${quote(r.title)} auf dem SuB, du liebst es`,
  genre: (r) => `liest auch gern ${sharedGenres(genreNames(r.keys, r.other))}`,
  screen: (r) => `schaut auch gern ${quote(r.title)}`,
  hobby: (r) => `mag auch ${andList(hobbyNames({ hobbies: r.keys, hobbyOther: r.other }))}`,
  language: (r) => (r.language === 'en' ? 'liest auch am liebsten auf Englisch' : 'liest auch mal Deutsch, mal Englisch'),
  drink: (r) => `trinkt beim Lesen auch am liebsten ${andList(drinkNames({ drinks: r.keys, drinkOther: r.other }))}`,
  emoji: (r) => `hat dieselben Lieblings-Emojis: ${r.emojis.join(' ')}`,
  spark: (r) =>
    r.loves === 'her' ? `liebt ${quote(r.title)}, du eher nicht` : `kann nichts mit ${quote(r.title)} anfangen, du liebst es`,
}

/**
 * The strongest reason worded about her, under her name on a suggestion's cover
 * („Ida Brandt“ · „liebt auch ‚Altes Land‘“). Gesprächsstoff only when there is
 * nothing else; null without a reason.
 */
export function aboutHer(reasons: readonly Reason[]): string | null {
  const reason = reasons.find((r) => r.kind !== 'spark') ?? reasons[0]
  return reason ? (ABOUT_HER[reason.kind] as (r: Reason) => string)(reason) : null
}
