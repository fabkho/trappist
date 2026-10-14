/**
 * A new release of the installed app (docs/parity.md, „App-Update“): the sheet „Neue Version verfügbar“
 * and the App rows in Einstellungen. German, "du" (docs/DESIGN.md §9).
 */
export const update = {
  sheet: {
    title: 'Neue Version verfügbar',
    text: 'Ein kurzer Neustart holt das Neueste.',
    action: 'Jetzt aktualisieren',
    later: 'Später',
    busy: 'Wird aktualisiert …',
  },

  /** Einstellungen → „App“ (below Rechtliches). */
  settings: {
    heading: 'App',
    version: 'App-Version',
    /** A build without a `version.txt` (a checkout that never was released). */
    noVersion: 'Entwicklung',
    check: 'Nach Updates suchen',
    reload: 'Neu laden',
    /** The row's label while the tap is on its way (the sheet's button uses the same words). */
    reloading: 'Wird aktualisiert …',
    /** Under the group, by what the last look found. */
    status: {
      idle: 'Bookretreats sucht von selbst nach einer neuen Version, auch beim Öffnen. „Neu laden“ lädt die App neu und holt dabei das Neueste.',
      checking: 'Ich schaue nach …',
      current: 'Du hast die neueste Version.',
      available: 'Es gibt eine neue Version.',
      failed: 'Das hat gerade nicht geklappt. Prüf deine Verbindung und versuch es noch einmal.',
    },
    /** The line „available“ points to. */
    show: 'Anzeigen',
  },
} as const
