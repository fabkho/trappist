/**
 * The member sheet's sentences (#12, #14): the tapped member's profile and the
 * connect action under it. German, "du" (docs/DESIGN.md §9). The sentences the
 * database refuses with come from `app/data/connections.ts`, not from here.
 */
export const member = {
  /** The sheet as a dialog, for a screen reader. */
  sheetLabel: (name: string | null) => (name ? `Profil von ${name}` : 'Profil'),
  /** What the dialog says of itself: the way out is a button (the drag is only the faster way). */
  grabber: 'Mit „Schließen“ geht es zurück zur Karte.',
  /** The sheet's buttons for a screen reader and a keyboard: out of sight until they have the focus (no drag needed). */
  dismiss: 'Schließen',
  expand: 'Ganzes Profil anzeigen',
  collapse: 'Profil kleiner anzeigen',
  loading: 'Profil wird geladen',
  /** The small label next to the host's name (SPEC.md §3), wherever members see her. */
  host: 'Gastgeberin',

  /** Her profile photo, tapped to see it large. */
  photo: {
    enlarge: (name: string | null) => (name ? `Foto von ${name} vergrößern` : 'Foto vergrößern'),
    viewer: 'Profilfoto',
    close: 'Schließen',
  },

  /** `getMemberProfile` refused (unfinished, gone, later: blocked): calm, and a way out. */
  unavailable: {
    title: 'Dieses Profil ist gerade nicht zu sehen.',
    text: 'Vielleicht ist es noch nicht fertig. Du findest die anderen Mitglieder weiter auf der Karte.',
    close: 'Schließen',
  },

  /** The profile could not be loaded for another reason (offline, server). */
  loadFailed: {
    retry: 'Erneut laden',
  },

  connect: {
    none: 'Verbinden',
    requested: 'Angefragt',
    /** Under „Verbinden“: who else sees a connection (Datenschutz, „Die Orga“). */
    orgaNote: 'Die Orga sieht Verbindungen, nie Nachrichten.',
    requestedHint: 'Noch einmal tippen, um die Anfrage zurückzuziehen.',
    accept: 'Annehmen',
    decline: 'Ablehnen',
    /** Opens the chat with her (`/friends/<conversation id>`). */
    message: 'Nachricht',

    /** The withdraw confirmation, in the place of the hint. */
    withdrawAsk: 'Anfrage zurückziehen?',
    withdraw: 'Zurückziehen',
    withdrawKeep: 'Behalten',

    /** Names the action area for a screen reader. */
    area: 'Verbindung',
  },
}
