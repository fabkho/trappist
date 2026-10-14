import type { FeedBookStatus } from '~/data/feedBook'

/**
 * The sentences of the Feed's book posts (r10-feed-book): „Lese gerade“, „Gerade beendet“, „Lese ich als Nächstes“,
 * „Wer liest mit?“ and a passage from a book — the card, the sheets they open, the composer. German, "du". The refusals
 * of the database are `FEED_ERRORS` (data/feed.ts). Never the word „Match“.
 */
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
    me: 'Du',
    who: (names: string[], more: number) => {
      const shown = names.join(', ')
      if (more > 0) return `${shown} und ${more} weitere sind dabei`
      return names.length === 1 ? `${shown} ist dabei` : `${shown} sind dabei`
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
    chatSoon: 'Ein Gruppenchat für alle, die mitlesen, kommt später.',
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
