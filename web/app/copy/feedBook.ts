/**
 * The sentences of the Feed's book posts (r10-feed-book, prototype): „Lese gerade“, „Gerade beendet“, „Wer liest mit?“
 * and a quote from a book. German, "du". Never the word „Match“.
 */
export const feedBook = {
  composer: {
    kindBook: 'Buch',
    kindQuote: 'Stelle',
    book: 'Buch',
    search: 'Buch suchen',
    change: 'Ändern',
    statusLabel: 'Was möchtest du teilen?',
    words: 'Deine Worte (optional)',
    wordsPlaceholder: 'Warum dieses Buch? Wie gefällt es dir bisher?',
    page: 'Seite',
    of: 'von',
    pageHint: 'Die Seitenzahl aus deiner Ausgabe.',
    rating: 'Deine Bewertung',
    verdict: 'Dein Urteil in einem Satz',
    verdictPlaceholder: 'Hat mich bis zur letzten Seite nicht losgelassen.',
    from: 'Ab wann?',
    fromHint: 'Optional. Wer mitliest, sieht, wann es losgeht.',
    quote: 'Die Stelle',
    quotePlaceholder: 'Schreib die Stelle ab, die du festhalten möchtest …',
    quotePage: 'Seite',
    quoteNote: 'Eine kurze Stelle zum Zitieren, nicht mehr als ein paar Sätze.',
  },
  status: {
    reading: 'Lese gerade',
    finished: 'Gerade beendet',
    next: 'Lese ich als Nächstes',
    buddy: 'Wer liest mit?',
    quote: 'Stelle',
  },
  progress: {
    label: 'Lesefortschritt',
    page: (page: number, pages: number) => `Seite ${page} / ${pages}`,
    percent: (p: number) => `${p} %`,
  },
  rating: {
    label: (stars: number) => `${stars} von 5 Sternen`,
  },
  shelf: {
    sub: 'Steht auch auf deinem SuB',
    top: 'Eines deiner Lieblingsbücher',
  },
  buddy: {
    from: (date: string) => `ab ${date}`,
    join: 'Ich bin dabei',
    joined: 'Du bist dabei',
    leave: 'Doch nicht dabei',
    nobody: 'Noch niemand dabei. Sei die Erste.',
    who: (names: string[], more: number) => {
      const shown = names.join(', ')
      if (more > 0) return `${shown} und ${more} weitere sind dabei`
      return names.length === 1 ? `${shown} ist dabei` : `${shown} sind dabei`
    },
    sheetTitle: 'Wer liest mit?',
    sheetCount: (n: number) => (n === 1 ? '1 Mitleserin' : `${n} Mitleserinnen`),
    chat: 'Chat mit allen starten',
    chatSoon: 'Kommt später: ein Gruppenchat für alle, die mitlesen.',
    openProfile: 'Profil ansehen',
  },
  quote: {
    page: (n: number) => `Seite ${n}`,
    sheetTitle: 'Stelle',
    toBook: 'Zum Buch',
  },
  tap: {
    book: 'Buch öffnen',
  },
} as const
