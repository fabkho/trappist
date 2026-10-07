import type { Reason, ReasonKind } from '~/data/matching'
import { genreNames } from './genres'
import { drinkNames, hobbyNames } from './more'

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
 * A weekend after "Ihr wart beide …": the title's leading article turned dative
 * („Die Stille des Waldes“ → „bei der Stille des Waldes“, „Das Lesefest“ →
 * „beim Lesefest“), a title without one as it is („bei Volumne 16“).
 */
export function atWeekend(title: string): string {
  const t = title.trim()
  const article = /^(die|der|das|ein|eine)\s+(.+)$/i.exec(t)
  if (!article) return `bei ${t}`
  const rest = article[2]!
  switch (article[1]!.toLowerCase()) {
    case 'die':
    case 'eine':
      return `bei der ${rest}`
    default:
      return `beim ${rest}`
  }
}

const SENTENCES: { [K in ReasonKind]: (reason: Extract<Reason, { kind: K }>) => string } = {
  book: (r) => `Ihr liebt beide ${quote(r.title)}`,
  weekend: (r) => `Ihr wart beide ${andList(r.titles.map(atWeekend))}`,
  dislike: (r) => `Ihr könnt beide nichts mit ${quote(r.title)} anfangen`,
  sub: (r) => `Bei euch beiden liegt ${quote(r.title)} ungelesen`,
  city: (r) => `Ihr wohnt beide in ${r.city}`,
  author: (r) => `Ihr mögt beide ${r.name}`,
  near: (r) => `Ihr wohnt nur etwa ${r.km} km auseinander`,
  sub_love: (r) =>
    r.loves === 'her'
      ? `${quote(r.title)} ist eins ihrer Lieblingsbücher und liegt auf deinem SuB`
      : `${quote(r.title)} liegt auf ihrem SuB, und du liebst es`,
  genre: (r) => `Ihr lest beide gern ${andList(genreNames(r.keys, r.other))}`,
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
