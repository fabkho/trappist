import { describe, expect, it } from 'vitest'
import { DELETED_MEMBER_NAME, toMessage, translateChatError } from '@/data/chat'
import { GROUP_ERROR_KEYS } from '@/data/groupErrors'
import { firstName, toGroupInfo, toGroupRow, unreadCapped, GROUP_UNREAD_CAP, type GroupInboxRow, type GroupInfoRow } from '@/data/groups'
import { byLatestMessage, groupPreview, messagePreview } from '@/data/inbox'
import { toRealtimeEvent } from '@/data/realtime'
import { systemLine } from '@/copy/groups'

/**
 * What the client makes of a group's rows (docs/plans/groups.md, G3): the mappers for `group_info` and the inbox row, the
 * words of a group's list row and of its system lines („Du“, „dich“, „Gelöschtes Mitglied“), the order with groups in the
 * list and the live events. Plain Node, no stack: the database's side is pgTAP's (`chat_groups_test.sql`,
 * `chat_groups_inbox_test.sql`) and `chat-groups.test.ts` here reads it for real.
 */

const urls = { avatar: (path: string) => `https://a.test/${path}`, cover: (path: string) => `https://c.test/${path}` }
const ME = '00000000-0000-0000-0000-00000000000a'
const MIRA = '00000000-0000-0000-0000-00000000000b'
const LENA = '00000000-0000-0000-0000-00000000000c'

const infoRow: GroupInfoRow = {
  conversation_id: 'g1',
  title: 'Krimi-Runde',
  photo_path: null,
  book: { title: 'Effi Briest', author: 'Theodor Fontane', cover: 'books/0123456789abcdef0123456789abcdef.jpg', isbn: null },
  source_post_id: 'p1',
  history: 'all',
  entry_closed: false,
  created_at: '2027-05-03T10:00:00+00:00',
  role: 'admin',
  muted_until: null,
  can_manage: true,
  member_count: 2,
  members: [
    { id: ME, name: 'Ida Beispiel', avatar_path: null, updated_at: '2027-05-03T10:00:00+00:00', role: 'admin', joined_at: '2027-05-03T10:00:00+00:00' },
    { id: MIRA, name: 'Mira Schmidt', avatar_path: 'mira/avatar-1.jpg', updated_at: '2027-05-03T10:00:00+00:00', role: 'member', joined_at: '2027-05-03T10:01:00+00:00' },
  ],
}

describe('group_info as the app\'s GroupInfo', () => {
  it('names the group by its title and keeps the roles, the count and her own role', () => {
    const info = toGroupInfo(infoRow, urls)
    expect(info).toMatchObject({ kind: 'group', conversationId: 'g1', name: 'Krimi-Runde', role: 'admin', canManage: true, memberCount: 2, history: 'all' })
    expect(info.members.map((m) => [m.name, m.role])).toEqual([['Ida Beispiel', 'admin'], ['Mira Schmidt', 'member']])
  })

  it('turns paths into URLs: the members\' faces, the call\'s book cover', () => {
    const info = toGroupInfo(infoRow, urls)
    expect(info.members[1]!.avatarUrl).toBe('https://a.test/mira/avatar-1.jpg')
    expect(info.members[0]!.avatarUrl).toBeNull()
    expect(info.book).toEqual({ title: 'Effi Briest', author: 'Theodor Fontane', cover: 'https://c.test/books/0123456789abcdef0123456789abcdef.jpg', isbn: null })
  })

  it('maps the former members (D8): name, face and why she went', () => {
    const info = toGroupInfo(
      {
        ...infoRow,
        former_members: [
          { id: LENA, name: 'Lena Brandt', avatar_path: 'lena/a.jpg', updated_at: '2027-05-03T10:00:00+00:00', left_reason: 'removed' },
          { id: MIRA, name: 'Mira Schmidt', avatar_path: null, updated_at: '2027-05-03T10:00:00+00:00', left_reason: 'left' },
        ],
      },
      urls,
    )
    expect(info.formerMembers).toEqual([
      { id: LENA, name: 'Lena Brandt', avatarUrl: 'https://a.test/lena/a.jpg', leftReason: 'removed' },
      { id: MIRA, name: 'Mira Schmidt', avatarUrl: null, leftReason: 'left' },
    ])
    expect(toGroupInfo(infoRow, urls).formerMembers).toEqual([])
  })

  it('has no book for a group made by hand, and no picture before the picture package', () => {
    const info = toGroupInfo({ ...infoRow, book: null }, urls)
    expect(info.book).toBeNull()
    expect(info.photoUrl).toBeNull()
  })
  it('reads the D5 fields (visibility, description, notify) and keeps the safe defaults for an older payload', () => {
    // An older payload (or a private group's row) carries no visibility, description or notify.
    const old = toGroupInfo({ ...infoRow, visibility: undefined, description: undefined, notify: undefined }, urls)
    expect(old).toMatchObject({ visibility: 'private', description: null, notify: true })
    const plain = toGroupInfo(infoRow, urls)
    expect(plain).toMatchObject({ visibility: 'private', description: null, notify: true })

    const community = toGroupInfo({ ...infoRow, visibility: 'public', description: 'Bücher zusammen lesen.', notify: false }, urls)
    expect(community).toMatchObject({ visibility: 'public', description: 'Bücher zusammen lesen.', notify: false })

    // Only the exact word counts as public; anything else is a private group.
    expect(toGroupInfo({ ...infoRow, visibility: 'PUBLIC' as never }, urls).visibility).toBe('private')
    expect(toGroupInfo({ ...infoRow, visibility: 'shared' as never }, urls).visibility).toBe('private')
    expect(toGroupInfo({ ...infoRow, notify: null }, urls).notify).toBe(true)
  })
})

