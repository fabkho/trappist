/**
 * The chat's sentences (#16, #17): one conversation, its composer and sharing a
 * phone number. German, "du" (docs/DESIGN.md §9). The sentences the database
 * refuses with come from `app/data/chat.ts` (`translateChatError`), not from here.
 */
export const chat = {
  /** The page's title in the browser and for a screen reader. */
  title: (name: string | null) => (name ? `Chat mit ${name}` : 'Chat'),
  back: 'Zurück zur Inbox',
  /** The head's face and name, which open her profile. */
  openProfile: (name: string) => `Profil von ${name} öffnen`,
  loading: 'Gespräch wird geladen',

  /** The banner while the device is offline (docs/DESIGN.md §9, the prototype). */
  offline: 'Keine Verbindung. Wir versuchen es gleich noch einmal.',

  /** Day separators; older days are written out (`dayLabel` in `components/chat/timeline.ts`). */
  today: 'Heute',
  yesterday: 'Gestern',

  /** Paging up. */
  olderLoading: 'Ältere Nachrichten werden geladen',
  olderFailed: 'Ältere Nachrichten konnten nicht geladen werden.',
  olderRetry: 'Erneut laden',

  /** Under her last message once the other one has read it. */
  read: 'Gelesen',
  /** Under a message on its way. */
  sending: 'Wird gesendet …',
  /** Under a message that did not go out; the bubble is the button. */
  failed: 'Nicht gesendet. Tippen, um es noch einmal zu versuchen.',
  /** After the database's own sentence for a refused message. */
  retryHint: 'Tippen, um es noch einmal zu versuchen.',
  retryLabel: 'Noch einmal senden',

  /** The conversation cannot be opened (not hers, not connected, gone). */
  unavailable: {
    text: 'Vielleicht seid ihr nicht mehr verbunden. Deine anderen Gespräche findest du in der Inbox.',
    back: 'Zur Inbox',
  },
  loadFailed: {
    retry: 'Erneut laden',
  },

  composer: {
    label: 'Nachricht',
    placeholder: 'Nachricht',
    send: 'Senden',
    sharePhone: 'Nummer teilen',
  },

  /** The phone-share card in the thread (docs/DESIGN.md §6). */
  phoneCard: {
    label: 'Telefonnummer',
    mine: 'Deine Nummer',
    copy: 'Kopieren',
    copied: 'Kopiert',
    call: 'Anrufen',
    copyFailed: 'Kopieren hat nicht geklappt. Halte die Nummer gedrückt, um sie zu markieren.',
  },

  /** The sheet behind "Nummer teilen": her number first if none is stored, then the question. */
  phoneSheet: {
    enterTitle: 'Deine Telefonnummer',
    enterText: 'Sie steht nirgends in deinem Profil. Du teilst sie nur in den Chats, in denen du es willst.',
    field: 'Telefonnummer',
    fieldHint: 'Mit Vorwahl, z. B. 0151 23456789',
    next: 'Weiter',
    confirmTitle: 'Nummer teilen?',
    confirmText: 'Deine Nummer wird nur in diesem Chat geteilt.',
    share: 'Nummer teilen',
    change: 'Andere Nummer',
    cancel: 'Abbrechen',
    empty: 'Gib deine Nummer ein.',
  },

  /** A conversation whose member deleted her account (#21): read-only, her lines signed "Gelöschtes Mitglied". */
  departed: {
    readOnly: 'Sie hat ihr Konto gelöscht. Ihr könnt euch nicht mehr schreiben, eure Nachrichten bleiben hier.',
    /** The phone card of a number she had shared: it was removed with her account. */
    phoneGone: 'Nicht mehr verfügbar',
  },
}
