/**
 * The tab shell's sentences: tab bar, the locked Karte and Inbox, the
 * placeholders, Mein Profil and Einstellungen. German, "du" (docs/DESIGN.md §9).
 */
export const shell = {
  tabs: {
    label: 'Hauptnavigation',
    karte: 'Karte',
    inbox: 'Inbox',
    profil: 'Profil',
    locked: (tab: string) => `${tab}, gesperrt`,
  },

  // The parts of an unfinished profile the gate names, in the order the wizard asks for them.
  missing: {
    about: 'deine Angaben zu dir',
    weekends: 'deine Wochenenden',
    genre: 'dein Lieblingsgenre',
    books: 'dein erstes Lieblingsbuch',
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
      title: 'Die Inbox ist noch zu',
      text: 'Anfragen und Nachrichten gibt es, sobald dein Profil vollständig ist.',
    },
  },

  loadFailed: {
    banner: 'Dein Profil konnte nicht geladen werden. Bitte versuch es noch einmal.',
    retry: 'Erneut laden',
  },

  karte: {
    title: 'Die Karte kommt bald',
    text: 'Hier siehst du bald, wer von den Wochenenden wo zu Hause ist.',
  },

  inbox: {
    heading: 'Inbox',
    title: 'Noch nichts los',
    text: 'Sobald dich jemand anfragt oder dir schreibt, findest du es hier.',
  },

  profile: {
    heading: 'Profil',
    unnamed: 'Dein Name fehlt noch',
    edit: 'Bearbeiten',
    editLabel: 'Profil bearbeiten',
    weekends: 'Wochenenden',
    genre: 'Lieblingsgenre',
    hate: 'Nicht meins',
    top: 'Top 3',
    about: 'Über mich',
    settings: 'Einstellungen',
    incomplete: {
      title: 'Dein Profil ist noch nicht fertig',
      text: 'Karte und Inbox öffnen sich, sobald du es abgeschlossen hast.',
    },
    weekendsLoadFailed: 'Deine Wochenenden konnten nicht geladen werden.',
  },

  settings: {
    title: 'Einstellungen',
    back: 'Zurück zum Profil',
    account: 'Konto',
    email: 'E-Mail',
    legal: 'Rechtliches',
    privacy: 'Datenschutz',
    imprint: 'Impressum',
    signOut: 'Abmelden',
  },

  /** The member's Genre keys (app/data/profile.ts `GENRES`) as the screens say them. */
  genres: {
    'literarische-fiktion': 'Literarische Fiktion',
    klassiker: 'Klassiker',
    'krimi-thriller': 'Krimi & Thriller',
    'fantasy-sf': 'Fantasy & Science-Fiction',
    romance: 'Romance',
    'historischer-roman': 'Historischer Roman',
    sachbuch: 'Sachbuch',
    'biografie-memoir': 'Biografie & Memoir',
    lyrik: 'Lyrik',
    'young-adult': 'Young Adult',
    andere: 'Andere',
  },
} as const

/** "a", "a und b", "a, b und c". */
function listGerman(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`
}

export const LEGAL_LINKS = {
  privacy: 'https://bookretreats.de/privacy',
  imprint: 'https://bookretreats.de/imprint',
} as const
