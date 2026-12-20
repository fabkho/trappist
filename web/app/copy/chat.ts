/**
 * The chat's sentences (#16, #17): one conversation, its composer and sharing a
 * phone number. German, "du" (docs/DESIGN.md §9). The sentences the database
 * refuses with come from `app/data/chat.ts` (`translateChatError`), not from here.
 */
export const chat = {
  /** The page's title in the browser and for a screen reader. */
  title: (name: string | null) => (name ? `Chat mit ${name}` : 'Chat'),
  back: 'Zurück zu Friends',
  /** The head's face and name, which open her profile. */
  openProfile: (name: string) => `Profil von ${name} öffnen`,
  /** After her visible name inside the head's button (read as "Ida Brandt, Profil öffnen"). */
  openProfileHint: ', Profil öffnen',
  /** In the head's mono line, after her town: since the first message ("seit 27. Sep."). */
  since: (day: string) => `seit ${day}`,
  loading: 'Gespräch wird geladen',

  /** The banner while the device is offline (docs/DESIGN.md §9, the prototype). */
  offline: 'Keine Verbindung. Wir versuchen es gleich noch einmal.',

  /** Day separators; older days are written out (`dayLabel`, @fabkho/ui `utils/chat/timeline.ts`). */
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
  /** Said aloud when a message arrives while the chat is open (the live region, with its words after a colon). */
  incoming: (name: string) => `Neue Nachricht von ${name}`,
  /** Under a message that did not go out; the bubble is the button. */
  failed: 'Nicht gesendet. Tippen, um es noch einmal zu versuchen.',
  /** After the database's own sentence for a refused message. */
  retryHint: 'Tippen, um es noch einmal zu versuchen.',
  retryLabel: 'Noch einmal senden',

  /**
   * A spoiler (`UiBubble` `veiled`): words and picture stay out of sight until the reader taps, so the bubble's one
   * button reads „Spoiler · Zum Lesen antippen“ (a button for VoiceOver; docs/plans/groups.md, chapter threads).
   */
  veiled: {
    label: 'Spoiler',
    show: 'Zum Lesen antippen',
  },

  /** The conversation cannot be opened (not hers, not connected, gone). */
  unavailable: {
    text: 'Vielleicht seid ihr nicht mehr verbunden. Deine anderen Gespräche findest du in Friends.',
    back: 'Zu Friends',
  },
  loadFailed: {
    retry: 'Erneut laden',
  },

  composer: {
    label: 'Nachricht',
    placeholder: 'Nachricht',
    send: 'Senden',
    /** The chips over the field are a toolbar; this is its name for assistive tech. */
    actions: 'Aktionen zur Nachricht',
    sharePhone: 'Nummer teilen',
    /** The chip that opens „Lesestand teilen“ (G7, D10). */
    shareBook: 'Lesestand',
    shareBookLabel: 'Lesestand teilen',
    /** The two picture actions next to "Nummer teilen". */
    photo: 'Foto',
    photoLabel: 'Foto aus deiner Galerie schicken',
    gif: 'GIF',
    gifLabel: 'GIF suchen und schicken',
  },

  /** A picked photo that cannot be sent (before anything is uploaded). */
  photoErrors: {
    type: 'Bitte wähle ein Foto (JPEG, PNG, WebP) oder ein GIF.',
    unreadable: 'Dieses Bild können wir nicht öffnen. Bitte wähle ein anderes.',
    too_large: 'Das Bild ist zu groß. Bitte wähle ein kleineres.',
  },

  /** A picture in the thread. */
  media: {
    photo: (mine: boolean) => (mine ? 'Dein Foto' : 'Foto'),
    gif: (mine: boolean) => (mine ? 'Dein GIF' : 'GIF'),
    open: 'Groß ansehen',
    loading: 'Bild wird geladen',
    /** Its sender deleted her account: the picture went with her. */
    photoRemoved: 'Foto entfernt',
    gifRemoved: 'GIF entfernt',
    /** The signed URL failed (expired, gone): one more try on a tap. */
    unavailable: 'Bild gerade nicht verfügbar',
  },

  /**
   * Voice messages (r6): the microphone in the composer, the recording bar, the bubble.
   * Tap to start, tap to send; the limit is two minutes.
   */
  voice: {
    record: 'Sprachnachricht aufnehmen',
    /** The microphone's description (read out by a screen reader): hold, and the real directions. */
    recordHint:
      'Halten zum Aufnehmen, Loslassen zum Senden. Nach oben wischen zum Feststellen, nach links zum Abbrechen. Oder tippen für freihändiges Aufnehmen.',
    /** The hint in the recording bar while the finger is down. */
    slideToCancel: 'Zum Abbrechen wischen',
    /** Said once the hold is locked (a slide up, or a tap). */
    locked: 'Aufnahme festgestellt. Drücke auf Senden, wenn du fertig bist.',
    /** Said when a slide to the side threw the recording away. */
    discarded: 'Aufnahme verworfen.',
    /** A hold under 0,7 seconds is thrown away. */
    tooShort: 'Aufnahme zu kurz und deshalb verworfen. Halte das Mikrofon länger oder tippe darauf für freihändiges Aufnehmen.',
    /** The recording bar replaces the field. */
    recording: 'Aufnahme läuft',
    stopped: 'Aufnahme beendet',
    timer: (elapsed: string, max: string) => `${elapsed} von ${max}`,
    cancel: 'Aufnahme verwerfen',
    send: 'Sprachnachricht senden',
    /** At the limit the recording stops by itself; it can still be sent. */
    limit: 'Länger als 2 Minuten geht nicht. Du kannst die Aufnahme jetzt senden.',
    /** Why the microphone did not start (`getUserMedia`). */
    problems: {
      denied:
        'Dein Mikrofon ist für diese App ausgeschaltet. Erlaube es in den Einstellungen deines Geräts oder Browsers und versuch es noch einmal.',
      none: 'An deinem Gerät finden wir kein Mikrofon.',
      busy: 'Dein Mikrofon wird gerade von etwas anderem benutzt. Schließ das und versuch es noch einmal.',
      unsupported: 'Dieser Browser kann keine Sprachnachrichten aufnehmen.',
      failed: 'Die Aufnahme hat nicht geklappt. Bitte versuch es noch einmal.',
    },
    /** A finished recording that cannot be sent. */
    errors: {
      short: 'Die Aufnahme war zu kurz. Halte sie etwas länger.',
      large: 'Die Aufnahme ist zu groß.',
      type: 'Dein Gerät nimmt in einem Format auf, das wir nicht verschicken können.',
    },
    /** The bubble. */
    bubble: {
      mine: 'Deine Sprachnachricht',
      hers: 'Sprachnachricht',
      play: 'Abspielen',
      pause: 'Pausieren',
      loading: 'Sprachnachricht wird geladen',
      /** Its sender deleted her account: the recording went with her. */
      removed: 'Sprachnachricht entfernt',
      /** A recording in a format this device cannot play (a WebM or Ogg on an iPhone). */
      unplayable: 'Diese Sprachnachricht kann dein Gerät nicht abspielen.',
      /** The sound broke off or did not start (a link that expired): one more try on a tap. */
      playFailed: 'Abspielen hat nicht geklappt. Tippen, um es noch einmal zu versuchen.',
      position: (now: string, total: string) => `${now} von ${total}`,
    },
  },

  /** Full screen. */
  viewer: {
    label: 'Bild',
    close: 'Schließen',
  },

  /** The GIF picker (a sheet over the chat). */
  gifPicker: {
    title: 'GIF schicken',
    search: 'GIFs suchen',
    /** KLIPY's guidelines require "Search KLIPY" as the field's default placeholder (kept in English on purpose). */
    placeholder: 'Search KLIPY',
    /** The chips over the grid: bookish topics (the picker opens on BookTok) and KLIPY's trending. */
    feeds: { booktok: 'BookTok', lesen: 'Lesen', buecher: 'Bücher', trending: 'Trending' },
    feedsLabel: 'GIFs zum Thema',
    results: (q: string) => `Zu „${q}“`,
    none: (q: string) => `Kein GIF zu „${q}“.`,
    more: 'Mehr laden',
    loading: 'GIFs werden geladen',
    close: 'Schließen',
    /** The line under the results (the compact palette). */
    hint: 'Tippe auf ein GIF, um es zu senden',
    pick: 'Schicken',
    /** The attribution KLIPY's guidelines suggest wherever its content is shown. */
    powered: 'Powered by KLIPY',
    poweredBy: 'Powered by',
    retry: 'Erneut laden',
  },

  /**
   * Reactions on a message (test round 2): a long press on a bubble (or its
   * „Reagieren“ button, there for VoiceOver and the keyboard) opens a small bar
   * of six; the pill on the bubble's corner says who chose what.
   */
  reactions: {
    bar: 'Reaktion wählen',
    open: 'Reagieren',
    names: { '❤️': 'Herz', '😂': 'Lachen', '😮': 'Staunen', '😢': 'Traurig', '🔥': 'Feuer', '📚': 'Bücher' },
    pick: (name: string) => `Reagieren: ${name}`,
    takeBack: (name: string) => `${name} zurücknehmen`,
    byYou: (name: string) => `${name} von dir`,
    byHer: (name: string) => `${name} von ihr`,
    byBoth: (name: string) => `${name} von euch beiden`,
    pill: (parts: string) => `Reaktionen: ${parts}`,
    copy: 'Kopieren',
    copied: 'Kopiert',
    failed: 'Deine Reaktion ist nicht angekommen. Bitte versuch es noch einmal.',
  },

  /**
   * Answering one message (owner's round r10): the swipe right on a bubble, the
   * bar above the field, and the quote inside the bubble that was sent.
   */
  reply: {
    /** The way without a swipe: the entry in the message's menu, next to „Kopieren“. */
    bar: 'Antworten',
    /** The quote bar's ✕. */
    cancel: 'Antwort verwerfen',
    /** Her own message is quoted with "Du", as in WhatsApp. */
    you: 'Du',
    /** What the quote says for a message that is not words (the number it shows comes from the bubble). */
    voice: '🎤 Sprachnachricht',
    gif: 'GIF',
    photo: 'Foto',
    /** The message it answers is gone (deleted meanwhile): the quote says so. */
    deleted: 'Nachricht gelöscht',
    /** A tap on a quote jumps to the original: what it says is what it shows, for a screen reader too. */
    show: (name: string, preview: string) => `${name}: ${preview}. Zur Nachricht springen`,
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
  /** „Lesestand teilen“ (G7, D10): a book card into the conversation, 1:1 or in a group. */
  bookSheet: {
    title: 'Lesestand teilen',
    send: 'Senden',
    words: 'Deine Worte (optional)',
    searchHint: 'Aus der Buchsuche, mit Cover.',
    wordsPlaceholder: 'Wie gefällt es dir?',
    note: 'Der Lesestand lässt sich nach dem Senden nicht mehr ändern.',
    failed: 'Der Lesestand konnte nicht gesendet werden. Bitte versuch es noch einmal.',
  },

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
