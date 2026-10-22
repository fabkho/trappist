import type { FeedBookStatus } from '~/data/feedBook'

/**
 * The sentences of the Feed's book posts (r10-feed-book): „Lese gerade“, „Gerade beendet“, „Lese ich als Nächstes“,
 * „Wer liest mit?“ and a passage from a book — the card, the sheets they open, the composer. German, "du". The refusals
 * of the database are `FEED_ERRORS` (data/feed.ts). Never the word „Match“.
 */
/** The viewer's own label on a face and in the joiner line (the line itself turns it into „du“). */
const ME = 'Du'

export const feedBook = {
  /** The chip on the card and the pills of the composer. */
  status: {
    reading: 'Lese gerade',
    finished: 'Gerade beendet',
    next: 'Lese ich als Nächstes',
    buddy: 'Wer liest mit?',
    quote: 'Stelle',
  } satisfies Record<FeedBookStatus, string>,

  card: {
    /** A tap on the cover and title: the book sheet (the profile's). */
    openBook: (title: string) => `Buch öffnen: ${title}`,
    /** Said after the card's words for a screen reader: what a tap does. */
    openHint: 'Buch öffnen',
    progressLabel: 'Lesefortschritt',
    page: (page: number) => `Seite ${page}`,
    pageOf: (page: number, pages: number) => `Seite ${page} / ${pages}`,
    percent: (p: number) => `${p} %`,
    stars: (stars: number) => `${stars} von 5 Sternen`,
  },

  shelf: {
    sub: 'Steht auch auf deinem SuB',
    top: 'Eines deiner Lieblingsbücher',
  },

  buddy: {
    from: (date: string) => `ab ${date}`,
    join: 'Ich bin dabei',
    joined: 'Du bist dabei',
    joinBusy: 'Einen Moment …',
    leaveHint: 'Tippe noch einmal, wenn du doch nicht dabei bist.',
    /** Under her own call. */
    ownHint: 'Wer mitliest, steht hier.',
    nobody: 'Noch niemand dabei. Sei die Erste.',
    me: ME,
    /**
     * The line under the faces. `names` are first names, and the viewer's own `me` label („Du“) may be among them; she
     * always goes last, as „du“, and the verb follows her: „Mira, Jonas und du seid dabei“, „Du bist dabei“,
     * „Mira, du und 3 weitere seid dabei“. Without her: „Mira und Jonas sind dabei“, „Mira, Jonas und 3 weitere sind dabei“.
     */
    who: (names: string[], more: number) => {
      const mine = names.includes(ME)
      const others = names.filter((name) => name !== ME)
      const items = [...others, ...(mine ? ['du'] : []), ...(more > 0 ? [`${more} weitere`] : [])]
      if (items.length === 0) return ''
      const list = items.length === 1 ? items[0]! : `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]}`
      const shown = list.charAt(0).toUpperCase() + list.slice(1)
      if (mine) return items.length === 1 ? `${shown} bist dabei` : `${shown} seid dabei`
      return `${shown} ${items.length === 1 && more === 0 ? 'ist' : 'sind'} dabei`
    },
    whoLabel: 'Wer liest mit? Liste öffnen',
  },

  joiners: {
    title: 'Wer liest mit?',
    done: 'Fertig',
    count: (n: number) => (n === 0 ? 'Noch niemand dabei' : n === 1 ? '1 Mitleserin' : `${n} Mitleserinnen`),
    loading: 'Die Liste wird geladen …',
    failed: 'Die Liste konnte nicht geladen werden. Bitte versuch es noch einmal.',
    retry: 'Erneut laden',
    face: (name: string) => `${name}, Profil öffnen`,
    /** After a joiner's name, for the call's author only, once the group exists and the joiner is in it. */
    inChat: 'im Chat',
    inChatLabel: (name: string) => `${name}, im Chat`,
  },

  /**
   * The call's group chat (docs/plans/groups.md, § UI's table; D15, D16, D17, D24), under the card and in the sheet „Wer liest
   * mit?“. A button only for a member who joined the read; the author's lines say what she can do next.
   */
  chat: {
    /** The author, no group yet. */
    none: 'Noch kein Gruppenchat',
    waiting: 'Erstellen kannst du ihn, sobald jemand dabei ist.',
    create: 'Gruppenchat erstellen',
    /** Under the button: whom the creation invites, „Lena, Sofia und Greta“ / „Lena, Sofia und 4 weitere“. */
    invites: (names: string[], more: number) => {
      const items = [...names, ...(more > 0 ? [`${more} weitere`] : [])]
      if (items.length === 0) return ''
      if (items.length === 1) return `${items[0]} bekommt eine Einladung.`
      return `${items.slice(0, -1).join(', ')} und ${items[items.length - 1]} bekommen eine Einladung.`
    },
    open: 'Gruppenchat öffnen',
    join: 'Gruppenchat beitreten',
    enter: 'Zum Gruppenchat',
    joinBusy: 'Einen Moment …',
    closed: 'Der Gruppenchat nimmt gerade niemanden neu auf.',
    /** The sheet, for a member who has not joined the read, and for one who has joined while no group exists. */
    willInvite: 'Wer mitliest, wird in den Gruppenchat eingeladen.',
    notYet: (author: string) => `Noch kein Gruppenchat. Eröffnet ${author} einen, wirst du eingeladen.`,
  },

  createAsk: {
    title: 'Gruppenchat erstellen?',
    text: (invitees: string) => `${invitees} Wer später „Ich bin dabei“ sagt, wird auch eingeladen.`,
    action: 'Erstellen',
  },

  leaveAsk: {
    title: 'Doch nicht dabei?',
    text: 'Du verlässt damit auch den Gruppenchat.',
    action: 'Nicht mehr dabei',
  },

  /** The prompt (mock g18): a sheet that rises when she is invited (after a late „Ich bin dabei“, from the push). */
  prompt: {
    title: 'Gruppenchat',
    text: (author: string, book: string) => `${author} hat einen Gruppenchat für „${book}“ eröffnet. Beitreten?`,
    members: (names: string[], more: number) => {
      if (names.length === 0) return ''
      if (more <= 0 && names.length === 1) return `${names[0]} ist schon drin`
      if (more <= 0) return `${names.slice(0, -1).join(', ')} und ${names[names.length - 1]} sind schon drin`
      return `${names[0]} und ${more} weitere sind schon drin`
    },
    history: 'Du liest alles, was bisher geschrieben wurde. Verlassen kannst du die Gruppe jederzeit.',
    join: 'Beitreten',
    later: 'Nicht jetzt',
    busy: 'Einen Moment …',
  },

  /** The author's „⋯“ on her call (mock g15, D17). */
  chatMenu: {
    close: 'Keine neuen Mitglieder im Gruppenchat',
    closeNote: 'Wer schon drin ist, schreibt weiter.',
    open: 'Gruppenchat für Mitlesende öffnen',
  },

  quote: {
    open: 'Die Stelle groß lesen',
    page: (page: number) => `Seite ${page}`,
    title: 'Stelle',
    done: 'Fertig',
    cite: (author: string | null, title: string, page: number | null) =>
      [author, title, page ? `Seite ${page}` : null].filter(Boolean).join(', '),
    toBook: 'Zum Buch',
  },

  composer: {
    kind: 'Buch',
    bookHeading: 'Buch',
    search: 'Buch suchen',
    searchHint: 'Aus der Buchsuche: mit Cover und Klappentext.',
    change: 'Ändern',
    changeLabel: (title: string) => `Anderes Buch wählen statt ${title}`,
    statusHeading: 'Was möchtest du teilen?',
    pageLabel: 'Auf Seite',
    pageHint: 'Optional. Die Seite aus deiner Ausgabe.',
    pageCountLabel: 'von',
    pageCountHint: 'Optional: Mit der Seitenzahl des Buchs zeigt die Karte einen Balken.',
    ratingHeading: 'Deine Bewertung',
    rating: (n: number) => `${n} von 5 Sternen`,
    ratingNone: 'Noch ohne Sterne',
    verdictLabel: 'Dein Urteil in einem Satz',
    verdictPlaceholder: 'Hat mich bis zur letzten Seite nicht losgelassen.',
    counter: (used: number, max: number) => `${used} / ${max}`,
    startsHeading: 'Ab wann?',
    startsLabel: 'Start',
    startsNone: 'Kein Starttag',
    startsHint: 'Optional. Wer mitliest, sieht, wann es losgeht.',
    quoteLabel: 'Die Stelle',
    quotePlaceholder: 'Schreib die Stelle ab, die du festhalten möchtest …',
    quotePageLabel: 'Seite der Stelle',
    quoteNote: 'Eine kurze Stelle zum Zitieren, höchstens 400 Zeichen.',
    words: 'Deine Worte (optional)',
    wordsPlaceholder: 'Warum dieses Buch? Wie gefällt es dir?',
    problems: {
      book: 'Wähle erst ein Buch.',
      progress: 'Prüf die Seitenzahlen: Du kannst nicht weiter sein als das Buch lang ist.',
      rating: 'Das Urteil darf höchstens 140 Zeichen lang sein.',
      date: 'Wähle einen Starttag ab gestern, höchstens ein Jahr voraus.',
      quote: 'Schreib die Stelle (höchstens 400 Zeichen) und gib, wenn du magst, die Seite als Zahl an.',
    },
    note: 'Das Buch und was du dazu angibst, lassen sich nach dem Teilen nicht mehr ändern, nur deine Worte. Willst du etwas ändern, lösch den Beitrag und teil ihn neu.',
    editNote: 'Du änderst nur deine Worte. Das Buch bleibt, wie es war. Danach steht „bearbeitet“ dabei.',
  },
} as const
