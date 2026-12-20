import { DELETED_MEMBER_NAME } from '../data/chat'

/**
 * The sentences of group chats (docs/plans/groups.md, § UI): the Friends row, the chat's head, the group's info sheet
 * and the system lines. German, "du" (docs/DESIGN.md §9). A refusal's sentence is `translateChatError`'s (data/groupErrors.ts).
 * The system lines are worded from ids, never stored as text: `systemLine` knows „Du“ / „dich“ for herself and
 * „Gelöschtes Mitglied“ for a member who has gone.
 */

/** A person in a system line: the id the database named (null: nobody, or a member who has gone) and her first name. */
export type Person = { id: string | null; name: string | null }

export const groups = {
  /** The Friends row. */
  row: {
    /** The link's name: „Gruppe Krimi-Runde, 3 ungelesen“. */
    open: (title: string, unread: string | null) => `Gruppe ${title}${unread ? `, ${unread}` : ''}`,
    /** The count in that name and nowhere else on screen: „99+“ stands for the database's cap (100 or more). */
    unread: (count: number, capped: boolean) => (capped ? '99+ ungelesen' : `${count} ungelesen`),
    /** The row's face button, which opens the group's info. */
    openInfo: (title: string) => `Gruppeninfo zu ${title} öffnen`,
    muted: 'stumm',
  },

  /** The chat's head and top bar. */
  head: {
    /** The page's title in the browser and for a screen reader. */
    title: (name: string | null, visibility: 'private' | 'public' = 'private') =>
      visibility === 'public' ? `Community ${name ?? ''}`.trim() : name ? `Gruppenchat ${name}` : 'Gruppenchat',
    /** The mono line: „Gruppe · 4 Mitglieder“ / „Buddy-Read · 6 Mitglieder“. */
    meta: (members: number, buddy: boolean, visibility: 'private' | 'public' = 'private') =>
      `${visibility === 'public' ? 'Community' : buddy ? 'Buddy-Read' : 'Gruppe'} · ${members === 1 ? '1 Mitglied' : `${members} Mitglieder`}`,
    info: 'Gruppeninfo',
    /** The member who left while the chat is open: the composer's place. */
    left: 'Du bist nicht mehr in dieser Gruppe.',
  },

  /** The thread: a name over a run for the screen reader that has none drawn, and the face. */
  thread: {
    /** Over a face that opens nothing (decoration): never read. */
    unknownSender: 'Ehemaliges Mitglied',
  },

  /** The group's info sheet. */
  info: {
    title: 'Gruppe',
    members: (count: number) => (count === 1 ? '1 Mitglied' : `${count} Mitglieder`),
    admin: 'Admin',
    you: 'Du',
    book: 'Das Buch der Gruppe',
    leave: 'Gruppe verlassen',
    footnote: 'Nur Admins ändern Name und Bild, fügen Mitglieder hinzu und kümmern sich um die Buddy-Reads.',
    close: 'Schließen',
    leaveAsk: {
      title: 'Gruppe verlassen?',
      text: 'Du siehst die Gruppe danach nicht mehr. Die anderen sehen, dass du gegangen bist.',
      confirm: 'Verlassen',
    },
    /** The mute entry (D12): a row that opens a sheet with four choices. */
    mute: {
      row: 'Benachrichtigungen',
      title: 'Gruppe stumm schalten',
      choices: { hours8: '8 Stunden', week: '1 Woche', always: 'Immer', off: 'Ton an' },
      /** The sheet's name for the group of radio buttons. */
      legend: 'Stumm schalten für',
      note: 'Eine stumme Gruppe schickt keine Benachrichtigung und leuchtet nicht im Punkt bei Freunde. Ungelesenes siehst du weiter in der Liste.',
      close: 'Fertig',
    },
    /** After a member's visible name inside the row that opens her member sheet (read as "Lena Brandt, Profil öffnen"). */
    openHint: ', Profil öffnen',
    /** Admins: the rows under the title. */
    rename: 'Name ändern',
    /** Admins: the picture's row, its two ways and the question over the crop. */
    photo: { tap: 'Gruppenbild ändern', row: 'Gruppenbild', choose: 'Bild wählen', change: 'Bild ändern', remove: 'Bild entfernen', cropTitle: 'Gruppenbild wählen', cropHint: 'Verschieben und zoomen, bis es passt.', set: 'Das Gruppenbild ist geändert.' },
    add: 'Mitglieder hinzufügen',
    /** The ⋯ of a member's row, named for her: „Optionen für Lena“. */
    more: (name: string) => `Optionen für ${name}`,
    makeAdmin: 'Zum Admin machen',
    removeAdmin: 'Als Admin entfernen',
    remove: 'Aus der Gruppe entfernen',
    removeAsk: {
      title: (name: string) => `${name} aus der Gruppe entfernen?`,
      text: 'Sie sieht die Gruppe danach nicht mehr. Alle sehen, dass du sie entfernt hast.',
      confirm: 'Entfernen',
    },
    renameSheet: { title: 'Name ändern', label: 'Name der Gruppe', save: 'Sichern' },
    addSheet: { title: 'Mitglieder hinzufügen', save: 'Hinzufügen', loading: 'Mitglieder werden geladen …', loadFailed: 'Die Mitglieder konnten nicht geladen werden.', retry: 'Erneut laden', none: 'Alle, die du hinzufügen kannst, sind schon in der Gruppe.', full: 'Diese Gruppe ist voll.' },
  },

  /** „Neue Gruppe“ (mock g4, g5; idea B): the entry in Friends and the single create sheet. */
  new: {
    button: 'Neue Gruppe',
    title: 'Neue Gruppe',
    who: {
      heading: 'Wer ist dabei?',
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
      empty: 'Niemand ausgewählt',
      count: (count: number) => `${count} ausgewählt · mind. 2 weitere`,
      directNote: 'Alle, die du wählst, sind sofort in der Gruppe und können sie jederzeit verlassen.',
      minMissing: 'Wähle mindestens 2 weitere Mitglieder aus.',
    },
    /** Names the chosen ones for a screen reader. */
    chosen: 'Ausgewählt',
    name: {
      label: 'Name der Gruppe',
      placeholder: 'z. B. Krimi-Runde',
      create: 'Erstellen',
      counter: (count: number) => `${count} von 60`,
      /** The round slot: optional, a tap opens the picker and the crop. */
      photoChoose: 'Bild wählen',
      photoOptional: 'Optional',
      photoChange: 'Bild ändern',
      photoRemove: 'Bild entfernen',
      cropTitle: 'Gruppenbild wählen',
    },
  },
}

