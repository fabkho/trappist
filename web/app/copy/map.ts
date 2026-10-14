/**
 * The map's sentences (Karte, SPEC.md §4.3): the filter, the markers' labels,
 * the empty state, the banner and the attribution. German, "du"
 * (docs/DESIGN.md §9). Error sentences of the data layer come from there.
 */
export const map = {
  title: 'Karte',

  filter: {
    label: 'Nach Wochenende filtern',
    all: 'Alle',
    /** A chip of a weekend she was at herself, announced after its Volume: "Volume 3, du warst dabei". */
    own: (label: string) => `${label}, du warst dabei`,
  },

  marker: {
    /** docs/DESIGN.md §10: every avatar marker is announced "Name, Stadt". */
    label: (name: string, city: string) => `${name}, ${city}`,
    /** The host (SPEC.md §3): "Nina Sommer, Gastgeberin, Kassel". */
    hostLabel: (name: string, city: string) => `${name}, Gastgeberin, ${city}`,
    me: 'Das bist du. Öffnet dein Profil.',
    cluster: (names: string[]) => {
      const shown = names.slice(0, 3).join(', ')
      const rest = names.length - 3
      return rest > 0
        ? `${names.length} Mitglieder: ${shown} und ${rest} weitere`
        : `${names.length} Mitglieder: ${shown}`
    },
    clusterHint: 'Zum Vergrößern tippen.',
    /** The group her own face is part of. */
    clusterHintMe: 'Du bist dabei. Zum Vergrößern tippen.',
  },

  locate: 'Zu meinem Ort',

  empty: {
    title: 'Noch ist niemand außer dir hier',
    text: 'Sobald die anderen von den Wochenenden ihr Profil fertig haben, siehst du sie hier.',
    /** Named after the weekend the map is filtered on: „Volume 7“, „Weekend London“. */
    filteredTitle: (weekend: string) => `Von ${weekend} ist sonst noch niemand hier`,
    filteredText: 'Unter „Alle“ siehst du alle, die schon auf der Karte sind.',
  },

  error: {
    retry: 'Erneut laden',
  },

  /** The map itself could not be drawn: its code did not load, or the browser has no WebGL. */
  broken: {
    load: 'Die Karte konnte nicht geladen werden. Bitte versuch es noch einmal.',
    webgl: 'Die Karte lässt sich in diesem Browser nicht anzeigen.',
  },

  attribution: {
    label: 'Kartendaten',
    openFreeMap: 'OpenFreeMap',
    openMapTiles: '© OpenMapTiles',
    osm: '© OpenStreetMap',
  },
} as const