const groupRow: GroupInboxRow = {
  kind: 'group',
  conversation_id: 'g1',
  title: 'Krimi-Runde',
  photo_path: null,
  book_cover: null,
  faces: [
    { id: MIRA, name: 'Mira Schmidt', avatar_path: null, updated_at: '2027-05-03T10:00:00+00:00' },
    { id: LENA, name: 'Lena Brandt', avatar_path: 'lena/a.jpg', updated_at: '2027-05-03T10:00:00+00:00' },
  ],
  member_count: 3,
  last_message_at: '2027-05-03T11:00:00+00:00',
  last_kind: 'text',
  last_body: 'Wer hat den Täter erraten?',
  last_at: '2027-05-03T11:00:00+00:00',
  last_mine: false,
  last_sender_id: MIRA,
  last_sender_name: 'Mira',
  last_actor_id: null,
  last_actor_name: null,
  last_subject_id: null,
  last_subject_name: null,
  unread: 3,
  muted: false,
}

describe('a group row of inbox()', () => {
  it('maps the faces, the count, the mute and the last line\'s people', () => {
    const row = toGroupRow(groupRow, urls)
    expect(row).toMatchObject({ conversationId: 'g1', title: 'Krimi-Runde', memberCount: 3, unread: 3, muted: false, bookCover: null })
    expect(row.faces).toEqual([
      { id: MIRA, name: 'Mira Schmidt', avatarUrl: null },
      { id: LENA, name: 'Lena Brandt', avatarUrl: 'https://a.test/lena/a.jpg' },
    ])
    expect(row.last).toMatchObject({ kind: 'text', senderId: MIRA, senderName: 'Mira', mine: false })
  })

  it('carries a call\'s book cover as a URL, and no last line for a group nobody wrote in', () => {
    const row = toGroupRow({ ...groupRow, book_cover: 'books/0123456789abcdef0123456789abcdef.jpg', last_kind: null, last_at: null }, urls)
    expect(row.bookCover).toBe('https://c.test/books/0123456789abcdef0123456789abcdef.jpg')
    expect(row.last).toBeNull()
  })

  it('reads the database\'s cap as „100 or more“', () => {
    expect(GROUP_UNREAD_CAP).toBe(100)
    expect(unreadCapped(99)).toBe(false)
    expect(unreadCapped(100)).toBe(true)
    expect(unreadCapped(0)).toBe(false)
  })
})

