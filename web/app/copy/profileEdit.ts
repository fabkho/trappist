import type { EditGroup, EditRow } from '~/data/profileEdit'
import type { Platform } from '~/data/more'
import { weekendLabel, type WeekendName } from './volumes'

/**
 * „Profil bearbeiten“ as one page of settings rows (Libellus' Profile → Account): the groups' eyebrows and
 * footnotes, every row's label, and the sheet each opens (title, field label, hint). German, „du“.
 * The sentences a refusal brings are the database's (`app/data/profile.ts`); the checks the sheets make on the
 * device use the wizard's (`app/copy/wizard.ts`).
 */
export const profileEditCopy = {
  title: 'Profil bearbeiten',
  back: 'Zurück zum Profil',
  /** The hero's one mono line, like Libellus' „Library“ line. */
  eyebrow: 'Profil bearbeiten',
  empty: 'Noch leer',

  groups: {
    about: 'Über dich',
    read: 'Lesen',
    books: 'Bücher',
    more: 'Mehr über dich',
    links: 'Externe Links',
  } satisfies Record<EditGroup, string>,

  /** A quiet line under a group: who sees what. */
  footnotes: {
    about: (birthday: string | null) =>
      birthday
        ? `Die anderen sehen dein Alter und deinen Geburtstag (${birthday}), das Jahr nur die Orga.`
        : 'Die anderen sehen dein Alter und deinen Geburtstag, das Jahr nur die Orga.',
    links: 'Sehen nur Mitglieder, mit denen du verbunden bist.',
  },

  rows: {
    photo: 'Foto',
    name: 'Name',
    job: 'Beruf',
    birthday: 'Geburtstag',
    city: 'Wohnort',
    dreamcity: 'Würde gern leben in',
    bio: 'Über mich',
    weekends: 'Wochenenden',
    invite: 'Einladungscode einlösen',
    genres: 'Lieblingsgenres',
    language: 'Lesesprache',
    format: 'Lese-Format',
    top: 'Lieblingsbücher',
    hate: 'Hat mir nicht gefallen',
    sub: 'SuB-Leichen',
    subsize: 'SuB-Höhe',
    autobuy: 'Auto-Buy-Autor:innen',
    recommend: 'Buchempfehlung',
    screens: 'Serien & Filme',
    drinks: 'Drink der Wahl',
    hobbies: 'Hobbys',
    pets: 'Haustiere',
    emojis: 'Lieblings-Emojis',
    goodreads: 'Goodreads',
    reado: 'READO',
    fable: 'Fable',
    bookie: 'Bookie',
    instagram: 'Instagram',
    tiktok: 'TikTok',
  } satisfies Record<EditRow | 'birthday' | 'language', string>,

  /** What a row says when it has nothing to say. */
  photoSet: 'Foto gesetzt',
  photoNone: 'Initialen',
  /** The host is at every Volume. */
  volumesHost: 'Alle',
  language: { de: 'DE', en: 'EN', mixed: 'Beides', label: 'Lesesprache' },
  languageNames: { de: 'Deutsch', en: 'Englisch', mixed: 'Gemischt' },

  /** Sheets: the top bar's action, and a refusal's way back. */
  save: 'Sichern',
  done: 'Fertig',
  refusedGo: (row: string) => `Zu „${row}“`,
  refusedDismiss: 'Schließen',
  /** Under a group while a write is waiting for a connection. */
  offline: 'Wird gespeichert, sobald du wieder online bist.',

  sheets: {
    photo: { title: 'Foto' },
    name: { title: 'Name', label: 'Name', placeholder: 'Vor- und Nachname' },
    job: { title: 'Beruf', label: 'Beruf', placeholder: 'z. B. Lehrerin, Hebamme, Studentin', hint: 'Freiwillig, bis 60 Zeichen. Steht unter deinem Namen.' },
    city: { title: 'Wohnort' },
    dreamcity: {
      title: 'Würde gern leben in',
      label: 'Stadt',
      placeholder: 'z. B. Lissabon',
      hint: 'Eine Stadt, in der du gern mal für eine Zeit leben würdest. Freiwillig, bis 60 Zeichen.',
    },
    bio: { title: 'Über mich', label: 'Ein paar Sätze, die die anderen über dich lesen' },
    genres: { title: 'Lieblingsgenres' },
    drinks: { title: 'Drink der Wahl' },
    hobbies: { title: 'Hobbys' },
    format: { title: 'Lese-Format' },
    subsize: { title: 'SuB-Höhe' },
    autobuy: { title: 'Auto-Buy-Autor:innen', hint: 'Von wem kaufst du jedes Buch, ohne vorher reinzuschauen? Bis zu zehn. Darf auch leer bleiben.' },
    pets: { title: 'Haustiere' },
    recommend: {
      title: 'Buchempfehlung',
      hint: 'Ein Buch, das du jedem empfehlen würdest. Darf auch leer bleiben.',
      choose: 'Buch suchen',
      change: 'Anderes Buch suchen',
      remove: 'Empfehlung entfernen',
      noteLabel: 'Warum? Ein Satz dazu',
      notePlaceholder: 'z. B. Hat mich durch einen grauen Winter getragen.',
      noteHint: 'Freiwillig, bis 200 Zeichen. Steht unter dem Buch auf deinem Profil.',
    },
    emojis: { title: 'Lieblings-Emojis', label: 'Bis zu drei Emojis', hint: 'Mit der Emoji-Tastatur.' },
    top: { title: 'Lieblingsbücher', hint: 'Bis zu zehn. Darf auch leer bleiben.' },
    hate: { title: 'Hat mir nicht gefallen', hint: 'Bis zu zehn. Darf auch leer bleiben.' },
    sub: { title: 'SuB-Leichen', hint: 'Bücher, die zu lange ungelesen rumliegen. Bis zu zehn.' },
    screens: { title: 'Serien & Filme', hint: 'Drei bis zehn Titel, mit Poster. Darf auch leer bleiben.' },
    weekends: {
      title: 'Deine Wochenenden',
      host: 'Als Gastgeberin bist du bei allen Wochenenden dabei.',
      none: 'Noch kein Wochenende. Mit dem Code deines Wochenendes kommt es dazu.',
      source: 'Über deinen Einladungscode. Fehlt eins, trägt die Orga es nach.',
    },
    invite: {
      title: 'Einladungscode einlösen',
      hint: 'Warst du noch bei einem anderen Wochenende? Mit seinem Code kommt es dazu.',
      label: 'Einladungscode',
      placeholder: 'z. B. STILLE26',
      submit: 'Einlösen',
      missing: 'Bitte gib einen Einladungscode ein.',
      added: (weekend: WeekendName) => `„${weekendLabel(weekend)}“ gehört jetzt zu deinem Profil.`,
    },
  },

  /** One platform's sheet: its field, and where the name or link goes. */
  platforms: {
    goodreads: { label: 'Link zu deinem Profil', placeholder: 'goodreads.com/…', hint: 'Goodreads braucht den Link, ein Name allein führt nirgends hin.' },
    reado: { label: 'Dein Name dort', placeholder: '@deinname' },
    fable: { label: 'Link zu deinem Profil', placeholder: 'fable.co/fabler/…', hint: 'Fable kennt keine Namen, nur den Link zu deinem Profil.' },
    bookie: { label: 'Dein Name oder Link', placeholder: '@deinname', hint: 'Dein Name bei Bookie oder der Link zu deinem Profil.' },
    instagram: { label: 'Dein Name dort', placeholder: '@deinname' },
    tiktok: { label: 'Dein Name dort', placeholder: '@deinname' },
  } satisfies Record<Platform, { label: string; placeholder: string; hint?: string }>,
  /** The chip under an empty platform's field. */
  chip: (name: string) => `@${name} übernehmen`,
  chipsLabel: 'Aus deinen anderen Links',
}
