import { mailAttempts, type LogAction, type MemberFilter } from '~/data/admin'
import type { OptionKind } from '~/data/options'

const MAIL_PROVIDER = { resend: 'Resend', brevo: 'Brevo' } as const

/** One provider's answer, for the mono line under a mail entry: "Resend 429 daily_quota_exceeded". */
const mailAttemptLine = (a: { provider: 'resend' | 'brevo'; status: number | null; reason: string }) =>
  `${MAIL_PROVIDER[a.provider]} ${a.status ?? '–'} ${a.reason}`

const orgaOptionOne: Record<OptionKind, string> = { genre: 'Genre', drink: 'Drink', hobby: 'Hobby' }

/**
 * The Orga tab's core screens (spec 4.6, #23 entry, #25, #26): the tab, the
 * Übersicht, Mitglieder, Meldungen and the Protokoll. German, "du"
 * (docs/DESIGN.md §9). The database's refusals come worded from the data layer
 * (`translateAdminError`, `translateChatError`), not from here. Geburtstage,
 * Wochenenden and Einladungen have their own module (`copy/orga-content.ts`).
 */

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

/** A Protokoll line's list, from its detail (`kind`): "den Genres" (or, `the`: "die Genres"). */
const optionList = (d: Record<string, unknown>, the: 'den' | 'die' = 'den') =>
  `${the} ${d.kind === 'drink' ? 'Drinks' : d.kind === 'hobby' ? 'Hobbys' : 'Genres'}`

/** A Protokoll line about a post: its first words as they were, from the line's detail ("…: „Wer liest mit?“"). */
const postWords = (d: Record<string, unknown>) =>
  typeof d.excerpt === 'string' && d.excerpt.trim() ? `: „${d.excerpt.trim()}${d.excerpt.length >= 80 ? ' …' : ''}“` : ''