describe('the preview of a group\'s last line', () => {
  const last = (over: Partial<NonNullable<ReturnType<typeof toGroupRow>['last']>> = {}) => ({ ...toGroupRow(groupRow, urls).last!, ...over })

  it('puts the sender\'s first name before somebody else\'s line', () => {
    expect(groupPreview(last(), ME)).toBe('Mira: Wer hat den Täter erraten?')
  })

  it('leaves hers alone (the list adds „Du: “ as in a 1:1)', () => {
    expect(groupPreview(last({ mine: true, senderId: ME, senderName: 'Ida' }), ME)).toBe('Wer hat den Täter erraten?')
  })

  it('words a photo, a GIF and a voice message as in a 1:1, with the name', () => {
    expect(groupPreview(last({ kind: 'media', mediaKind: 'image', body: null }), ME)).toBe('Mira: Foto')
    expect(groupPreview(last({ kind: 'media', mediaKind: 'gif', body: null }), ME)).toBe('Mira: GIF')
    expect(groupPreview(last({ kind: 'media', mediaKind: 'voice', body: null }), ME)).toBe('Mira: Sprachnachricht')
    expect(messagePreview('media', null, 'voice')).toBe('Sprachnachricht')
  })

  it('reads a book card as the 1:1 list does („Lesestand“ …), after the sender\'s name', () => {
    const book = { status: 'reading', title: 'Middlemarch', author: 'George Eliot', cover: null, isbn: null, progressPage: 120, pageCount: 380 }
    const row = toGroupRow({ ...groupRow, last_kind: 'book', last_body: null, last_book: book as never }, urls)
    expect(row.last?.book?.title).toBe('Middlemarch')
    expect(groupPreview(row.last!, ME)).toBe('Mira: Lesestand: Middlemarch')
    expect(groupPreview({ ...row.last!, mine: true }, ME)).toBe('Lesestand: Middlemarch')
  })

  it('signs a member who has gone „Gelöschtes Mitglied“', () => {
    expect(groupPreview(last({ senderId: null, senderName: null }), ME)).toBe(`${DELETED_MEMBER_NAME}: Wer hat den Täter erraten?`)
  })

  it('words a system line from its people, „dich“ for herself', () => {
    const line = (body: string, over = {}) => last({ kind: 'system', body, mine: false, senderId: null, senderName: null, ...over })
    expect(groupPreview(line('group_added', { actorId: MIRA, actorName: 'Mira', subjectId: ME, subjectName: 'Ida' }), ME)).toBe('Mira hat dich hinzugefügt.')
    expect(groupPreview(line('group_added', { actorId: MIRA, actorName: 'Mira', subjectId: LENA, subjectName: 'Lena' }), ME)).toBe('Mira hat Lena hinzugefügt.')
    expect(groupPreview(line('group_left', { actorId: LENA, actorName: 'Lena' }), ME)).toBe('Lena hat die Gruppe verlassen.')
    expect(groupPreview(line('group_admin', { subjectId: LENA, subjectName: 'Lena' }), ME)).toBe('Lena ist jetzt Admin.')
  })

  it('words a public group\'s system line with „Community“ in the inbox preview', () => {
    const line = (body: string) => last({ kind: 'system', body, mine: false, senderId: null, senderName: null, actorId: MIRA, actorName: 'Mira' })
    expect(groupPreview(line('group_created'), ME, 'public')).toBe('Mira hat die Community erstellt.')
    expect(groupPreview(line('group_created'), ME)).toBe('Mira hat die Gruppe erstellt.')
    expect(groupPreview(last({ kind: 'system', body: 'group_joined', mine: false, senderId: null, senderName: null, subjectId: LENA, subjectName: 'Lena' }), ME, 'public')).toBe('Lena ist beigetreten.')
  })
})

