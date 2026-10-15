import type { FeedVisibility } from '~/data/feed'
import { chat } from './chat'

/**
 * The sentences of the Feed (docs/plans/feed.md, waves F1 and F2): the tab, the list, the cards, the composer, the
 * menus and the comments. German, "du" (docs/DESIGN.md §9). The sentences the database refuses with come from `app/data/feed.ts`
 * (`translateFeedError`), not from here. Never the word „Match“.
 */

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

export const feed = {
  /** The tab's name while an announcement is unseen. */
  tabNews: (tab: string) => `${tab}, neue Ankündigung`,

  title: 'Feed',
  compose: 'Beitrag schreiben',

  filter: {
    label: 'Ansicht',
    all: 'Alle',
    friends: 'Nur Freunde',
  },

  loading: 'Feed wird geladen',
  loadFailed: 'Der Feed konnte nicht geladen werden. Bitte versuch es noch einmal.',
  retry: 'Erneut laden',
  moreFailed: 'Weitere Beiträge konnten nicht geladen werden.',
  moreRetry: 'Nochmal versuchen',
  end: 'Das war alles.',
  newPosts: 'Neue Beiträge',

  empty: {
    all: { title: 'Noch nichts im Feed', text: 'Sag Hallo, frag nach dem nächsten Buch, such Leute zum Mitlesen.' },
    friends: {
      title: 'Noch nichts von deinen Friends',
      text: 'Sobald jemand, mit der du verbunden bist, etwas schreibt, steht es hier.',
    },
    write: 'Ersten Beitrag schreiben',
  },

  /** A post. */
  card: {
    visibility: { all: 'Alle', friends: 'Nur Freunde' } satisfies Record<FeedVisibility, string>,
    edited: 'bearbeitet',
    /** The „⋯“ on a post. */
    menu: (name: string) => `Mehr zum Beitrag von ${name}`,
    react: 'Reagieren',
    /** The comment count under a card (opens the post). */
    comments: (n: number) => (n === 0 ? 'Kommentieren' : n === 1 ? '1 Kommentar, Beitrag öffnen' : `${n} Kommentare, Beitrag öffnen`),
    reactions: 'Wer hat reagiert?',
    reactionsLabel: (parts: string) => `Reaktionen: ${parts}`,
    open: (name: string) => `Beitrag von ${name} öffnen`,
    face: (name: string) => `${name}, Profil öffnen`,
    /** The cue at the end of a cut body: „… mehr“ on its last line, and the way back (r10-feed-more). */
    more: 'mehr',
    less: 'weniger',
    moreLabel: (name: string) => `Beitrag von ${name}: mehr lesen`,
    lessLabel: (name: string) => `Beitrag von ${name}: weniger anzeigen`,
    hidden: 'Von der Orga ausgeblendet. Nur du siehst diesen Beitrag noch, du kannst ihn löschen.',
    mine: 'Du',
  },

  /** A poll in a card and on the post's page (wave F4). */
  poll: {
    eyebrow: (multi: boolean, closed: boolean) => (closed ? 'Umfrage · beendet' : multi ? 'Umfrage · mehrere Antworten' : 'Umfrage · eine Antwort'),
    optionsLabel: (question: string) => `Antworten auf: ${question}`,
    vote: 'Abstimmen',
    voting: 'Wird gezählt …',
    hintMulti: 'Du kannst mehrere Antworten wählen.',
    hintFinal: 'Deine Stimme ist endgültig.',
    hintHidden: 'Das Ergebnis siehst du, sobald du abgestimmt hast.',
    total: (n: number) => (n === 1 ? '1 Stimme' : `${n} Stimmen`),
    noVotes: 'Noch keine Stimmen',
    ends: (when: string) => `endet ${when}`,
    ended: 'beendet',
    mine: 'Deine Wahl',
    /** An option for a screen reader: its text, how many chose it, whether hers. */
    option: (text: string, count: number | null, percent: number, mine: boolean) =>
      count === null ? text : `${text}: ${count === 1 ? '1 Stimme' : `${count} Stimmen`}, ${percent} Prozent${mine ? ', deine Wahl' : ''}`,
    opens: 'Wer hat was gewählt?',
    opensLabel: (n: number) => `${n === 1 ? '1 Stimme' : `${n} Stimmen`}, wer hat was gewählt?`,
    byAuthor: (author: string) => `von ${author}`,
  },

  /** The creator's sheet behind „14 Stimmen“: who chose what. Only she sees it. */
  voters: {
    title: 'Wer hat was gewählt?',
    done: 'Fertig',
    only: 'Nur du siehst das. Alle anderen sehen nur die Zahlen.',
    lock: 'Seit der ersten Stimme lassen sich Frage und Antworten nicht mehr ändern. Du kannst die Umfrage früher beenden.',
    nobody: 'Niemand',
    empty: 'Noch hat niemand abgestimmt.',
    loadFailed: 'Die Stimmen konnten nicht geladen werden.',
    end: 'Umfrage beenden',
    option: (text: string, n: number) => `${text}, ${n === 1 ? '1 Stimme' : `${n} Stimmen`}`,
  },

  endAsk: {
    title: 'Umfrage beenden?',
    text: 'Danach kann niemand mehr abstimmen, und alle sehen das Ergebnis. Wer abgestimmt hat, bekommt eine Benachrichtigung.',
    confirm: 'Beenden',
  },

  /** The photos of a post (wave F3): the grid in the card and the viewer a tap opens. */
  photos: {
    /** One photo of the grid, a button: „Foto 2 von 3 von Anna, groß ansehen“. */
    open: (n: number, total: number, name: string) => `Foto ${n} von ${total} von ${name}, groß ansehen`,
    /** The photo's alt text and the viewer's names. */
    alt: (n: number, total: number, name: string) => (total === 1 ? `Foto von ${name}` : `Foto ${n} von ${total} von ${name}`),
    viewer: 'Foto',
    close: 'Schließen',
    gif: 'GIF',
    /** Only the Orga's report page: the photos of the reported post. */
    reported: 'Fotos',
  },

  /** The pinned announcement (Libellus' lit card). */
  pinned: {
    eyebrow: 'Angepinnt · Ankündigung',
    label: 'Angepinnte Ankündigung',
  },

  /** How long ago: „gerade eben“, „vor 3 Std“, „gestern“, „vor 2 Tagen“, then the date. */
  time: {
    now: 'gerade eben',
    minutes: (n: number) => `vor ${n} Min`,
    hours: (n: number) => `vor ${n} Std`,
    yesterday: 'gestern',
    days: (n: number) => `vor ${n} Tagen`,
  },

  composer: {
    title: 'Neuer Beitrag',
    editTitle: 'Beitrag bearbeiten',
    share: 'Teilen',
    save: 'Speichern',
    label: 'Dein Beitrag',
    placeholder: 'Was möchtest du teilen? Eine Frage, ein Buch, ein Hallo …',
    counter: (used: number, max: number) => `${used} / ${max}`,
    who: 'Wer sieht das?',
    whoLabel: 'Wer sieht das?',
    whyAll: 'Alle Mitglieder aus allen Wochenenden. Nie öffentlich im Netz.',
    whyFriends: 'Nur die Mitglieder, mit denen du verbunden bist.',
    editNote: 'Du änderst nur den Text. Wer ihn sieht, bleibt wie es war. Danach steht „bearbeitet“ dabei.',
    /** The kind pills: what she writes (wave F3: words, photos). */
    kindLabel: 'Art des Beitrags',
    kinds: { text: 'Text', image: 'Foto', poll: 'Umfrage', book: 'Buch' },
    /** A photo post's words are a caption. */
    captionLabel: 'Bildunterschrift (optional)',
    captionPlaceholder: 'Schreib etwas zu deinen Fotos …',
    photos: {
      add: 'Fotos hinzufügen',
      addLabel: (n: number, max: number) => `Fotos hinzufügen, ${n} von ${max}`,
      remove: (n: number) => `Foto ${n} entfernen`,
      preview: (n: number) => `Dein Foto ${n}`,
      preparing: 'Foto wird vorbereitet',
      limit: (max: number) => `Es passen höchstens ${max} Fotos in einen Beitrag.`,
      note: 'Deine Fotos werden auf dem Handy verkleinert, Ort und Kamera-Daten bleiben nicht erhalten. Nach dem Teilen kannst du sie nicht mehr ändern, nur den Beitrag löschen.',
      uploading: 'Fotos werden hochgeladen …',
    },
    /** A poll (wave F4): the question, 2–6 answers (words or a book), one answer or several, an end. */
    poll: {
      questionLabel: 'Deine Frage',
      questionPlaceholder: 'Was möchtest du fragen? Zum Beispiel: Was lesen wir im Herbst?',
      optionsHeading: 'Antworten',
      optionLabel: (n: number) => `Antwort ${n}`,
      optionPlaceholder: 'Eine Antwort …',
      findBook: (n: number) => `Antwort ${n}: Buch suchen`,
      removeOption: (n: number) => `Antwort ${n} entfernen`,
      addOption: 'Antwort hinzufügen',
      full: (max: number) => `Es passen höchstens ${max} Antworten in eine Umfrage.`,
      multi: 'Mehrere Antworten möglich',
      endsHeading: 'Ende',
      endsSwitch: 'Mit Ende',
      endsDay: 'Endet am',
      endsTime: 'Uhrzeit',
      endsNone: 'Ohne Ende: bis du die Umfrage beendest.',
      note: 'Eine Stimme ist endgültig. Das Ergebnis sehen die anderen erst nach ihrer Stimme, wer was gewählt hat, siehst nur du. Sobald jemand abgestimmt hat, lassen sich Frage und Antworten nicht mehr ändern.',
      problems: {
        duplicate: 'Zwei Antworten sind gleich.',
        end: 'Wähle ein Ende in der Zukunft: frühestens in 5 Minuten, höchstens 30 Tage voraus.',
        endEdit: 'Das Ende muss in der Zukunft liegen.',
      },
      editNote: 'Du änderst die Frage und das Ende. Die Antworten bleiben, wie sie sind. Danach steht „bearbeitet“ dabei.',
      editLocked: 'Es gibt schon Stimmen: die Frage bleibt, wie sie ist, und das Ende kannst du nur früher setzen.',
    },
    editPhotoNote:
      'Du änderst nur die Bildunterschrift. Die Fotos lassen sich nicht ändern: lösch den Beitrag und teile ihn neu. Danach steht „bearbeitet“ dabei.',
  },

  /** A picked file that cannot be shared (the chat's sentences). */
  photoErrors: chat.photoErrors,

  /** The post's „⋯“ menu. */
  menu: {
    /** The sheet's title: „Beitrag von Berit“ (the button's own label says „Mehr zum Beitrag von …“). */
    title: (name: string) => `Beitrag von ${name}`,
    edit: 'Bearbeiten',
    delete: 'Löschen',
    report: 'Beitrag melden',
    block: (name: string) => `${name} blockieren`,
    endPoll: 'Umfrage beenden',
    orga: 'Orga',
    pin: 'Anpinnen',
    pinReplaces: 'ersetzt die jetzige',
    unpin: 'Lösen',
    hide: 'Ausblenden',
    unhide: 'Wieder einblenden',
    orgaDelete: 'Löschen',
    hideNote: (name: string) =>
      `Ausgeblendet sieht ihn nur noch ${name}, mit dem Hinweis, dass die Orga ihn ausgeblendet hat. Alles steht im Protokoll.`,
    pinNote: 'Angepinnt werden nur Beiträge für „Alle“.',
  },

  deleteAsk: {
    title: 'Beitrag löschen?',
    text: 'Er verschwindet für alle, mit seinen Reaktionen. Das lässt sich nicht rückgängig machen.',
    textPhotos: 'Er verschwindet für alle, mit seinen Reaktionen und Fotos. Das lässt sich nicht rückgängig machen.',
    textPoll: 'Die Umfrage verschwindet für alle, mit allen Stimmen und Reaktionen. Das lässt sich nicht rückgängig machen.',
    orgaText: (name: string) =>
      `Der Beitrag von ${name} verschwindet für alle, mit seinen Reaktionen. Das lässt sich nicht rückgängig machen und steht im Protokoll.`,
    orgaTextPoll: (name: string) =>
      `Die Umfrage von ${name} verschwindet für alle, mit allen Stimmen und Reaktionen. Das lässt sich nicht rückgängig machen und steht im Protokoll.`,
    orgaTextPhotos: (name: string) =>
      `Der Beitrag von ${name} verschwindet für alle, mit seinen Reaktionen und Fotos. Das lässt sich nicht rückgängig machen und steht im Protokoll.`,
    confirm: 'Löschen',
  },

  hideAsk: {
    title: 'Beitrag ausblenden?',
    text: (name: string) =>
      `Nur ${name} sieht ihn dann noch, mit dem Hinweis, dass die Orga ihn ausgeblendet hat. Das steht im Protokoll.`,
    confirm: 'Ausblenden',
  },

  /** The sheet behind a post's reactions. */
  reactors: {
    title: 'Reaktionen',
    done: 'Fertig',
    empty: 'Noch niemand hat reagiert.',
    loadFailed: 'Die Reaktionen konnten nicht geladen werden.',
  },

  /** The report sheet's title for a post or a comment (the member's name stays out of it: it is about the item). */
  report: { title: 'Beitrag melden', commentTitle: 'Kommentar melden' },

  /** The comments under a post (wave F2): the list and the bar, which is the chat's composer. */
  comments: {
    heading: (n: number) => (n === 1 ? '1 Kommentar' : `${n} Kommentare`),
    headingNone: 'Kommentare',
    empty: 'Noch keine Kommentare. Schreib den ersten.',
    loading: 'Kommentare werden geladen',
    loadFailed: 'Die Kommentare konnten nicht geladen werden.',
    retry: 'Erneut laden',
    reply: 'Antworten',
    gif: 'GIF',
    replyLabel: (name: string) => `Auf den Kommentar von ${name} antworten`,
    moreReplies: (n: number) => (n === 1 ? '1 weitere Antwort' : `${n} weitere Antworten`),
    edited: 'bearbeitet',
    /** A tombstone: the comment has replies, so the line stays. */
    deleted: 'Kommentar gelöscht',
    hiddenByOrga: 'Von der Orga ausgeblendet',
    hiddenMine: 'Von der Orga ausgeblendet. Nur du siehst diesen Kommentar noch, du kannst ihn löschen.',
    menu: (name: string) => `Mehr zum Kommentar von ${name}`,
    face: (name: string) => `${name}, Profil öffnen`,
    /** The bar at the foot is the chat's composer. */
    bar: {
      label: 'Dein Kommentar',
      placeholder: 'Kommentieren …',
      replyPlaceholder: 'Antworten …',
      replyingTo: (name: string) => `Antwort an ${name}`,
      cancelReply: 'Antwort abbrechen',
      editing: 'Kommentar bearbeiten',
      cancelEdit: 'Bearbeiten abbrechen',
      /** The post is hidden by the Orga: nothing new under it. */
      closed: 'Unter diesem Beitrag kannst du nicht mehr kommentieren.',
    },
    failed: 'Dein Kommentar ist nicht angekommen. Bitte versuch es noch einmal.',
    deleteFailed: 'Der Kommentar konnte nicht gelöscht werden. Bitte versuch es noch einmal.',
  },

  /** The comment's „⋯“ menu. */
  commentMenu: {
    title: (name: string) => `Kommentar von ${name}`,
    edit: 'Bearbeiten',
    delete: 'Löschen',
    report: 'Kommentar melden',
    block: (name: string) => `${name} blockieren`,
    orga: 'Orga',
    hide: 'Ausblenden',
    unhide: 'Wieder einblenden',
    orgaDelete: 'Löschen',
    hideNote: (name: string) =>
      `Ausgeblendet sieht ihn nur noch ${name}, mit dem Hinweis, dass die Orga ihn ausgeblendet hat. Alles steht im Protokoll.`,
  },

  commentDeleteAsk: {
    title: 'Kommentar löschen?',
    text: 'Er verschwindet. Antworten darunter bleiben stehen, mit „Kommentar gelöscht“ an seiner Stelle.',
    orgaText: (name: string) =>
      `Der Kommentar von ${name} verschwindet. Antworten darunter bleiben stehen. Das steht im Protokoll.`,
    confirm: 'Löschen',
  },

  commentHideAsk: {
    title: 'Kommentar ausblenden?',
    text: (name: string) =>
      `Nur ${name} sieht ihn dann noch, mit dem Hinweis, dass die Orga ihn ausgeblendet hat. Das steht im Protokoll.`,
    confirm: 'Ausblenden',
  },

  /** `/feed/<id>`. */
  detail: {
    title: 'Beitrag',
    back: 'Zurück zum Feed',
    gone: { title: 'Diesen Beitrag gibt es nicht mehr', text: 'Vielleicht wurde er gelöscht.', toFeed: 'Zum Feed' },
  },

  actionFailed: 'Das hat nicht geklappt. Bitte versuch es noch einmal.',
  reactionFailed: 'Deine Reaktion ist nicht angekommen. Bitte versuch es noch einmal.',

  /** The Orga's Meldungen: a report about a post. */
  orga: {
    post: 'Beitrag',
    fromPost: 'Beitrag gemeldet',
    privacyPost: 'Die Orga sieht nur diesen Beitrag, den Grund und die Notiz.',
    textThen: 'Text bei der Meldung',
    textNow: 'Text jetzt',
    textGone: 'Der Beitrag wurde gelöscht. Hier steht, was gemeldet wurde.',
    textSame: 'Unverändert seit der Meldung.',
    visibility: (v: FeedVisibility) => (v === 'all' ? 'Sichtbar für Alle' : 'Nur Freunde der Autorin'),
    hidden: 'Ausgeblendet',
    hide: 'Beitrag ausblenden',
    unhide: 'Beitrag wieder einblenden',
    delete: 'Beitrag löschen',
    actions: 'Beitrag',
    /** A report about a comment. */
    comment: 'Kommentar',
    fromComment: 'Kommentar gemeldet',
    privacyComment: 'Die Orga sieht nur diesen Kommentar, den Grund und die Notiz.',
    commentTextGone: 'Der Kommentar wurde gelöscht. Hier steht, was gemeldet wurde.',
    hideComment: 'Kommentar ausblenden',
    unhideComment: 'Kommentar wieder einblenden',
    deleteComment: 'Kommentar löschen',
  },
} as const

/** `n` reactions as a screen reader says it. */
export const reactionCount = (n: number) => plural(n, 'Reaktion', 'Reaktionen')
