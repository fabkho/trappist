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
    feed: 'Feed',
    profil: 'Profil',
    locked: (tab: string) => `${tab}, gesperrt`,
  },

  // What an unfinished profile still lacks: what complete_profile() asks (spec 4.2), and nothing more.
  missing: {
    about: 'deine Angaben zu dir',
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
    feed: {
      title: 'Der Feed ist noch zu',
      text: 'Beiträge lesen und schreiben kannst du, sobald dein Profil vollständig ist.',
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
    /** Her weekends: a numbered Volume or one with a title of its own (owner's round r10). */
    weekends: 'Wochenenden',
    /** The host's weekends part, on her own profile and on her sheet: instead of the numbers. */
    weekendsHost: 'Bei allen Wochenenden dabei, als Gastgeberin',
    genres: 'Lieblingsgenres',
    hate: 'Hat mir nicht gefallen',
    /** The row of her Auto-Buy-Autor:innen under „Online“ (round photos, the name under each). */
    autobuy: 'Auto-Buy-Autor:innen',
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
    /**
     * „Profil vervollständigen“: the calm card on her own profile while a photo, her genres, her
     * Lieblingsbücher or her words are missing (components/shell/missing.ts). The button resumes the wizard.
     */
    complete: {
      title: 'Profil vervollständigen',
      /** „Foto und Lieblingsbücher fehlen noch“ (singular: „Foto fehlt noch“). */
      missing: (labels: string[]) => `${listGerman(labels)} ${labels.length === 1 ? 'fehlt' : 'fehlen'} noch.`,
      action: 'Weitermachen',
      gaps: { photo: 'Foto', genres: 'Genres', top: 'Lieblingsbücher', bio: 'Über mich' },
    },
    /** An edit the database refused after she had left the form: the banner leads back to it. */
    refusedDismiss: 'Ausblenden',
    /** The facts sheet of a profile (layout C): a mono label beside each value. */
    facts: {
      reads: 'Liest',
      drinks: 'Trinkt',
      hobbies: 'Hobbys',
      weekends: 'Wochenenden',
      /** Lese-Format, SuB-Höhe, Haustiere (test round 8). */
      format: 'Format',
      sub: 'Sub',
      pets: 'Haustiere',
      /** The city she would like to live in for a while (the owner's wording). */
      dreamCity: 'Würde gern mal leben in',
      /** The section of her links: one row per platform, each a link out. */
      online: 'Online',
      /** A Goodreads link reads like this (her name there is not part of the link). */
      openProfile: 'Profil öffnen',
      instagram: 'Instagram',
      goodreads: 'Goodreads',
      reado: 'READO',
      fable: 'Fable',
      bookie: 'Bookie',
      tiktok: 'TikTok',
      /** After her genres: the language she reads in. */
      readsIn: (language: 'de' | 'en' | 'mixed') =>
        language === 'mixed' ? 'auf Deutsch & Englisch' : language === 'en' ? 'auf Englisch' : 'auf Deutsch',
    },
    /** The one book she recommends to everyone: the heading over its card, and the empty place on her own profile. */
    recommend: {
      heading: 'Empfiehlt jedem',
      add: 'Buchempfehlung ergänzen',
      open: (title: string) => `${title} öffnen`,
    },
    /** Her books in three piles, each under its own heading: the Lieblingsbücher, the SuB-Leichen, Hat mir nicht gefallen (`hate`). */
    books: {
      sub: 'SuB-Leichen',
      /** What a SuB is, under its heading: the owner asked. */
      subHint: 'Gekauft, aber noch nicht gelesen.',
      addTop: 'Lieblingsbuch ergänzen',
      addSub: 'SuB-Leiche ergänzen',
      addScreen: 'Serie oder Film ergänzen',
      addAuthor: 'Autor:in ergänzen',
    },
    screens: 'Serien & Filme',
  },
} as const

/** "a", "a und b", "a, b und c". */
function listGerman(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`
}
