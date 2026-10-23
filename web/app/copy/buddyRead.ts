import type { ChapterRange } from '#layers/chat/app/utils/chapters'
import { chat } from './chat'

/**
 * The sentences of buddy reads (docs/plans/groups.md, „Buddy reads“, § Screens, mock g10–g14): the pill in the group chat, the
 * buddy read's screen, a chapter's thread, „Wie weit bist du?“, „Kapitel einteilen“ and „Neuer Buddy-Read“, the admins' menu and
 * the group info's „Buddy-Reads“. German, "du" (docs/DESIGN.md §9). A refusal's sentence is `translateChatError`'s
 * (data/groupErrors.ts: „Höchstens drei Buddy-Reads gleichzeitig in einer Gruppe.“, …). The layer (`layers/chat`) has no words:
 * everything it returns as numbers and codes is said here. A count is a number, never a comment's words.
 */
const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

export const buddyRead = {
  /** What it is called, everywhere. */
  name: 'Buddy-Read',
  chapter: 'Kapitel',
  whole: 'Das ganze Buch',
  /** „Kapitel 9“; the whole book keeps its own title. */
  chapterNumber: (position: number) => `Kapitel ${position}`,
  /** A range of a plan: „Kapitel 3“, „Kapitel 1–2“. */
  range: (range: ChapterRange) => (range.from === range.to ? `Kapitel ${range.from}` : `Kapitel ${range.from}–${range.to}`),
  pages: (start: number, end: number) => `S. ${start}–${end}`,
  comments: (n: number) => plural(n, 'Kommentar', 'Kommentare'),
  news: (n: number) => `${n} neu`,
  loadFailed: 'Der Buddy-Read konnte nicht geladen werden.',
  retry: 'Erneut laden',
  back: 'Zurück',

  /** The pill under the group chat's top bar (g10): counts and names only. */
  pill: {
    /** „Buddy-Read · Effi Briest · bis Kapitel 6 · 4 neu“; one part is left out when it has nothing to say. */
    one: (title: string, readThrough: number, unread: number) =>
      ['Buddy-Read', title, readThrough > 0 ? `bis Kapitel ${readThrough}` : null, unread > 0 ? `${unread} neu` : null].filter(Boolean).join(' · '),
    /** With several: „3 Buddy-Reads · 4 neu“. */
    many: (count: number, unread: number) => [`${count} Buddy-Reads`, unread > 0 ? `${unread} neu` : null].filter(Boolean).join(' · '),
    /** The sheet that lists them. */
    sheetTitle: 'Buddy-Reads',
    close: 'Fertig',
    notStarted: 'Noch nicht angefangen',
    through: (n: number) => `Bis Kapitel ${n} gelesen`,
  },

  /** The buddy read's screen (g11). */
  screen: {
    title: (book: string) => `Buddy-Read ${book}`,
    /** The mono line: „Buddy-Read · 22 Kapitel · ab 1. November“ (the day only when it is known). */
    meta: (chapters: number, since: string | null) => ['Buddy-Read', chapters > 0 ? plural(chapters, 'Kapitel', 'Kapitel') : null, since ? `ab ${since}` : null].filter(Boolean).join(' · '),
    toCall: 'Zum Aufruf',
    standHeading: 'Dein Stand',
    stand: (n: number) => (n > 0 ? `Bis Kapitel ${n} gelesen` : 'Noch nicht angefangen'),
    chaptersHeading: 'Kapitel',
    /** The faces on a row: one image, named. */
    here: (names: string[]) => (names.length === 0 ? '' : names.length === 1 ? `${names[0]} ist hier` : `${names.slice(0, -1).join(', ')} und ${names.at(-1)} sind hier`),
    empty: 'Noch keine Kapitel.',
    unavailableChapter: 'Dieses Kapitel gibt es nicht mehr.',
    /** Under it, for a member: who divides. */
    emptyMember: 'Die Admins teilen sie ein.',
    divide: 'Kapitel einteilen',
    finishedBadge: 'Abgeschlossen',
    archivedBadge: 'Archiviert',
    archivedNote: 'Dieser Buddy-Read ist archiviert. Du kannst ihn lesen, aber nicht mehr kommentieren.',
    /** The ⋯ of the top bar (admins only, D21). */
    more: 'Mehr zum Buddy-Read',
    menu: {
      title: 'Buddy-Read verwalten',
      edit: 'Kapitel bearbeiten',
      finish: 'Buddy-Read abschließen',
      archive: 'Archivieren',
      reopen: 'Wieder öffnen',
      close: 'Schließen',
    },
    finishAsk: { title: 'Buddy-Read abschließen?', text: 'Alle können weiter kommentieren.', confirm: 'Abschließen' },
    archiveAsk: { title: 'Archivieren?', text: 'Danach nur noch lesbar, unter „Frühere Buddy-Reads“.', confirm: 'Archivieren' },
    reopenAsk: { title: 'Buddy-Read wieder öffnen?', text: 'Er steht dann wieder bei den aktiven Buddy-Reads.', confirm: 'Öffnen' },
    editSheet: {
      title: 'Kapitel bearbeiten',
      rename: (position: number) => `Name von Kapitel ${position}`,
      save: 'Sichern',
      add: 'Kapitel hinzufügen',
      remove: (title: string) => `${title} entfernen`,
      divide: 'Neu einteilen',
      divideNote: 'Neu einteilen geht nur, solange niemand etwas kommentiert hat.',
    },
  },

  /** A row of the list: the veil, and the confirm in front of a veiled one. */
  row: {
    veiled: 'verborgen',
    /** The number of „Das ganze Buch“ in the list: it has no chapter number. */
    end: 'Ende',
    /** The faces' decoration when nobody is there. */
    open: 'Kapitel öffnen',
  },
  peek: {
    title: (chapter: string) => `${chapter} kann dir etwas verraten.`,
    text: (marker: number) => (marker > 0 ? `Du bist bis Kapitel ${marker}.` : 'Du hast noch nicht angefangen.'),
    confirm: 'Trotzdem öffnen',
    /** Not „Abbrechen“: the veil is a courtesy, and keeping it is no cancellation. Cancel's word in the confirm
     *  (`UiConfirm` `cancelLabel`) and the way back from a veiled chapter reached by its address (ChatPage). */
    cancel: 'Lieber nicht',
  },

  /** A chapter's thread (g12). */
  thread: {
    title: (book: string, chapter: string) => `${chapter} · ${book}`,
    comments: (n: number) => plural(n, 'Kommentar', 'Kommentare'),
    empty: 'Noch niemand hat etwas zu diesem Kapitel geschrieben.',
    /** At the foot of a thread she opened ahead of her marker. */
    read: (n: number) => `Kapitel ${n} gelesen`,
    readWhole: 'Das ganze Buch gelesen',
    back: 'Zum Buddy-Read',
    /** The chips over the composer. */
    quote: 'Stelle',
    quoteLabel: 'Stelle aus dem Buch teilen',
    photo: 'Foto',
    gif: 'GIF',
    spoiler: 'Spoiler',
    spoilerLabel: 'Als Spoiler markieren',
    /** The composer's field. */
    placeholder: 'Kommentar schreiben',
    archived: 'Dieser Buddy-Read ist archiviert. Du kannst lesen, aber nicht mehr kommentieren.',
    /** The veiled bubble's one button (`UiBubble` `veiled`, whose words are `copy/chat.ts`): „Spoiler · Zum Lesen antippen“. */
    veil: `${chat.veiled.label} · ${chat.veiled.show}`,
    /** What the page is called for a screen reader. */
    pageTitle: (chapter: string, book: string) => `${chapter}, ${book}`,
  },

  /** „Wie weit bist du?“ (g13). */
  marker: {
    title: 'Wie weit bist du?',
    legend: 'Dein Stand',
    notStarted: 'Noch nicht angefangen',
    save: 'Sichern',
    note: 'Die anderen sehen nur das Kapitel, nie die Seite.',
    option: (position: number, title: string) => (title === `Kapitel ${position}` || !title ? `Bis Kapitel ${position}` : `Bis Kapitel ${position}: ${title}`),
  },

  /** „Kapitel einteilen“ and „Neuer Buddy-Read“ (g14). */
  setup: {
    divideTitle: 'Kapitel einteilen',
    newTitle: 'Neuer Buddy-Read',
    byCount: 'Nach Kapiteln',
    byPages: 'Nach Seiten',
    modeLabel: 'Einteilung',
    countLabel: 'Wie viele Kapitel hat das Buch?',
    pagesLabel: 'Seitenzahl',
    perLabel: 'Seiten je Teil',
    perHint: (per: number) => `Etwa ${per} Seiten je Teil`,
    previewHeading: 'Vorschau',
    groupingHeading: 'Zusammenfassen',
    grouping: (per: number) => (per === 1 ? 'einzeln' : `je ${per} zusammen`),
    groupingLabel: 'Kapitel zusammenfassen',
    groupingNote: (above: number) => `Über ${above} Kapiteln sind Gruppen übersichtlicher.`,
    countProblem: 'Bitte gib zwischen 1 und 100 Kapitel an.',
    pagesProblem: 'So viele Seiten ergeben mehr als 100 Teile. Wähle größere Teile.',
    divide: 'Einteilen',
    start: 'Starten',
    bookHeading: 'Buch',
    chooseBook: 'Buch suchen',
    note: 'Nur Admins teilen ein. Solange niemand etwas kommentiert hat, geht das noch einmal.',
    newNote: 'Alle in der Gruppe können mitlesen. Die Kapitel kannst du gleich einteilen oder später.',
  },

  /** The group info's section and the „Wer liest mit?“ sheet's row. */
  info: {
    heading: 'Buddy-Reads',
    new: 'Neuer Buddy-Read',
    finished: 'Abgeschlossen',
    earlier: 'Frühere Buddy-Reads',
    row: (title: string, unread: number) => (unread > 0 ? `${title}, ${unread} neu` : title),
    full: 'Höchstens drei Buddy-Reads gleichzeitig in einer Gruppe.',
  },
  call: {
    row: (chapters: number) => (chapters > 0 ? `Buddy-Read: ${plural(chapters, 'Kapitel', 'Kapitel')}` : 'Buddy-Read'),
  },

  /** The line in the group chat: the rest of it is `systemLine`. */
  card: {
    /** A book card that points at a chapter: „Kapitel 7“ opens its thread. */
    chapter: (n: number) => `Kapitel ${n}`,
    open: (title: string) => `${title} öffnen`,
  },
}
