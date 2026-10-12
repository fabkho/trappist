/**
 * The tab shell's sentences: tab bar, the locked Karte and Friends, the
 * placeholders and Mein Profil (Einstellungen: `copy/settings.ts`). German, "du" (docs/DESIGN.md §9).
 */
export const shell = {
  tabs: {
    label: 'Hauptnavigation',
    karte: 'Karte',
    /** English on purpose, in the German UI too (docs/matching/decision.md). */
    inbox: 'Friends',
    profil: 'Profil',
    locked: (tab: string) => `${tab}, gesperrt`,
  },

  // The parts of an unfinished profile the gate names, in the order the wizard asks for them.
  missing: {
    about: 'deine Angaben zu dir',
    genres: 'deine Lieblingsgenres',
    books: 'drei Lieblingsbücher',
    nothing: 'ein paar letzte Angaben',
    sentence: (parts: string[]) => `Es fehlen noch ${listGerman(parts)}.`,
  },

  locked: {
    finish: 'Profil fertig machen',
    karte: {
      title: 'Die Karte ist noch zu',
      text: 'Sie öffnet sich, sobald dein Profil vollständig ist.',
    },
    inbox: {
      title: 'Friends ist noch zu',
      text: 'Anfragen und Nachrichten gibt es, sobald dein Profil vollständig ist.',
    },
  },

  loadFailed: {
    banner: 'Dein Profil konnte nicht geladen werden. Bitte versuch es noch einmal.',
    retry: 'Erneut laden',
  },

  inbox: {
    heading: 'Friends',
    title: 'Noch nichts los',
    text: 'Sobald dich jemand anfragt oder dir schreibt, findest du es hier.',
  },

  profile: {
    heading: 'Profil',
    unnamed: 'Dein Name fehlt noch',
    edit: 'Bearbeiten',
    editLabel: 'Profil bearbeiten',
    /** Her weekends are Volumes to the members (owner's round r5): the Orga keeps „Wochenenden“. */
    weekends: 'Volumes',
    /** The host's Volumes part, on her own profile and on her sheet: instead of the numbers. */
    weekendsHost: 'Bei allen Volumes dabei, als Gastgeberin',
    genres: 'Lieblingsgenres',
    hate: 'Nicht meins',
    top: 'Lieblingsbücher',
    about: 'Über mich',
    settings: 'Einstellungen',
    /** The group at the end of Mein Profil: Einstellungen and the theme. */
    account: 'Konto',
    /**
     * The theme switch (utils/theme.ts): on is Papier, Libellus' light room; off is
     * Blau, Bookretreats' own colours and the default a member sees.
     */
    themePapier: 'Papier-Theme',
    /** An admin who hid her profile from members (Einstellungen): a quiet line under the head. */
    hidden: 'Für Mitglieder ausgeblendet',
    incomplete: {
      title: 'Dein Profil ist noch nicht fertig',
      text: 'Karte und Friends öffnen sich, sobald du es abgeschlossen hast.',
    },
    /** An edit the database refused after she had left the form: the banner leads back to it. */
    refusedDismiss: 'Ausblenden',
    /** The facts sheet of a profile (layout C): a mono label beside each value. */
    facts: {
      reads: 'Liest',
      drinks: 'Trinkt',
      hobbies: 'Hobbys',
      weekends: 'Volumes',
      /** The section of her links: one row per platform, each a link out. */
      online: 'Online',
      /** A Goodreads link reads like this (her name there is not part of the link). */
      openProfile: 'Profil öffnen',
      instagram: 'Instagram',
      goodreads: 'Goodreads',
      reado: 'READO',
      storygraph: 'StoryGraph',
      tiktok: 'TikTok',
      /** After her genres: the language she reads in. */
      readsIn: (language: 'de' | 'en' | 'mixed') =>
        language === 'mixed' ? 'auf Deutsch & Englisch' : language === 'en' ? 'auf Englisch' : 'auf Deutsch',
    },
    /** Her books in three piles, each under its own heading: the Lieblingsbücher, the SuB-Leichen, Nicht meins (`hate`). */
    books: {
      sub: 'SuB-Leichen',
      /** What a SuB is, under its heading: the owner asked. */
      subHint: 'Gekauft, aber noch nicht gelesen.',
      addTop: 'Lieblingsbuch ergänzen',
      addSub: 'SuB-Leiche ergänzen',
      addScreen: 'Serie oder Film ergänzen',
    },
    screens: 'Serien & Filme',
  },
} as const

/** "a", "a und b", "a, b und c". */
function listGerman(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`
}
