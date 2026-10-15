import type { InviteState, WeekendState } from '~/data/admin'

/**
 * The Orga tab's content sections (SPEC.md §4.6, #23, #24): Geburtstage,
 * Wochenenden, Einladungen. German, "du" (docs/DESIGN.md §9). The database's
 * refusals are not here: `translateAdminError` in app/data/admin.ts words them.
 */
export const orgaContent = {
  /** The back chevron of every section: to the Übersicht. */
  back: 'Zurück zur Orga',
  loadFailed: 'Das konnte nicht geladen werden.',
  retry: 'Noch einmal versuchen',
  loading: 'Wird geladen …',
  cancel: 'Abbrechen',
  save: 'Speichern',
  saved: 'Gespeichert.',
  /** Under an attendee who has not finished the wizard yet. */
  incomplete: 'unvollständig',
  unnamed: 'Noch ohne Namen',
  openMember: (name: string) => `${name} öffnen`,

  birthdays: {
    title: 'Geburtstage',
    today: 'Heute',
    thisWeek: 'Diese Woche',
    thisMonth: 'Diesen Monat',
    later: (month: string) => `Später im ${month}`,
    turning: (age: number) => `wird ${age}`,
    todayTurning: (age: number) => `Geburtstag, wird ${age}`,
    congratulate: 'Gratulieren',
    congratulateLabel: (name: string) => `${name} gratulieren`,
    emptyTitle: 'Gerade keine Geburtstage',
    emptyText: 'In diesem Monat hat niemand mehr Geburtstag. Im Kalender siehst du die nächsten.',
    month: 'Monat',
    prevMonth: 'Vorheriger Monat',
    nextMonth: 'Nächster Monat',
    /** A day of the month view, for a screen reader: "16. Mai: Paula Neumann, Greta Hansen". */
    dayLabel: (day: string, names: string[]) => (names.length ? `${day}: ${names.join(', ')}` : day),
    /** A day of the month view as the button that opens its list: "Geburtstage am 3. März". */
    dayBirthdays: (day: string) => `Geburtstage am ${day}`,
    /** The day sheet's way out: its list is only read. */
    daySheetDone: 'Fertig',
    monthEmpty: 'In diesem Monat hat niemand Geburtstag.',
    weekdays: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
    weekdaysLong: ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
    privacy: 'Das Jahr sieht nur die Orga. Die anderen sehen Alter, Tag und Monat.',
    hostOnly: 'Gratulieren kann nur die Gastgeberin: sie schreibt aus ihrem eigenen Namen.',
  },

  weekends: {
    title: 'Wochenenden',
    groups: { upcoming: 'Kommend', past: 'Vergangen', retired: 'Beendet' } satisfies Record<WeekendState, string>,
    add: 'Neues Wochenende',
    attendeesCount: (n: number) => (n === 1 ? '1 Teilnehmerin' : `${n} Teilnehmerinnen`),
    retiredNote: 'Beendete Wochenenden bleiben in den Profilen stehen, aber niemand wird mehr dazu eingetragen.',
    empty: 'Noch kein Wochenende eingetragen.',

    newTitle: 'Neues Wochenende',
    editTitle: 'Wochenende',
    /** How a weekend is named (owner's round r10): by a Volume number, or by a title of its own. */
    nameLabel: 'Name',
    kindVolume: 'Volume',
    kindTitle: 'Eigener Titel',
    startLabel: 'Beginn',
    endLabel: 'Ende',
    locationLabel: 'Ort',
    locationPlaceholder: 'z. B. Schwarzwald',
    /** A Volume: its number names it, „Volume 3“. */
    volumeLabel: 'Volume',
    volumePlaceholder: 'z. B. 3',
    volumeHintNew: 'Die nächste freie Nummer ist schon eingetragen. Jede Nummer gibt es nur einmal.',
    volumeHint: 'So heißt dieses Wochenende überall: „Volume 3“. Jede Nummer gibt es nur einmal.',
    volumeInvalid: 'Bitte gib eine ganze Zahl ab 1 ein.',
    volumeMissing: 'Bitte gib die Volume-Nummer ein.',
    /** A title of its own: the London weekend is no Volume and has no number. */
    titleLabel: 'Titel',
    titlePlaceholder: 'z. B. Weekend London',
    titleHint: 'So heißt dieses Wochenende überall: „Weekend London“. Eine Nummer hat es dann nicht.',
    titleInvalid: 'Bitte gib einen Titel mit 2 bis 40 Zeichen ein.',
    titleMissing: 'Bitte gib den Titel ein.',
    /** The one refusal that is about the choice itself (the form never sends both). */
    kindBoth: 'Ein Wochenende hat entweder eine Volume-Nummer oder einen eigenen Titel.',
    activeLabel: 'Aktiv',
    activeHint:
      'Aktiv heißt: Du kannst Codes dafür erstellen und Mitglieder dazu eintragen. Beendet heißt: Wer es schon hat, behält es, aber niemand kommt mehr dazu.',
    locationMissing: 'Bitte gib einen Ort ein.',
    startMissing: 'Bitte wähle den Beginn.',
    endMissing: 'Bitte wähle das Ende.',
    create: 'Wochenende anlegen',
    created: 'Das Wochenende ist angelegt.',
    attendees: 'Teilnehmerinnen',
    attendeesEmpty: 'Noch hat niemand dieses Wochenende in ihrem Profil. Es kommt über seinen Einladungscode dazu.',
    /** The shortcut on a weekend's page: "Neuer Code" with this weekend preselected. */
    invite: 'Einladung für dieses Wochenende',
    inviteHint: 'Wer sich mit dem Code anmeldet oder ihn im Profil einlöst, hat dieses Wochenende.',
    retire: 'Wochenende beenden',
    retireHint: 'Es bleibt in den Profilen stehen, aber niemand wird mehr dazu eingetragen.',
    retireTitle: (title: string) => `„${title}“ beenden?`,
    retireText:
      'Wer es schon in ihrem Profil hat, behält es. Neu eintragen kannst du niemanden mehr. Du kannst es jederzeit wieder aktivieren.',
    retireConfirm: 'Beenden',
    retired: 'Das Wochenende ist beendet.',
    restore: 'Wieder aktivieren',
    restored: 'Das Wochenende ist wieder aktiv.',
    retiredBadge: 'beendet',
    delete: 'Wochenende löschen',
    deleteHint: 'Nur ein beendetes Wochenende.',
    deleteTitle: (title: string) => `„${title}“ löschen?`,
    /** From the database: its codes and the members who have it. */
    deleteText: (title: string, codes: number, members: number) =>
      `${title} wird endgültig gelöscht, mit ${codes === 1 ? '1 Einladungscode' : `${codes} Einladungscodes`}. ` +
      `${members === 1 ? '1 Mitglied verliert' : `${members} Mitglieder verlieren`} es aus ihrem Profil. ` +
      'Das lässt sich nicht rückgängig machen.',
    deleteConfirm: 'Endgültig löschen',
    unavailable: 'Dieses Wochenende gibt es nicht mehr.',
  },

  invites: {
    title: 'Einladungen',
    active: 'Aktiv',
    inactive: 'Nicht mehr nutzbar',
    inactiveNote:
      'Widerrufene, abgelaufene und aufgebrauchte Codes bleiben stehen, damit du siehst, wer über sie dazugekommen ist.',
    add: 'Neuer Code',
    empty: 'Noch kein Einladungscode.',
    states: {
      active: 'aktiv',
      used_up: 'aufgebraucht',
      expired: 'abgelaufen',
      revoked: 'widerrufen',
    } satisfies Record<InviteState, string>,
    usage: (uses: number, max: number) => `${uses} von ${max}`,
    usageLabel: (uses: number, max: number) => `${uses} von ${max} Anmeldungen genutzt`,
    /** The mono figure beside the usage line. */
    usageShort: (uses: number, max: number) => `${uses}/${max}`,
    noLabel: 'Ohne Bezeichnung',

    newTitle: 'Neuer Code',
    newLead: 'Wer den Code hat, kommt in den Kreis.',
    labelLabel: 'Bezeichnung',
    labelPlaceholder: 'z. B. Die Stille des Waldes',
    codeLabel: 'Code',
    codePlaceholder: 'Wird erzeugt',
    codeHint: 'Leer lassen: Der Code kommt vom Namen des Wochenendes, z. B. VOLUME3, bei eigenem Titel WEEKENDLONDON (mit -2, wenn es ihn schon gibt). Du kannst ihn überschreiben.',
    maxUsesLabel: 'Wie oft nutzbar',
    maxUsesDown: 'Einmal weniger',
    maxUsesUp: 'Einmal mehr',
    expiresLabel: 'Gültig bis',
    expiresHint: 'Optional. Leer: ohne Ablauf.',
    weekendLabel: 'Wochenende',
    /** The explicit choice for a code that gives no weekend (onboarding another admin, say). */
    weekendNone: 'Ohne Wochenende (nur für die Orga)',
    weekendHint: 'Wer sich mit dem Code anmeldet oder ihn im Profil einlöst, hat dieses Wochenende.',
    weekendNoneHint: 'Ein Code ohne Wochenende gibt keins und lässt sich im Profil nicht einlösen. Für die Orga, z. B. eine neue Organisatorin.',
    weekendEmpty: 'Noch kein Wochenende angelegt. Ein Code ohne Wochenende ist nur für die Orga gedacht.',
    createNote: 'Der Code gilt sofort. Du findest ihn danach bei den Einladungen, mit QR-Code zum Zeigen.',
    create: 'Code erstellen',

    detailTitle: 'Einladung',
    qrLabel: (code: string) => `QR-Code für den Code ${code}`,
    sentence: 'Zeig den Code am Wochenende; wer ihn scannt, landet direkt bei der Anmeldung.',
    share: 'Teilen',
    shareTitle: 'Einladung zu Bookretreats',
    shareText: (code: string) => `Mit dem Code ${code} kommst du in den Kreis:`,
    /** The quiet button beside "Teilen": it copies the code. */
    copyCode: 'Kopieren',
    copied: 'Kopiert.',
    linkCopied: 'Link kopiert.',
    copyFailed: 'Kopieren hat nicht geklappt. Halte den Code gedrückt, um ihn zu markieren.',
    section: 'Einladung',
    used: 'Genutzt',
    expires: 'Gültig bis',
    noExpiry: 'Kein Ablauf',
    state: 'Stand',
    createdBy: 'Erstellt von',
    createdByValue: (name: string, date: string) => `${name}, ${date}`,
    joined: 'Damit dazugekommen',
    joinedEmpty: 'Noch niemand.',
    /** Who redeemed the code from her profile ("Einladungscode einlösen"). */
    redeemed: 'Im Profil eingelöst',
    redeemedSub: (date: string) => `am ${date}`,
    noWeekend: 'Ohne Wochenende (nur für die Orga)',
    joinedSub: (date: string) => `seit ${date}`,
    banned: 'gesperrt',
    revoke: 'Code widerrufen',
    revokeHint: 'Danach kann sich niemand mehr damit anmelden. Wer schon dabei ist, bleibt.',
    revokeTitle: (code: string) => `${code} widerrufen?`,
    revokeText: 'Mit diesem Code kann sich dann niemand mehr anmelden. Wer schon dabei ist, bleibt im Kreis.',
    revokeConfirm: 'Widerrufen',
    revoked: 'Der Code ist widerrufen.',
    revokedNote: (date: string) => `Widerrufen am ${date}. Wer sich damit anmelden will, wird abgewiesen.`,
  },
}
