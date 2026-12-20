/**
 * The sentences of communities (docs/plans/chat-list-and-communities.md, C2; mocks C1–C5): discovery, the public preview,
 * the member's info, the community chat's head and the create sheet. German, "du" (docs/DESIGN.md §9). Shared group
 * sentences stay in `copy/groups.ts`; the refusals come from `data/communities.ts` (`translateCommunityError`).
 */
export const communities = {
  /** Discovery `/communities` (mock C1). */
  title: 'Communities',
  back: 'Zurück zu Friends',
  search: {
    placeholder: 'Community suchen',
    clear: 'Suche leeren',
    none: 'Keine Community gefunden',
  },
  create: 'Neue Community',
  sections: {
    joined: 'Deine Communities',
    discover: 'Entdecken',
  },
  marks: {
    /** The globe's name for a screen reader. */
    public: 'Öffentlich',
    publicLabel: 'Öffentliche Community',
    community: 'Community',
    joined: 'Dabei',
    open: 'Offen',
  },
  row: {
    open: (title: string) => `Community ${title} öffnen`,
    join: (title: string) => `Community ${title} beitreten`,
  },
  memberCount: (count: number) => (count === 1 ? '1 Mitglied' : `${count} Mitglieder`),
  loading: 'Communities werden geladen',
  loadFailed: 'Communities konnten nicht geladen werden.',
  retry: 'Erneut laden',
  empty: {
    title: 'Noch keine Communities',
    text: 'Sobald jemand eine Community eröffnet, findest du sie hier.',
  },

  /** The non-member preview (`/communities/<id>`, mock C2). */
  preview: {
    title: 'Community',
    back: 'Zurück',
    close: 'Fertig',
    join: 'Beitreten',
    joining: 'Wird beigetreten …',
    loading: 'Community wird geladen',
    loadFailed: 'Die Community konnte nicht geladen werden.',
    retry: 'Erneut laden',
    notFound: 'Diese Community gibt es nicht mehr.',
    notFoundBack: 'Zu den Communities',
    publicMark: 'Öffentlich',
  },

  /** The member's info sheet (mock C3) and the community chat's head (C4). */
  info: {
    title: 'Community-Info',
    settings: 'Einstellungen',
    notifications: 'Benachrichtigungen',
    notificationsNote: 'Schalte Benachrichtigungen ein, wenn du über neue Nachrichten informiert werden möchtest.',
    mute: 'Stumm',
    allMembers: (count: number) => (count === 1 ? 'Alle 1 Mitglied' : `Alle ${count} Mitglieder`),
    fewerMembers: 'Weniger anzeigen',
    leave: 'Community verlassen',
    leaveAsk: {
      title: 'Community verlassen?',
      text: 'Du siehst die Community danach nicht mehr. Die anderen sehen, dass du gegangen bist.',
      confirm: 'Verlassen',
    },
    footnote: 'Nur Admins ändern Name und Bild und fügen Mitglieder hinzu. Buddy-Reads gibt es in einer Community nicht.',
    addSheet: {
      none: 'Alle, die du hinzufügen kannst, sind schon in der Community.',
      full: 'Diese Community ist voll.',
    },
  },
  head: {
    title: (name: string | null) => (name ? `Community ${name}` : 'Community'),
    meta: (members: number) => `${members === 1 ? '1 Mitglied' : `${members} Mitglieder`}`,
    info: 'Community-Info',
    left: 'Du bist nicht mehr in dieser Community.',
  },
  mute: {
    title: 'Community stumm schalten',
    note: 'Eine stumme Community schickt keine Benachrichtigung und leuchtet nicht im Punkt bei Freunde. Ungelesenes siehst du weiter in der Liste.',
    close: 'Fertig',
  },

  /** „Neue Community“ (mock C5). */
  new: {
    title: 'Neue Community',
    cancel: 'Abbrechen',
    titleLabel: 'Titel',
    titlePlaceholder: 'z. B. Küchentisch',
    titleCounter: (count: number) => `${count} von 60`,
    titleInvalid: 'Gib der Community einen Titel mit höchstens 60 Zeichen.',
    descriptionLabel: 'Beschreibung',
    descriptionHint: '1 bis 200 Zeichen · Pflichtfeld',
    descriptionPlaceholder: 'Worum geht’s bei euch?',
    descriptionCounter: (count: number) => `${count} / 200`,
    descriptionInvalid: 'Gib eine Beschreibung mit 1 bis 200 Zeichen an (Pflichtfeld).',
    photo: {
      choose: 'Bild wählen',
      optional: 'Optional',
      change: 'Bild ändern',
      remove: 'Bild entfernen',
      cropTitle: 'Community-Bild wählen',
      cropHint: 'Verschieben und zoomen, bis es passt.',
    },
    members: {
      heading: 'Mitglieder hinzufügen',
      optional: 'Optional',
      collapse: 'Einklappen',
      expand: 'Ausklappen',
      list: 'Mitglieder',
      loading: 'Mitglieder werden geladen …',
      loadFailed: 'Die Mitglieder konnten nicht geladen werden.',
      retry: 'Erneut laden',
      none: 'Es gibt gerade niemanden, den du hinzufügen kannst.',
      search: 'Namen suchen',
      searchClear: 'Suche löschen',
      suggestions: 'Vorschläge',
      searchResults: 'Suchergebnisse',
      noneFound: 'Keine weiteren Mitglieder gefunden.',
      add: (name: string) => `${name} hinzufügen`,
      remove: (name: string) => `${name} entfernen`,
      chosen: 'Ausgewählt',
      empty: 'Niemand ausgewählt',
      count: (count: number) => `${count} ausgewählt`,
      directNote: 'Die ausgewählten Personen sind sofort dabei.',
    },
    emptyStart: 'Leer starten',
    submit: 'Community erstellen',
    error: 'Das hat nicht geklappt. Bitte versuch es noch einmal.',
  },

  /** The community sentences of the refusals `data/communities.ts` overrides. */
  errors: {
    tooMany: 'Eine Community hat höchstens 200 Mitglieder.',
    full: 'Diese Community ist voll.',
    rateCreate: 'Du hast heute schon drei Communities erstellt. Versuch es morgen wieder.',
    rateJoin: 'Du bist heute schon zu vielen Communities beigetreten. Versuch es morgen wieder.',
    removed: 'Du wurdest aus dieser Community entfernt. Ein Admin muss dich erneut hinzufügen.',
    titleInvalid: 'Gib der Community einen Titel mit höchstens 60 Zeichen.',
    unavailable: 'Diese Community gibt es nicht mehr.',
  },
} as const
