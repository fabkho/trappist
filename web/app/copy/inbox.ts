/**
 * The sentences of Friends (the tab was the Inbox; the name is English on
 * purpose, docs/matching/decision.md). Its sentences (SPEC.md §4.4, #15): the summary tiles, the requests,
 * the conversations, the empty states and the refusals. German, "du"
 * (docs/DESIGN.md §9). Error sentences of the data layer come from there.
 */
export const inbox = {
  title: 'Friends',

  /** The greeting under the date, by the time of day in Berlin; her first name after it when known. */
  greeting: (hour: number, firstName: string | null) => {
    const part = hour < 5 ? 'Gute Nacht' : hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend'
    return firstName ? `${part}, ${firstName}` : part
  },

  /** The tab's name while the dot shows. */
  tabNews: (tab: string) => `${tab}, es gibt Neues`,

  summary: {
    label: 'Übersicht',
    unread: 'ungelesen',
    unreadFrom: (name: string, time: string) => `von ${name}, ${time}`,
    /** The tally's own label: the word, not a sentence. */
    unreadTally: 'Ungelesen',
    allRead: 'Alles gelesen',
    requests: (count: number) => (count === 1 ? '1 Anfrage' : `${count} Anfragen`),
    requestsWaiting: 'warten auf dich',
    requestWaiting: 'wartet auf dich',
    noRequests: 'Keine Anfragen',
    noRequestsText: 'Nichts offen',
  },

  requests: {
    incoming: 'Anfragen an dich',
    /** The heading over the first request's card and the rows under it. */
    waiting: 'Wartet auf dich',
    /** Under her name on a request. */
    wantsToMeet: 'möchte dich kennenlernen',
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

  /** The list alternative to the map (docs/DESIGN.md §10): every member she can see. */
  members: {
    heading: 'Alle Mitglieder',
    loading: 'Mitglieder werden geladen',
    loadFailed: 'Die Mitglieder konnten nicht geladen werden.',
    retry: 'Erneut versuchen',
    none: 'Noch niemand außer dir.',
  },

  empty: {
    title: 'Noch keine Nachrichten',
    text: 'Sobald du dich mit einem Mitglied verbindest, findest du eure Gespräche hier.',
    toMap: 'Zur Karte',
  },

  loading: 'Friends wird geladen',
  loadFailed: 'Friends konnte nicht geladen werden. Bitte versuch es noch einmal.',
  retry: 'Erneut laden',

  time: {
    yesterday: 'Gestern',
    weekdays: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
  },
} as const
