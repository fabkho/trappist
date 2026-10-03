/**
 * The Inbox's sentences (SPEC.md §4.4, #15): the summary tiles, the requests,
 * the conversations, the empty states and the refusals. German, "du"
 * (docs/DESIGN.md §9). Error sentences of the data layer come from there.
 */
export const inbox = {
  title: 'Inbox',

  /** The tab's name while the dot shows. */
  tabNews: (tab: string) => `${tab}, es gibt Neues`,

  summary: {
    label: 'Übersicht',
    unread: 'ungelesen',
    unreadFrom: (name: string, time: string) => `von ${name}, ${time}`,
    allRead: 'Alles gelesen',
    requests: (count: number) => (count === 1 ? '1 Anfrage' : `${count} Anfragen`),
    requestsWaiting: 'warten auf dich',
    requestWaiting: 'wartet auf dich',
    noRequests: 'Keine Anfragen',
    noRequestsText: 'Nichts offen',
  },

  requests: {
    incoming: 'Anfragen an dich',
    outgoing: 'Von dir angefragt',
    accept: 'Annehmen',
    decline: 'Ablehnen',
    sent: 'Angefragt',
    sentLabel: (name: string) => `${name} angefragt. Zurückziehen?`,
    withdrawAsk: 'Anfrage zurückziehen?',
    withdraw: 'Zurückziehen',
    keep: 'Behalten',
    from: (name: string) => `Anfrage von ${name}`,
    openSheet: (name: string) => `${name}, Profil öffnen`,
  },

  conversations: {
    heading: 'Gespräche',
    none: 'Noch keine Gespräche',
    noneText: 'Sobald ihr euch verbunden habt, schreibt ihr hier.',
    open: (name: string) => `Gespräch mit ${name}`,
    unread: (count: number) => (count === 1 ? '1 ungelesene Nachricht' : `${count} ungelesene Nachrichten`),
    mine: 'Du: ',
    justConnected: 'Ihr seid jetzt verbunden.',
    noMessages: 'Noch keine Nachricht',
  },

  empty: {
    title: 'Noch keine Nachrichten',
    text: 'Sobald du dich mit einem Mitglied verbindest, findest du eure Gespräche hier.',
    toMap: 'Zur Karte',
  },

  loading: 'Inbox wird geladen',
  loadFailed: 'Deine Inbox konnte nicht geladen werden. Bitte versuch es noch einmal.',
  retry: 'Erneut laden',

  time: {
    yesterday: 'Gestern',
    weekdays: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
  },
} as const