describe('the words of a group\'s system lines', () => {
  const mira = { id: MIRA, name: 'Mira' }
  const lena = { id: LENA, name: 'Lena' }
  const ida = { id: ME, name: 'Ida' }
  const gone = { id: null, name: null }

  it('says „Du“ and „dich“ for herself, in the right verb form', () => {
    expect(systemLine('group_created', { actor: ida }, ME)).toBe('Du hast die Gruppe erstellt.')
    expect(systemLine('group_added', { actor: mira, subject: ida }, ME)).toBe('Mira hat dich hinzugefügt.')
    expect(systemLine('group_added', { actor: ida, subject: lena }, ME)).toBe('Du hast Lena hinzugefügt.')
    expect(systemLine('group_removed', { actor: mira, subject: ida }, ME)).toBe('Mira hat dich entfernt.')
    expect(systemLine('group_joined', { subject: ida }, ME)).toBe('Du bist dazugekommen.')
    expect(systemLine('group_left', { actor: ida }, ME)).toBe('Du hast die Gruppe verlassen.')
    expect(systemLine('group_admin', { subject: ida }, ME)).toBe('Du bist jetzt Admin.')
    expect(systemLine('group_admin_removed', { subject: ida }, ME)).toBe('Du bist nicht mehr Admin.')
  })

  it('says another member by her first name', () => {
    expect(systemLine('group_joined', { subject: lena }, ME)).toBe('Lena ist dazugekommen.')
    expect(systemLine('group_removed', { actor: mira, subject: lena }, ME)).toBe('Mira hat Lena entfernt.')
    expect(systemLine('group_renamed', { actor: mira }, ME)).toBe('Mira hat die Gruppe umbenannt.')
    expect(systemLine('group_photo', { actor: mira }, ME)).toBe('Mira hat das Gruppenbild geändert.')
    expect(systemLine('group_admin_removed', { subject: lena }, ME)).toBe('Lena ist nicht mehr Admin.')
  })

  it('says „Gelöschtes Mitglied“ for a member who has gone', () => {
    expect(systemLine('group_added', { actor: gone, subject: lena }, ME)).toBe('Gelöschtes Mitglied hat Lena hinzugefügt.')
    expect(systemLine('group_joined', { subject: gone }, ME)).toBe('Gelöschtes Mitglied ist dazugekommen.')
    expect(systemLine('group_added', { actor: mira, subject: gone }, ME)).toBe('Mira hat Gelöschtes Mitglied hinzugefügt.')
  })

  it('opens a call\'s group with its book, and closes and reopens it for new readers', () => {
    expect(systemLine('call_group_created', { actor: mira }, ME, 'Effi Briest')).toBe('Mira hat einen Gruppenchat für euer nächstes Buch eröffnet: Effi Briest.')
    expect(systemLine('call_group_created', { actor: mira }, ME)).toBe('Mira hat einen Gruppenchat für euer nächstes Buch eröffnet.')
    expect(systemLine('call_gone', {}, ME)).toBe('Der Aufruf im Feed wurde gelöscht. Die Gruppe bleibt.')
    expect(systemLine('call_chat_closed', { actor: mira }, ME)).toBe('Mira hat den Gruppenchat für neue Mitlesende geschlossen.')
    expect(systemLine('call_chat_opened', { actor: mira }, ME)).toBe('Mira hat den Gruppenchat für neue Mitlesende wieder geöffnet.')
  })

  it('says nothing for a key it does not know', () => {
    expect(systemLine('group_from_the_future', { actor: mira }, ME)).toBe('')
  })

  it('takes the first name of a full one', () => {
    expect(firstName('Mira Schmidt')).toBe('Mira')
    expect(firstName('  Lena  ')).toBe('Lena')
    expect(firstName('Ida')).toBe('Ida')
  })

  it('says „Community“ instead of „Gruppe“ for a public group', () => {
    expect(systemLine('group_created', { actor: ida }, ME, null, 'public')).toBe('Du hast die Community erstellt.')
    expect(systemLine('group_added', { actor: mira, subject: lena }, ME, null, 'public')).toBe('Mira hat Lena zur Community hinzugefügt.')
    expect(systemLine('group_joined', { subject: lena }, ME, null, 'public')).toBe('Lena ist beigetreten.')
    expect(systemLine('group_joined', { subject: ida }, ME, null, 'public')).toBe('Du bist beigetreten.')
    expect(systemLine('group_left', { actor: ida }, ME, null, 'public')).toBe('Du hast die Community verlassen.')
    expect(systemLine('group_removed', { actor: mira, subject: lena }, ME, null, 'public')).toBe('Mira hat Lena aus der Community entfernt.')
    expect(systemLine('group_renamed', { actor: mira }, ME, null, 'public')).toBe('Mira hat die Community umbenannt.')
    expect(systemLine('group_photo', { actor: mira }, ME, null, 'public')).toBe('Mira hat das Bild der Community geändert.')
    expect(systemLine('group_admin', { subject: ida }, ME, null, 'public')).toBe('Du bist jetzt Admin.')
    // A private group keeps its words.
    expect(systemLine('group_created', { actor: ida }, ME)).toBe('Du hast die Gruppe erstellt.')
  })
})