/** A person as a system line says her: „Du“ / „dich“ for herself, her first name, „Gelöschtes Mitglied“ for nobody. */
function who(person: Person, me: string | null, form: 'subject' | 'object'): string {
  if (person.id !== null && person.id === me) return form === 'subject' ? 'Du' : 'dich'
  return person.name?.trim() || DELETED_MEMBER_NAME
}

const isMe = (person: Person, me: string | null) => person.id !== null && person.id === me

/**
 * The sentence for a group's system line (`kind = 'system'`, `body` the key; § System lines), worded from the people the
 * database names. `me` is the signed-in member; `book` the title of a call's group, for the opening line; `visibility`
 * says „Community“ instead of „Gruppe“ for a public group. An unknown key is the empty string (a newer line than this app
 * knows: nothing is shown rather than a key).
 */
export function systemLine(
  key: string,
  people: { actor?: Person; subject?: Person },
  me: string | null,
  book: string | null = null,
  visibility: 'private' | 'public' = 'private',
): string {
  const actor = people.actor ?? { id: null, name: null }
  const subject = people.subject ?? { id: null, name: null }
  const A = who(actor, me, 'subject')
  const S = who(subject, me, 'subject')
  const Sobj = who(subject, me, 'object')
  const hat = isMe(actor, me) ? 'hast' : 'hat'
  const publicGroup = visibility === 'public'
  switch (key) {
    case 'group_created':
      return `${A} ${hat} die ${publicGroup ? 'Community' : 'Gruppe'} erstellt.`
    case 'call_group_created':
      return `${A} ${hat} einen Gruppenchat für euer nächstes Buch eröffnet${book ? `: ${book}` : ''}.`
    case 'group_added':
      return `${A} ${hat} ${Sobj}${publicGroup ? ' zur Community' : ''} hinzugefügt.`
    case 'group_joined':
      return publicGroup
        ? `${S} ${isMe(subject, me) ? 'bist' : 'ist'} beigetreten.`
        : `${S} ${isMe(subject, me) ? 'bist' : 'ist'} dazugekommen.`
    case 'group_left':
      return `${A} ${hat} die ${publicGroup ? 'Community' : 'Gruppe'} verlassen.`
    case 'group_removed':
      return publicGroup ? `${A} ${hat} ${Sobj} aus der Community entfernt.` : `${A} ${hat} ${Sobj} entfernt.`
    case 'group_renamed':
      return `${A} ${hat} die ${publicGroup ? 'Community' : 'Gruppe'} umbenannt.`
    case 'group_photo':
      return publicGroup ? `${A} ${hat} das Bild der Community geändert.` : `${A} ${hat} das Gruppenbild geändert.`
    case 'group_admin':
      return `${S} ${isMe(subject, me) ? 'bist' : 'ist'} jetzt Admin.`
    case 'group_admin_removed':
      return `${S} ${isMe(subject, me) ? 'bist' : 'ist'} nicht mehr Admin.`
    case 'buddy_read_started':
      return `${A} ${hat} einen Buddy-Read gestartet${book ? `: ${book}` : ''}.`
    case 'call_gone':
      return 'Der Aufruf im Feed wurde gelöscht. Die Gruppe bleibt.'
    case 'call_chat_closed':
      return `${A} ${hat} den Gruppenchat für neue Mitlesende geschlossen.`
    case 'call_chat_opened':
      return `${A} ${hat} den Gruppenchat für neue Mitlesende wieder geöffnet.`
    default:
      return ''
  }
}
