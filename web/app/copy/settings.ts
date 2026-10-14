import { NOTIFICATION_LABELS } from '~/data/notifications'

/**
 * Einstellungen, deleting the account and the legal pages (#21, #22). German,
 * "du" (docs/DESIGN.md §9). The sentences the database refuses with come from
 * the data layer (`translateAccountError`, `translateProfileError`), not from here.
 * The legal texts themselves live in `app/content/legal/`.
 */
export const settings = {
  title: 'Einstellungen',
  back: 'Zurück zum Profil',

  notifications: {
    heading: 'Benachrichtigungen',
    /** The three switches, named like the data layer names them. */
    labels: NOTIFICATION_LABELS,
    /** The Feed's own group of six (labels from the data layer). */
    feedHeading: 'Feed',
    /** Admins only: the one switch for trouble with the sign-in mail (docs/plans/mail-fallback.md). */
    orgaHeading: 'Orga',
    orgaNote: 'Du bekommst eine Nachricht, wenn die Anmelde-Mail Probleme hat: Resend-Limit erreicht und Brevo übernimmt, oder sie kommt gar nicht an. Höchstens eine pro Art und Stunde.',
    feedNote: 'Die Schalter gelten für alle Geräte, auf denen du Benachrichtigungen bekommst. Nie mit dem Text, nur wer und was.',
    /** Under the switches: push (#18) is not built yet, so nothing arrives today. */
    hint: 'Push-Benachrichtigungen kommen mit dem nächsten Update. Was du hier einstellst, gilt dann schon.',
    loadFailed: 'Deine Benachrichtigungen konnten nicht geladen werden.',
    retry: 'Erneut laden',
    /** A switch that did not save goes back; this says so. */
    saveFailed: (label: string) => `„${label}“ konnte nicht gespeichert werden. Bitte versuch es noch einmal.`,
  },

  /** „In Vorschlägen erscheinen“ (copy/matching.ts has the switch's words): the group's eyebrow. */
  suggestions: {
    heading: 'Vorschläge',
  },

  /** Admins only, never the host: whether members see her at all (`accounts.hidden`). */
  visibility: {
    heading: 'Sichtbarkeit',
    label: 'Für Mitglieder sichtbar',
    note: 'Ausgeblendet sehen dich Mitglieder weder auf der Karte noch als Profil. Die Orga sieht dich weiter.',
  },

  account: {
    heading: 'Konto',
    email: 'E-Mail',
    edit: 'Profil bearbeiten',
    blocked: 'Blockierte Mitglieder',
    export: 'Meine Daten exportieren',
    exportHint: 'Alles, was Bookretreats über dich speichert, als JSON-Datei: dein Profil, deine Bücher, Verbindungen und Nachrichten. Nichts von anderen Mitgliedern.',
    exporting: 'Deine Daten werden zusammengestellt …',
    exported: (filename: string) => `Gespeichert als ${filename}.`,
  },

  legal: {
    heading: 'Rechtliches',
    privacy: 'Datenschutz',
    terms: 'Nutzungsbedingungen',
    imprint: 'Impressum',
  },

  /**
   * „Über die App“: what the app's data comes from. TMDB's terms (themoviedb.org/api-terms-of-use, 3) ask for its
   * logo, less prominent than the app's own, and this notice, prominently in the app; it stays in English as they
   * word it.
   */
  about: {
    heading: 'Über die App',
    tmdb: 'This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.',
    tmdbLogo: 'TMDB (The Movie Database)',
  },

  /** Under the last group: „Version 1.2.0 · Was ist neu“, which opens the sheet (components/shell/ShellWhatsNewSheet.vue). */
  whatsNew: {
    version: (version: string) => `Version ${version}`,
    link: 'Was ist neu',
    title: 'Was ist neu',
    /** Under the title: the version the note describes and the day it came. */
    release: (version: string, date: string) => (date ? `Version ${version} · ${date}` : `Version ${version}`),
    done: 'Fertig',
    /** A build whose version has no note at all (a fork, a first release). */
    none: 'Zu dieser Version gibt es noch keine Neuigkeiten.',
  },

  signOut: 'Abmelden',
  deleteAccount: 'Konto löschen',
  deleteHint: 'Dein Profil und alles, was dazugehört, wird endgültig gelöscht.',

  /** The screen behind "Konto löschen". */
  delete: {
    title: 'Konto löschen',
    back: 'Zurück zu den Einstellungen',
    lead: 'Wenn du dein Konto löschst, passiert Folgendes:',
    what: [
      'Dein Profil, dein Foto, deine Bücher und Volumes werden gelöscht.',
      'Deine Verbindungen und offenen Anfragen verschwinden.',
      'Deine Nachrichten bleiben bei den Mitgliedern, denen du geschrieben hast, ohne deinen Namen und dein Foto: Dort steht dann „Gelöschtes Mitglied“. Eine Nummer, die du geteilt hast, wird entfernt.',
      'Du wirst abgemeldet. Mit derselben E-Mail kannst du später neu anfangen, aber nur mit einem neuen Einladungscode und einem leeren Profil.',
    ],
    final: 'Das lässt sich nicht rückgängig machen.',
    exportFirst: 'Vorher deine Daten sichern?',
    exportLink: 'Meine Daten exportieren',
    confirmWord: 'LÖSCHEN',
    confirmLabel: 'Zur Bestätigung tippe LÖSCHEN',
    confirmHint: 'Erst dann lässt sich dein Konto löschen.',
    submit: 'Konto endgültig löschen',
    cancel: 'Abbrechen',
  },

  /** On the sign-in screen, right after the account is gone. */
  farewell: 'Dein Konto ist gelöscht. Danke, dass du dabei warst. Mach’s gut.',

  /** The legal pages' frame. */
  legalPage: {
    back: 'Zurück',
    draft: 'Entwurf, noch nicht rechtsverbindlich',
    draftText: 'Dieser Text ist eine Vorlage. Die Angaben in eckigen Klammern werden noch ergänzt.',
    updated: (date: string) => `Stand: ${date}`,
    /** The legal sheet's one action: it closes it. */
    done: 'Fertig',
  },
} as const
