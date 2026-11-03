import { numberedTitle as numberedTitleIn, type ChapterRange } from '#layers/chat/app/utils/chapters'
import { chat } from './chat'

/**
 * The sentences of buddy reads (docs/plans/groups.md, „Buddy reads“, § Screens, mock g10–g14): the pill in the group chat, the
 * buddy read's screen, a chapter's thread, „Wie weit bist du?“, „Kapitel einteilen“ and „Neuer Buddy-Read“, the admins' menu and
 * the group info's „Buddy-Reads“. German, "du" (docs/DESIGN.md §9). A refusal's sentence is `translateChatError`'s
 * (data/groupErrors.ts: „Höchstens drei Buddy-Reads gleichzeitig in einer Gruppe.“, …). The layer (`@fabkho/chat`) has no words:
 * everything it returns as numbers and codes is said here. A count is a number, never a comment's words.
 */
/** What the division writes as a chapter's title here: „Kapitel 7“, „Kapitel 1–2“ (the layer takes the format, it has no language). */
export const CHAPTER_TITLE_FORMAT = 'Kapitel {n}'
const numberedTitle = (title: string) => numberedTitleIn(title, CHAPTER_TITLE_FORMAT)

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

export const buddyRead = {
  /** What it is called, everywhere. */
  name: 'Buddy-Read',
  chapter: 'Kapitel',
  whole: 'Das ganze Buch',
  /**
   * What a chapter is called where its title may be said (an open row, a thread's head, a card): its title, „Das ganze Buch“ for the
   * end. An admin inserts „Prolog“ or „Zwischenspiel“ anywhere (D26), so a position is no name: „Kapitel 1“ stays „Kapitel 1“.
   */
  chapterName: (chapter: { kind: 'chapter' | 'end'; title: string }) => (chapter.kind === 'end' ? 'Das ganze Buch' : chapter.title || 'Kapitel'),
  /**
   * What a chapter is called where its title must not be said (a veiled row, the question before a veiled thread): a title a
   * division wrote („Kapitel 7“) says nothing; any other can spoil („Effis Tod“), so it is just „Kapitel“ / „Dieses Kapitel“.
   */
  veiledName: (chapter: { kind: 'chapter' | 'end'; title: string }) =>
    chapter.kind === 'end' ? 'Das ganze Buch' : numberedTitle(chapter.title) !== null ? chapter.title : 'Dieses Kapitel',
  /** The number a row draws in the mono column: the division's own („7“, „1–2“), a dot for a chapter an admin named. */
  rowNumber: (chapter: { kind: 'chapter' | 'end'; title: string }) =>
    chapter.kind === 'end' ? 'Ende' : (numberedTitle(chapter.title) ?? '·'),
  /** What the row's accessible name starts with (the title follows it on an open row, nothing on a veiled one). */
  rowLabel: (chapter: { kind: 'chapter' | 'end'; title: string }) =>
    chapter.kind === 'end' ? 'Ende' : numberedTitle(chapter.title) !== null ? chapter.title : 'Kapitel',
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
    /** „Buddy-Read · Effi Briest · bis Kapitel 6 · 4 neu“ („bis Prolog“): one part is left out when it has nothing to say. */
    one: (title: string, through: string | null, unread: number) =>
      ['Buddy-Read', title, through ? `bis ${through}` : null, unread > 0 ? `${unread} neu` : null].filter(Boolean).join(' · '),
    /** With several: „3 Buddy-Reads · 4 neu“. */
    many: (count: number, unread: number) => [`${count} Buddy-Reads`, unread > 0 ? `${unread} neu` : null].filter(Boolean).join(' · '),
    /** The sheet that lists them. */
    sheetTitle: 'Buddy-Reads',
    close: 'Fertig',
    notStarted: 'Noch nicht angefangen',
    /** „Bis Kapitel 6 gelesen“, „Bis Prolog gelesen“: the title of the chapter her marker stands on. */
    through: (title: string) => `Bis ${title} gelesen`,
  },

  /** The buddy read's screen (g11). */
  screen: {
    title: (book: string) => `Buddy-Read ${book}`,
    /** The mono line: „Buddy-Read · 22 Kapitel · ab 1. November“ (the day only when it is known). */
    meta: (chapters: number, since: string | null) => ['Buddy-Read', chapters > 0 ? plural(chapters, 'Kapitel', 'Kapitel') : null, since ? `ab ${since}` : null].filter(Boolean).join(' · '),
    toCall: 'Zum Aufruf',
    standHeading: 'Dein Stand',
    stand: (title: string | null) => (title ? `Bis ${title} gelesen` : 'Noch nicht angefangen'),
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
      rename: (position: number) => `Name von Eintrag ${position}`,
      save: 'Sichern',
      add: 'Kapitel hinzufügen',
      insert: (title: string) => `Kapitel bei ${title} einfügen`,
      remove: (title: string) => `${title} entfernen`,
      divide: 'Neu einteilen',
      divideNote: 'Neu einteilen geht nur, solange niemand etwas kommentiert hat. Eigene Kapitel wie „Prolog“ gehen dabei verloren.',
    },
    /** „Kapitel einfügen“ (D26): an admin puts „Prolog“, „Epilog“, „Zwischenspiel“ or any title in front of or behind a chapter. */
    insertSheet: {
      title: 'Kapitel einfügen',
      action: 'Einfügen',
      placementLabel: 'Wohin?',
      before: 'Davor',
      after: 'Danach',
      /** The line that says where, so the choice is read and not only seen. */
      where: (placement: 'before' | 'after', title: string) => `${placement === 'before' ? 'Vor' : 'Nach'} „${title}“`,
      beforeEnd: 'Vor „Das ganze Buch“',
      picksLabel: 'Vorschläge',
      picks: ['Prolog', 'Epilog', 'Zwischenspiel'] as const,
      titleLabel: 'Name des Kapitels',
      titleHint: 'Die anderen Kapitel behalten ihren Namen und ihren Stand. Wer schon weiter ist, bleibt, wo er ist.',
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
    text: (through: string | null) => (through ? `Du bist bis ${through}.` : 'Du hast noch nicht angefangen.'),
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
    read: (title: string) => `${title} gelesen`,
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
    /** A chapter ahead of her marker whose title is a custom one comes without it (the server keeps it back): „Bis Kapitel 7“. */
    option: (title: string, position: number) => (title ? `Bis ${title}` : `Bis Kapitel ${position}`),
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
    /** A book card that points at a chapter: „Kapitel 7“, „Prolog“ opens its thread. */
    chapter: (title: string) => title || 'Kapitel',
    open: (title: string) => `${title} öffnen`,
  },
}
