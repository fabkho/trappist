/**
 * The member sheet's sentences (#12, #14): the tapped member's profile and the
 * connect action under it. German, "du" (docs/DESIGN.md §9). The sentences the
 * database refuses with come from `app/data/connections.ts`, not from here.
 */
export const member = {
  /** The sheet as a dialog, for a screen reader. */
  sheetLabel: (name: string | null) => (name ? `Profil von ${name}` : 'Profil'),
  grabber: 'Ziehen, um das Profil zu schließen',
  loading: 'Profil wird geladen',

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
    requestedHint: 'Noch einmal tippen, um die Anfrage zurückzuziehen.',
    accept: 'Annehmen',
    decline: 'Ablehnen',
    message: 'Nachricht',
    /** Chats are M3's: until then "Nachricht" says so instead of leading somewhere empty. */
    chatSoon: 'Chats kommen bald.',

    /** The withdraw confirmation, in the place of the hint. */
    withdrawAsk: 'Anfrage zurückziehen?',
    withdraw: 'Zurückziehen',
    withdrawKeep: 'Behalten',

    /** Names the action area for a screen reader. */
    area: 'Verbindung',
  },
}