describe('the list with groups', () => {
  const row = (name: string, at: string | null) => ({ name, lastMessage: at ? { at } : null })

  it('orders a group among the 1:1 rows by its last line, newest first', () => {
    const rows = [row('Berit', '2027-05-03T09:00:00Z'), row('Krimi-Runde', '2027-05-03T11:00:00Z'), row('Clara', '2027-05-03T10:00:00Z')]
    expect(rows.sort(byLatestMessage).map((r) => r.name)).toEqual(['Krimi-Runde', 'Clara', 'Berit'])
  })

  it('puts a group nobody wrote in below the others, by title', () => {
    const rows = [row('Zebra-Gruppe', null), row('Berit', '2027-05-03T09:00:00Z'), row('Alpha-Gruppe', null)]
    expect(rows.sort(byLatestMessage).map((r) => r.name)).toEqual(['Berit', 'Alpha-Gruppe', 'Zebra-Gruppe'])
  })
})

describe('what comes in live and what refuses', () => {
  it('knows group.changed', () => {
    expect(toRealtimeEvent('group.changed', { conversation_id: 'g1' })).toEqual({ type: 'group.changed', conversationId: 'g1' })
    expect(toRealtimeEvent('group.changed', {})).toBeNull()
  })

  it('knows group.invitation', () => {
    expect(toRealtimeEvent('group.invitation', { post_id: 'p1', conversation_id: 'g1' })).toEqual({
      type: 'group.invitation',
      postId: 'p1',
      conversationId: 'g1',
    })
    expect(toRealtimeEvent('group.invitation', { conversation_id: 'g1' })).toBeNull()
  })

  it('carries a system line\'s people in message.new', () => {
    const event = toRealtimeEvent('message.new', {
      id: 'm1', conversation_id: 'g1', sender_id: null, kind: 'system', body: 'group_added', client_id: null,
      created_at: '2027-05-03T11:00:00Z', read_at: null, actor_id: MIRA, subject_id: ME,
    })
    expect(event).toMatchObject({ type: 'message.new', message: { kind: 'system', actorId: MIRA, subjectId: ME } })
  })

  it('has actor and subject null on every other message', () => {
    const message = toMessage({ id: 'm1', conversation_id: 'g1', sender_id: MIRA, kind: 'text', body: 'Hallo', client_id: null, created_at: '2027-05-03T11:00:00Z', read_at: null })
    expect(message).toMatchObject({ actorId: null, subjectId: null })
  })

  it('words every key the group functions raise, in German', () => {
    for (const key of GROUP_ERROR_KEYS) {
      expect(translateChatError(`${key}`)).not.toBe('')
      expect(translateChatError(`ERROR: ${key}`)).toMatch(/[a-zäöü]/i)
    }
    expect(translateChatError('group_full')).toBe('Diese Gruppe ist voll.')
    expect(translateChatError('group_members_too_few')).toBe('Wähle mindestens zwei aus.')
    expect(translateChatError('group_not_admin')).toBe('Das dürfen nur Admins.')
    expect(translateChatError('group_unavailable')).toBe('Diese Gruppe gibt es nicht mehr.')
    expect(translateChatError('group_too_many')).toBe('Eine Gruppe hat höchstens 30 Mitglieder.')
    expect(translateChatError('group_rate_limited')).toBe('Du hast heute schon viele Gruppen erstellt. Versuch es morgen wieder.')
    // A 1:1 refusal still reads as it did.
    expect(translateChatError('message_conversation_unavailable')).toBe('Dieses Gespräch ist gerade nicht verfügbar.')
  })
})
