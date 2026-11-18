/**
 * A new release of the installed app (docs/parity.md, „App-Update“): the App rows in Einstellungen.
 * German, "du" (docs/DESIGN.md §9). There is no sheet any more (2026-11-18): with `skipWaiting` off an
 * update that is merely deployed cannot be installed by pressing, and the row says so instead of offering a
 * press that cannot work.
 */
export const update = {
  /** Einstellungen → „App“ (between Rechtliches and Über die App). */
  settings: {
    heading: 'App',
    version: 'App-Version',
    /** A build without a `version.txt` (a checkout that never was released). */
    noVersion: 'Entwicklung',
    /** The one row: look now, and install it when a worker waits. */
    check: 'Nach Updates suchen',
    /** The row while the press is on its way (a look and an install can take a minute on a phone). */
    reloading: 'Wird aktualisiert …',
    /** Under the group, by what the last look found. */
    status: {
      idle: 'Bookretreats sucht von selbst nach einer neuen Version, auch beim Öffnen. Ein Update installiert sich im Hintergrund und ist beim nächsten Start da.',
      checking: 'Ich schaue nach …',
      current: 'Du hast die neueste Version.',
      /** A worker waits: pressing the row installs it and reloads into it. */
      available: 'Es gibt eine neue Version.',
      /** Deployed, but no worker waits: nothing a press could install, so say what happens instead. */
      onItsWay: 'Ein Update ist unterwegs. Es wird beim nächsten Öffnen der App installiert.',
      failed: 'Das hat gerade nicht geklappt. Prüf deine Verbindung und versuch es noch einmal.',
    },
  },
} as const