export const orga = {
  tab: 'Orga',
  /** The tab's name while a report is open. */
  tabNews: (tab: string) => `${tab}, offene Meldungen`,
  back: 'Zurück zur Übersicht',
  loadFailed: 'Das konnte nicht geladen werden. Bitte versuch es noch einmal.',
  retry: 'Erneut laden',
  loading: 'Wird geladen',

  overview: {
    title: 'Orga',
    members: 'Mitglieder',
    newCount: (n: number) => `${n} neu`,
    reportsOpen: (n: number) => (n === 1 ? 'offene Meldung' : 'offene Meldungen'),
    newestReport: (when: string) => `neueste ${when}`,
    noReports: 'nichts offen',
    birthdayToday: 'Geburtstag heute',
    noBirthdayToday: 'Heute hat niemand Geburtstag.',
    turning: (age: number, city: string) => (city ? `wird ${age} · ${city}` : `wird ${age}`),
    today: 'Heute',
    turningToday: (age: number) => `Geburtstag, wird ${age}`,
    congratulate: 'Gratulieren',
    congratulateLabel: (name: string) => `${name} gratulieren`,
    thisWeek: 'Diese Woche',
    nobodyThisWeek: 'Keine weiteren in den nächsten sechs Tagen.',
    nextWeekend: 'Nächstes Wochenende',
    noWeekend: 'Gerade ist kein Wochenende geplant.',
    inDays: (n: number) => (n <= 0 ? 'läuft gerade' : n === 1 ? 'morgen' : `in ${n} Tagen`),
    attendees: (n: number) => `${n} dabei`,

    circle: 'Kreis',
    rowMembers: 'Mitglieder',
    rowNew: 'Neu diese Woche',
    /** Under the figure: who they are, "Lena, Sophie und 14 weitere". */
    newNames: (names: string[], rest: number) => (rest > 0 ? `${names.join(', ')} und ${rest} weitere` : names.join(', ')),
    rowIncomplete: 'Profil unvollständig',
    rowBanned: 'Gesperrt',
    rowBirthdays: 'Geburtstage',
    birthdaysWeek: (n: number) => `${n} diese Woche`,

    weekends: 'Wochenenden',
    allWeekends: 'Alle Wochenenden',

    invites: 'Einladungen',
    codes: 'Codes',
    codesActive: (n: number) => `${n} aktiv`,

    /** Groups, communities and buddy reads: only numbers, never a name. */
    groups: 'Gruppen',
    groupsCreated: 'Gruppen angelegt',
    groupsLast30: 'Neu in 30 Tagen',
    buddyReadsStarted: 'Buddy-Reads gestartet',
    buddyReadsFinished: 'Buddy-Reads beendet',
    communities: 'Communities',
    communitiesLast30: 'Communities (30 Tage)',
    communityMembers: 'Mitglieder in Communities',
    groupsHint: 'Bestehende Gruppen, Communities und Buddy-Reads. Gelöschte zählen nicht mit.',

    safety: 'Sicherheit',
    reports: 'Meldungen',
    reportsBadge: (n: number) => plural(n, 'offene Meldung', 'offene Meldungen'),
    log: 'Protokoll',
    lastLog: (who: string, when: string) => `Zuletzt: ${who}, ${when}`,
    emptyLog: 'Noch nichts eingetragen',
    /** Under Sicherheit, only on a day the sign-in mail had trouble: how often Brevo took over / nothing could be sent. */
    mail: 'Mail',
    mailToday: (fallback: number, failed: number) =>
      [fallback > 0 ? `Fallback heute ${fallback}×` : '', failed > 0 ? `heute ${failed}× nicht gesendet` : ''].filter(Boolean).join(' · '),
  },

  members: {
    title: 'Mitglieder',
    search: 'Suchen',
    searchLabel: 'Mitglieder suchen nach Name, E-Mail oder Stadt',
    filtersLabel: 'Auswahl',
    filters: {
      all: 'Alle',
      incomplete: 'Unvollständig',
      admin: 'Orga',
      banned: 'Gesperrt',
      alone: 'Ohne Verbindung',
      single: 'Nur eine',
    } satisfies Record<MemberFilter, string>,
    /** The second row under the segments: who is connected with whom (variant a of docs/parity.md, "Mitglieder"). */
    connFilter: { label: 'Verbindungen', all: 'Alle' },
    /** The eyebrow over the title in the connection views. */
    connEyebrow: { alone: (n: number) => `${n} ohne Verbindung`, single: (n: number) => `${n} mit einer Verbindung` },
    connCaption: 'Zählt nur angenommene Verbindungen. Offene Anfragen zählen nicht.',
    connCount: (n: number) => plural(n, 'Verbindung', 'Verbindungen'),
    newThisWeek: 'Neu diese Woche',
    hits: 'Treffer',
    count: (n: number) => plural(n, 'Mitglied', 'Mitglieder'),
    /** The eyebrow over the title while all are shown. */
    inCircle: (n: number) => `${n} im Kreis`,
    empty: {
      all: 'Noch keine Mitglieder.',
      incomplete: 'Alle haben ihr Profil fertig.',
      admin: 'Niemand aus der Orga gefunden.',
      banned: 'Niemand ist gesperrt.',
      alone: 'Alle haben mindestens eine Verbindung.',
      single: 'Niemand hat genau eine Verbindung.',
      search: (q: string) => `Niemand passt zu „${q}“.`,
      neu: 'Diese Woche ist niemand dazugekommen.',
    },
    noName: 'Noch ohne Namen',
    badges: {
      host: 'Gastgeberin',
      admin: 'Orga',
      banned: 'gesperrt',
      incomplete: 'unvollständig',
      /** An admin who hid her profile from members (Einstellungen). */
      hidden: 'verborgen',
    },
  },

  member: {
    title: 'Mitglied',
    back: 'Zurück zu den Mitgliedern',
    contact: 'Kontakt',
    write: 'Nachricht schreiben',
    congratulate: 'Zum Geburtstag gratulieren',
    /** The two quiet pills under her head. */
    writeShort: 'Nachricht',
    congratulateShort: 'Gratulieren',
    account: 'Konto',
    email: 'E-Mail',
    joined: 'Mitglied seit',
    invite: 'Einladung',
    noInvite: 'ohne Code',
    birthday: 'Geburtstag',
    noBirthday: 'fehlt',
    role: 'Rolle',
    roles: { member: 'Mitglied', admin: 'Orga', host: 'Orga · Gastgeberin' },
    reports: 'Meldungen über sie',
    reportsValue: (all: number, open: number) => (all === 0 ? 'keine' : open > 0 ? `${all}, ${open} offen` : String(all)),
    privateNote: 'Geburtstag und E-Mail sieht nur die Orga.',
    profile: 'Profil',
    incomplete: 'Profil unvollständig',
    missing: (parts: string[]) => `Es fehlen noch: ${parts.join(', ')}.`,
    missingKeys: {
      name: 'Name',
      birth_date: 'Geburtsdatum',
      city: 'Wohnort',
      genres: 'Lieblingsgenres',
      genre_other: 'das eigene Genre',
      top_books: 'Lieblingsbücher',
    } as Record<string, string>,
    emptyProfile: 'Sie hat noch nichts von ihrem Profil ausgefüllt.',

    /** Who she is connected with (accepted ones only), for the Orga: never a message. */
    connections: {
      heading: 'Verbunden mit',
      none: 'Noch keine Verbindung.',
      note: 'Nur für die Orga sichtbar. Nachrichten siehst du nie.',
      /** „seit 12. Okt.“ (the year only when it is not this one) and what the shared weekends say. */
      line: (since: string, weekends: string) => (weekends ? `seit ${since} · ${weekends}` : `seit ${since}`),
      shared: (weekends: string) => `${weekends} gemeinsam`,
      cross: (mine: string, theirs: string) => `${mine} × ${theirs}`,
    },

    /** Her weekends: from her invite code(s), and what the Orga adds or removes here. */
    weekends: {
      heading: 'Wochenenden',
      note: 'Kommen über ihren Einladungscode. Was du hier änderst, steht im Protokoll.',
      none: 'Noch bei keinem Wochenende',
      host: 'Bei allen Wochenenden dabei, als Gastgeberin',
      retired: 'beendet',
      remove: 'Entfernen',
      removeLabel: (title: string) => `„${title}“ entfernen`,
      add: 'Wochenende hinzufügen',
      pick: 'Welches Wochenende?',
      cancel: 'Abbrechen',
      addLabel: (title: string) => `„${title}“ hinzufügen`,
      allAdded: 'Sie ist schon bei allen Wochenenden eingetragen.',
    },

    ban: {
      heading: 'Sperre',
      since: 'Gesperrt seit',
      by: 'Von',
      reason: 'Grund',
      lift: 'Sperre aufheben',
      lifting: 'Sperre wird aufgehoben',
      note: (email: string) => `Mit ${email} kann sich niemand neu anmelden, solange die Sperre gilt.`,
      action: (first: string) => `${first} sperren`,
      hint: 'Sperrt das Konto und die E-Mail-Adresse. Lässt sich jederzeit aufheben.',
    },
  },

  /** The question before a ban (member detail and report detail). */
  banSheet: {
    title: (first: string) => `${first} sperren?`,
    account: (first: string) =>
      `Ihr Konto wird gesperrt: ${first} kann sich nicht mehr anmelden und verschwindet von der Karte und aus den Friends der anderen. Ihre Daten bleiben erhalten.`,
    email: 'Ihre Adresse',
    emailBlocked: 'wird für neue Anmeldungen blockiert.',
    reversible: 'Du kannst die Sperre jederzeit aufheben.',
    reasonLabel: 'Grund (freiwillig)',
    reasonHint: 'Nur die Orga sieht ihn. Höchstens 500 Zeichen.',
    cancel: 'Abbrechen',
    confirm: 'Sperren',
  },

  reports: {
    title: 'Meldungen',
    segmentsLabel: 'Meldungen anzeigen',
    open: 'Offen',
    resolved: 'Erledigt',
    about: (name: string) => `Meldungen über ${name}`,
    showAll: 'Alle Meldungen zeigen',
    anonymous: 'anonym',
    from: (reporter: string) => `von ${reporter}`,
    resolvedBy: (who: string, when: string) => `Erledigt von ${who}, ${when}`,
    privacy: 'Den Chat dahinter kann niemand lesen, auch die Orga nicht. Bei einer Gruppennachricht steht nur diese eine hier.',
    /** The row's first words for a report about one message of a group (D7): no group, no book. */
    message: 'Nachricht aus einem Gruppenchat',
    emptyOpen: { title: 'Nichts offen', text: 'Wenn ein Mitglied jemanden meldet, steht es hier.' },
    emptyResolved: { title: 'Noch nichts erledigt', text: 'Erledigte Meldungen bleiben hier stehen, mit Namen und Datum.' },
  },

  report: {
    title: 'Meldung',
    back: 'Zurück zu den Meldungen',
    viewProfile: 'Profil ansehen',
    reportsAbout: (n: number, first: string) => (n <= 1 ? `Erste Meldung über ${first}` : `${n} Meldungen über ${first}`),
    result: 'Ergebnis',
    resolvedLine: (who: string, when: string) => `von ${who} · ${when}`,
    bannedNow: (first: string) => `${first} ist gesperrt. Ihre Daten bleiben erhalten.`,
    /** The mono line over the reason, which is the title. */
    eyebrow: (resolved: boolean) => `Meldung · ${resolved ? 'erledigt' : 'offen'}`,
    where: 'Wo',
    reporter: 'Gemeldet von',
    reporterGone: 'anonym',
    reporterGoneNote: 'Die Melderin hat ihr Konto gelöscht.',
    at: 'Zeitpunkt',
    note: 'Notiz',
    noNote: 'Ohne Notiz.',
    fromChat: 'Aus einem Chat gemeldet',
    fromProfile: 'Über das Profil gemeldet',
    privacy: 'Der Chat bleibt privat. Niemand kann ihn öffnen, auch die Orga nicht.',
    privacyProfile: 'Die Orga sieht nur den Grund und die Notiz.',
    /** A report about one message of a group (D7): the excerpt and nothing else of the group. */
    message: {
      title: 'Nachricht aus einem Gruppenchat',
      fromMessage: 'Gruppennachricht gemeldet',
      /** A comment from a buddy read's chapter: the chapter's number at most, never the book. */
      titleBuddyRead: 'Kommentar aus einem Buddy-Read',
      fromBuddyRead: 'Kommentar im Buddy-Read gemeldet',
      privacy: 'Die Orga sieht nur diese eine Nachricht, den Grund und die Notiz. Die Gruppe selbst bleibt zu, auch ihr Name.',
      textThen: 'Text bei der Meldung',
      gone: 'Die Nachricht gibt es nicht mehr. Hier steht, was gemeldet wurde.',
      hidden: 'Ausgeblendet',
      hide: 'Ausblenden',
      unhide: 'Wieder einblenden',
      hideNote: (name: string) =>
        `Alle anderen lesen dann „Von der Orga ausgeblendet.“. Nur ${name} sieht die Nachricht noch, mit diesem Hinweis. Alles steht im Protokoll.`,
    },
    resolve: 'Erledigt',
    resolveHint: 'Wird mit deinem Namen und dem Datum abgelegt.',
    write: (first: string) => `Nachricht an ${first}`,
    ban: (first: string) => `${first} sperren`,
  },

  /** Profil-Auswahl (owner's test round 2): the genres, drinks and hobbies members pick from. */
  options: {
    title: 'Profil-Auswahl',
    lead: 'Was Mitglieder in ihrem Profil antippen können. Die Reihenfolge hier ist die im Profil.',
    kindsLabel: 'Liste',
    kinds: { genre: 'Genres', drink: 'Drinks', hobby: 'Hobbys' } satisfies Record<OptionKind, string>,
    /** One of them, after "Neues …" and "… bearbeiten". */
    one: orgaOptionOne,
    offered: 'Angeboten',
    retired: 'Entfernt',
    retiredNote: 'Bleibt bei denen, die es schon haben, und zählt weiter für Vorschläge. Neu wählen kann es niemand.',
    members: (n: number) => (n === 0 ? 'noch niemand' : plural(n, 'Mitglied', 'Mitglieder')),
    other: 'Andere',
    otherNote: 'mit eigenem Wort · immer am Ende',
    up: (label: string) => `${label} nach oben`,
    down: (label: string) => `${label} nach unten`,
    add: { genre: 'Neues Genre', drink: 'Neuer Drink', hobby: 'Neues Hobby' } satisfies Record<OptionKind, string>,
    addAction: 'Hinzufügen',
    edit: (kind: OptionKind) => `${orgaOptionOne[kind]} bearbeiten`,
    labelField: 'Bezeichnung',
    labelHint: 'So steht es im Profil, auch bei allen, die es schon gewählt haben.',
    save: 'Speichern',
    remove: 'Entfernen',
    restore: 'Wieder anbieten',
    restoreLabel: (label: string) => `${label} wieder anbieten`,
    /** The owner's question when members have it (UiConfirm). */
    confirmTitle: (n: number) => `Wird von ${n === 1 ? '1 Mitglied' : `${n} Mitgliedern`} genutzt. Trotzdem entfernen?`,
    confirmText: (label: string) => `Bei ihnen bleibt „${label}“ im Profil stehen. Neu wählen kann es niemand mehr.`,
    /** On the Übersicht. */
    overviewSection: 'Profile',
    overviewRow: 'Genres, Drinks & Hobbys',
  },

  log: {
    title: 'Protokoll',
    more: 'Ältere laden',
    end: 'Das ist alles.',
    caption: 'Hier steht, was die Orga tut. Was Mitglieder einander schreiben, steht nie darin.',
    empty: { title: 'Noch nichts eingetragen', text: 'Sobald die Orga etwas ändert, steht es hier.' },
    someone: 'Jemand',
    /** What happened, after her name: "Nina hat „Atem der Küste“ bearbeitet". */
    actions: {
      weekend_created: (t: string) => `hat „${t}“ angelegt`,
      weekend_updated: (t: string) => `hat „${t}“ bearbeitet`,
      weekend_retired: (t: string) => `hat „${t}“ ausgeblendet`,
      weekend_restored: (t: string) => `hat „${t}“ wieder eingeblendet`,
      weekend_deleted: (t: string) => `hat „${t}“ gelöscht`,
      invite_created: (t: string) => `hat den Code ${t} erstellt`,
      invite_revoked: (t: string) => `hat den Code ${t} widerrufen`,
      member_banned: (t: string) => `hat ${t} gesperrt`,
      member_unbanned: (t: string) => `hat die Sperre von ${t} aufgehoben`,
      report_resolved: (t: string) => `hat eine Meldung über ${t} als erledigt markiert`,
      // About herself: the target is her own name.
      profile_hidden: () => 'hat sich für Mitglieder ausgeblendet',
      profile_shown: () => 'ist für Mitglieder wieder sichtbar',
      // The weekend's title as it was, from the line's detail.
      member_weekend_added: (t: string, d: Record<string, unknown>) =>
        `hat ${t} zu „${typeof d.weekend_title === 'string' ? d.weekend_title : 'einem Wochenende'}“ hinzugefügt`,
      member_weekend_removed: (t: string, d: Record<string, unknown>) =>
        `hat ${t} aus „${typeof d.weekend_title === 'string' ? d.weekend_title : 'einem Wochenende'}“ entfernt`,
      // Profil-Auswahl: the option's label as it was; the list from the detail's kind.
      option_added: (t: string, d: Record<string, unknown>) => `hat „${t}“ zu ${optionList(d)} hinzugefügt`,
      option_renamed: (t: string, d: Record<string, unknown>) =>
        typeof d.from === 'string' ? `hat „${d.from}“ in „${t}“ umbenannt` : `hat „${t}“ umbenannt`,
      options_reordered: (_t: string, d: Record<string, unknown>) => `hat ${optionList(d, 'die')} neu geordnet`,
      option_retired: (t: string, d: Record<string, unknown>) => `hat „${t}“ aus ${optionList(d)} entfernt`,
      option_restored: (t: string, d: Record<string, unknown>) => `hat „${t}“ wieder in ${optionList(d)} aufgenommen`,
      // Feed: the target is the author's name; the first words of the post from the detail.
      post_pinned: (t: string, d: Record<string, unknown>) => `hat einen Beitrag von ${t} angepinnt${postWords(d)}`,
      post_unpinned: (t: string, d: Record<string, unknown>) => `hat einen Beitrag von ${t} gelöst${postWords(d)}`,
      post_hidden: (t: string, d: Record<string, unknown>) => `hat einen Beitrag von ${t} ausgeblendet${postWords(d)}`,
      post_unhidden: (t: string, d: Record<string, unknown>) => `hat einen Beitrag von ${t} wieder eingeblendet${postWords(d)}`,
      post_deleted: (t: string, d: Record<string, unknown>) => `hat einen Beitrag von ${t} gelöscht${postWords(d)}`,
      comment_hidden: (t: string, d: Record<string, unknown>) => `hat einen Kommentar von ${t} ausgeblendet${postWords(d)}`,
      comment_unhidden: (t: string, d: Record<string, unknown>) => `hat einen Kommentar von ${t} wieder eingeblendet${postWords(d)}`,
      comment_deleted: (t: string, d: Record<string, unknown>) => `hat einen Kommentar von ${t} gelöscht${postWords(d)}`,
      // Group chats (D7): the sender's name; never the group's.
      message_hidden: (t: string) => `hat eine Nachricht von ${t} ausgeblendet`,
      message_unhidden: (t: string) => `hat eine Nachricht von ${t} wieder eingeblendet`,
      // The sign-in mail (nobody did it: `orga.log.system` is the name in front). The target is the recipient's account id, never shown.
      mail_fallback: (_t: string, d: Record<string, unknown>) =>
        mailAttempts(d).some((a) => a.provider === 'resend' && a.reason === 'daily_quota_exceeded')
          ? 'ging über Brevo raus: Resend-Limit erreicht'
          : 'ging über Brevo raus: Resend hat nicht gesendet',
      mail_failed: () => 'konnte nicht gesendet werden: weder Resend noch Brevo',
    } satisfies Record<LogAction, (target: string, detail: Record<string, unknown>) => string>,
    reason: (r: string) => `Grund: ${r}`,
    /** Who "did" a line nobody wrote: the sign-in mail's own entries. */
    system: 'Anmelde-Mail',
    /** What each provider answered, under a mail entry: "Resend 429 daily_quota_exceeded · Brevo 201 sent". */
    mailAttempts: (d: Record<string, unknown>) => mailAttempts(d).map(mailAttemptLine).join(' · '),
    unknownTarget: 'ein gelöschtes Mitglied',
  },

  time: {
    today: 'heute',
    yesterday: 'gestern',
    months: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
    monthsShort: ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'],
    weekdays: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
    weekdaysShort: ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'],
  },
}
