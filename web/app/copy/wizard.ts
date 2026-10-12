import type { MissingField, PassableStep } from '~/data/profile'

/**
 * Every sentence of the profile wizard and its edit mode, German and "du"
 * (docs/DESIGN.md §9). The refusals of the database are not here: they live in
 * app/data/profile.ts next to the calls that raise them. What is here are the
 * screens' own words, including the few checks the wizard makes before it
 * sends anything (a step left empty).
 */
export const wizardCopy = {
  progress: (step: number, total: number) => `Schritt ${step} von ${total}`,
  back: 'Zurück',
  next: 'Weiter',
  /** The last step's button: it completes the profile instead of moving on. */
  finish: 'Fertig',
  skip: 'Überspringen',
  save: 'Speichern',
  loadFailed: 'Dein Profil konnte nicht geladen werden.',
  retry: 'Noch einmal versuchen',

  /** The background saving (the wizard never waits on the network, except to finish). */
  saving: {
    offline: 'Wird gespeichert, sobald du wieder online bist.',
    finishing: 'Einen Moment, dein Profil wird fertig …',
    refusedGo: (title: string) => `Zu „${title}“`,
  },

  steps: {
    about: {
      title: 'Über dich',
      lead: 'Nur das Nötigste: wie du heißt, wann du geboren bist und wo du wohnst.',
    },
    photo: {
      title: 'Dein Foto',
      lead: 'Ein Foto macht es leichter, dich auf der Karte wiederzuerkennen. Du kannst es jederzeit ändern.',
    },
    'weekends-genre': {
      title: 'Volumes und Genres',
      lead: 'Wo wir uns begegnet sind, und was du am liebsten liest.',
    },
    top: {
      title: 'Deine Lieblingsbücher',
      lead: 'Die Bücher, die du allen in die Hand drücken würdest. Drei brauchst du, bis zu zehn passen hinein.',
    },
    hate: {
      title: 'Nicht meins',
      lead: 'Bis zu zehn Bücher, mit denen du nichts anfangen konntest. Das darf auch leer bleiben.',
    },
    bio: {
      title: 'Über mich',
      lead: 'Ein paar Sätze, die die anderen über dich lesen. Wie du liest, was dich gerade beschäftigt.',
    },
    more: {
      title: 'Mehr über dich',
      lead: 'Alles freiwillig. Was du hier erzählst, macht es leichter, ins Gespräch zu kommen.',
    },
  } satisfies Record<PassableStep, { title: string; lead: string }>,

  about: {
    nameLabel: 'Name',
    namePlaceholder: 'Vor- und Nachname',
    nameMissing: 'Bitte gib deinen Namen ein.',
    birthDateLabel: 'Geburtstag',
    birthDateMissing: 'Bitte gib dein Geburtsdatum ein.',
    birthDateShape: 'Bitte gib dein Geburtsdatum vollständig an.',
    age: (age: number) => `Damit bist du ${age}.`,
    /** Under the field, always: who sees what of it (SPEC.md §4.2, field 2). */
    birthDateNote: 'Die anderen sehen dein Alter und deinen Geburtstag, das Jahr nur die Orga.',
    cityLabel: 'Wohnort',
    cityPlaceholder: 'Stadt oder Ort suchen',
    cityMissing: 'Bitte wähle deinen Ort aus der Liste.',
    cityHint: 'Wir speichern nur den Ort und setzen deinen Punkt auf der Karte ein Stück daneben.',
    cityNone: 'Kein Ort in Deutschland gefunden.',
    citySearching: 'Suche …',
    cityPicked: (name: string) => `${name} ausgewählt`,
    cityChange: 'Ändern',
    /** Under the results: who answered (both ask for it). */
    attribution: 'Ortssuche:',
  },

  photo: {
    choose: 'Foto wählen',
    change: 'Anderes Foto',
    remove: 'Foto entfernen',
    initialsNote:
      'Bis dahin stehen deine Initialen für dich. Das reicht auch, wenn du lieber ohne Bild dabei bist.',
    pendingNoteEdit: 'So sehen dich die anderen. Mit „Speichern“ wird es übernommen.',
    savingNote: 'So sehen dich die anderen.',
    uploading: 'Dein Foto wird gespeichert …',
    uploadWaiting: 'Dein Foto wird gespeichert, sobald du wieder online bist.',
    uploaded: 'Dein Foto ist gespeichert.',
    removedNote: 'Dein Foto wird entfernt. Dann stehen deine Initialen für dich.',
    unreadable: 'Dieses Bild können wir nicht öffnen. Bitte wähle ein anderes.',
    avatarLabel: (name: string) => `Profilbild von ${name}`,
    crop: {
      title: 'Ausschnitt wählen',
      hint: 'Verschieben und zoomen, bis es passt.',
      zoom: 'Zoom',
      cancel: 'Abbrechen',
      confirm: 'Übernehmen',
      area: 'Bildausschnitt. Mit einem Finger verschieben, mit zwei zoomen.',
    },
  },

  weekendsGenre: {
    weekendsLabel: 'Deine Volumes',
    /** Under her weekends (read-only): where they came from. */
    weekendsSource: 'Über deinen Einladungscode. Fehlt eins, trägt die Orga es nach.',
    /** No weekend yet (she joined with a code of the Orga's): in the wizard … */
    weekendsNone:
      'Noch kein Volume. Später kannst du im Profil den Code deines Volumes einlösen, oder die Orga trägt es für dich ein.',
    /** … and when editing: the field to redeem one is on Profil bearbeiten. */
    weekendsNoneEdit: 'Noch kein Volume. Den Code deines Volumes löst du unter „Profil bearbeiten“ ein.',
    /** The host is at every Volume: instead of her Volumes. */
    weekendsHost: 'Als Gastgeberin bist du bei allen Volumes dabei.',
    genreLabel: 'Lieblingsgenres',
    genreHint: 'Bis zu drei',
    genreLimit: 'Höchstens drei Genres.',
    genreMissing: 'Bitte wähle mindestens ein Genre aus.',
    otherLabel: 'Dein Genre',
    otherPlaceholder: 'z. B. Graphic Novels',
  },

  books: {
    topLabel: 'Lieblingsbücher',
    hateLabel: 'Nicht meins',
    title: 'Titel',
    titleLabel: (index: number) => `Buch ${index}, Titel`,
    /** The author of a picked book, as the place names it. */
    by: (author: string) => `von ${author}`,
    /** The Lieblingsbücher still short of three (wizard and Bearbeiten refuse to go on): `missing` is how many. */
    topMissing: (missing: number) =>
      missing >= 3
        ? 'Trag mindestens drei Lieblingsbücher ein.'
        : missing === 2
          ? 'Trag noch zwei Lieblingsbücher ein.'
          : 'Trag noch ein Lieblingsbuch ein.',
    /** Under the Lieblingsbücher while there are fewer than three. */
    topNeed: (missing: number) => (missing === 1 ? 'Noch 1 Lieblingsbuch' : `Noch ${missing} Lieblingsbücher`),
    /** How many of the ten places are filled, at the end of a list. */
    count: (count: number, max: number) => `${count} von ${max}`,
    /** The way to one more book, after the last (the list has room for ten). */
    add: 'Buch hinzufügen',
    /** In its place once ten books stand in the list. */
    full: 'Zehn Bücher sind genug, mehr passen nicht in diese Liste.',
    /** The book search, a palette over the page (BookSearchPalette.vue). */
    /** A filled book's way out of the list (the ✕ in its box). */
    remove: (index: number) => `Buch ${index} entfernen`,
    /** The book search: Libellus' palette over the page (BookSearchPalette.vue). */
    search: {
      /** The palette's name for assistive tech. */
      dialog: (index: number) => `Buch ${index} suchen`,
      placeholder: 'Titel suchen',
      cancel: 'Abbrechen',
      clear: 'Eingabe löschen',
      /** Before two characters are typed. */
      empty: 'Tippe einen Titel, wir suchen das Buch dazu.',
      /** The way to take what she typed as it is, next to the query. */
      typed: (title: string) => `„${title}“ so eintragen`,
      /** At the far end of the results. */
      hint: 'Nichts dabei? Dann trag den Titel einfach so ein.',
      label: 'Vorschläge',
      searching: 'Suche passende Bücher …',
      none: 'Nichts gefunden. Du kannst den Titel einfach so eintragen.',
      found: (count: number) => (count === 1 ? '1 Vorschlag' : `${count} Vorschläge`),
      /** One suggestion as a screen reader reads it. */
      option: (title: string, author: string, year: number | null) =>
        [title, author && `von ${author}`, year && String(year)].filter(Boolean).join(', '),
    },
  },

  /** Lieblings-Serien & Filme (ScreenRowsInput.vue): the book list's words, with TMDB behind the search. */
  screens: {
    title: 'Serie oder Film',
    titleLabel: (index: number) => `Serie oder Film ${index}, Titel`,
    /** What an entry is, in the search rows and for a screen reader. */
    kind: { movie: 'Film', tv: 'Serie' },
    /** Under the list while one or two are in it: how many are still missing of the three. */
    need: (missing: number) => (missing === 1 ? 'Noch 1 Titel bis drei' : `Noch ${missing} Titel bis drei`),
    count: (count: number, max: number) => `${count} von ${max}`,
    add: 'Serie oder Film hinzufügen',
    full: 'Zehn Titel sind genug, mehr passen nicht in diese Liste.',
    remove: (index: number) => `Serie oder Film ${index} entfernen`,
    /** The search: Libellus' palette over the page (ScreenSearchPalette.vue). */
    search: {
      dialog: (index: number) => `Serie oder Film ${index} suchen`,
      placeholder: 'Titel suchen',
      cancel: 'Abbrechen',
      clear: 'Eingabe löschen',
      empty: 'Tippe einen Titel, wir suchen die Serie oder den Film dazu.',
      typed: (title: string) => `„${title}“ so eintragen`,
      hint: 'Nichts dabei? Dann trag den Titel einfach so ein.',
      label: 'Vorschläge',
      none: 'Nichts gefunden. Du kannst den Titel einfach so eintragen.',
      found: (count: number) => (count === 1 ? '1 Vorschlag' : `${count} Vorschläge`),
      /** One suggestion as a screen reader reads it. */
      option: (title: string, kind: 'movie' | 'tv', year: number | null) =>
        [title, kind === 'movie' ? 'Film' : 'Serie', year && String(year)].filter(Boolean).join(', '),
    },
  },

  bio: {
    label: 'Über mich',
    placeholder: 'Ich lese am liebsten …',
    counter: (used: number, max: number) => `${used}/${max}`,
    missingIntro: 'Bevor die Karte aufgeht, fehlt noch etwas:',
  },

  /** Where each missing piece is filled in, for the links under a refused completion. */
  missingLinks: {
    name: 'Name ergänzen',
    birth_date: 'Geburtsdatum ergänzen',
    city: 'Wohnort ergänzen',
    genres: 'Genres wählen',
    genre_other: 'Genre beschreiben',
    top_books: 'Lieblingsbücher eintragen',
  } satisfies Record<MissingField, string>,

  /** The top of every step: her profile as it grows (WizardPreview). */
  preview: {
    label: 'So sehen dich die anderen',
  },

  done: {
    title: 'Dein Profil steht',
    /** Over her profile on the last screen. */
    seen: 'So sehen dich die anderen.',
    lead: 'Die Karte ist jetzt für dich offen. Du siehst, wer sonst bei deinen Volumes dabei war, und kannst die Ersten anschreiben.',
    toMap: 'Zur Karte',
  },
}
