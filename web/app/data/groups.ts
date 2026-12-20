import type { SupabaseClient } from '@supabase/supabase-js'
import type {
  ChatAction,
  ChatAdapter,
  ChatRecord,
  GroupAdapter,
  GroupMemberInfo,
  LiveHandlers,
  Result,
  SendJob,
} from '#layers/chat/app/types/adapter'
import { failed, loaded, type Loaded } from './result'
import { avatarPublicUrl, coverPublicUrl, isRetryable } from './profile'
import { createChat, translateChatError, type Message, type MessageKind, type MediaKind } from './chat'
import { GROUP_PHOTO_BUCKET, GROUP_PHOTO_URL_SECONDS, groupFacePath, newGroupPhotoPath } from './groupPhoto'
import { resizeToFace } from './avatarFace'
import { toMessageBook, type MessageBook, type MessageBookRow } from './bookMoment'
import { toPickable, type AddableMemberRow, type Pickable } from './groupManage'

/**
 * Group chats on the client (docs/plans/groups.md): the group's own data (`group_info`, leaving, roles), the inbox row's
 * mappers and the adapter the chat layer (`@fabkho/chat`) is filled by. Framework-free like the rest of `app/data/`.
 * The messages themselves are the chat's (`createChat`: `conversation_messages`, `send_message`, … serve both kinds);
 * what a group adds is here and in `stores/chat.ts`.
 */

// -------------------------------------------------------------------- types

/** A member of a group as the info sheet and the thread's names draw her. */
export type GroupMember = {
  id: string
  name: string
  /** Public URL of her photo, versioned; null → her initials. */
  avatarUrl: string | null
  role: 'admin' | 'member'
  joinedAt: string
}

/**
 * Somebody who left or was removed (D8): her old lines keep her name. Only those the database tells (`former_members`):
 * not a member who deleted her account (the client says „Gelöschtes Mitglied“), not one she has a block with, nor a hidden or
 * banned one.
 */
export type GroupFormerMember = { id: string; name: string; avatarUrl: string | null; leftReason: 'left' | 'removed' }

/** A call's group keeps its book as a snapshot (`chat_groups.book`): the cover is a path in the bucket `covers`. */
export type GroupBook = { title: string; author: string | null; cover: string | null; isbn: string | null }

/**
 * A group, for its chat's head and its info sheet (`group_info`). `name` is the title, so a group and a 1:1 both have
 * one. `members` are the members she may see, herself included (a blocked or hidden member is left out by the database
 * and is not in `memberCount` either).
 */
export type GroupInfo = {
  kind: 'group'
  conversationId: string
  name: string
  /**
   * The group's own picture: the signed URL of its 256 px face. Null without one; a buddy group then shows its book's cover
   * and a group made by hand two members' faces.
   */
  photoUrl: string | null
  /** The picture's path in the bucket (the face is `groupFacePath` of it); null: none. Signed into `photoUrl` by `info`. */
  photoPath: string | null
  book: (Omit<GroupBook, 'cover'> & { cover: string | null }) | null
  /** The call this group came from, when she may read it (the info sheet's „Zum Aufruf“). */
  sourcePostId: string | null
  history: 'all' | 'since_join'
  entryClosed: boolean
  createdAt: string
  role: 'admin' | 'member'
  /** ISO time her mute runs until; 'infinity' (always); null: sound on. */
  mutedUntil: string | null
  canManage: boolean
  memberCount: number
  members: GroupMember[]
  /** Who left or was removed and wrote (or is named) in her window: names and faces for old lines. */
  formerMembers: GroupFormerMember[]
  /** A private group is by invitation (a group made by hand caps at 30); a public one is a community (`chat_groups.visibility`). */
  visibility: 'private' | 'public'
  /** A community's description (1–200 characters in the database); null for a group without one. */
  description: string | null
  /** Whether a message here notifies her (`chat_group_members.notify`): true for private groups as today, off by default in a community. */
  notify: boolean
  /** She is not in it any more (left, or removed): read what the store had, write nothing. Set by the store, never by the database. */
  left?: boolean
}

/** One of the two faces a group's list row draws when it has neither a picture nor a book. */
export type GroupFace = { id: string; name: string; avatarUrl: string | null }

/** What a group's list row shows of the last line: the sender's (and a system line's) first names ride along. */
export type GroupLastMessage = {
  kind: MessageKind
  /** The line without „Mira: “: the text, „Foto“, or the system line's key (worded with the names by `copy/groups.ts`). */
  body: string | null
  mediaKind: MediaKind | null
  /** The card of a last line of kind `book` (G7): the preview reads „Lesestand: Middlemarch, S. 120“. */
  book: MessageBook | null
  at: string
  mine: boolean
  senderId: string | null
  senderName: string | null
  actorId: string | null
  actorName: string | null
  subjectId: string | null
  subjectName: string | null
  /** The Orga hid that message (D7): for everybody but its author the database sent it blank, the preview says why. */
  hidden: boolean
}

/** The group's row in `inbox()`, mapped (the preview is worded by the store, which has the words). */
export type GroupRow = {
  conversationId: string
  title: string
  photoUrl: string | null
  /** The picture's path; the inbox signs the faces of all its groups in one call (`photoUrls`). */
  photoPath: string | null
  /** A call's group: the book's cover, as a URL. */
  bookCover: string | null
  faces: GroupFace[]
  memberCount: number
  lastMessageAt: string
  last: GroupLastMessage | null
  /** Capped by the database at 100 (100 means 100 or more). */
  unread: number
  muted: boolean
}

/** The database counts a group's unread messages up to here; a row showing this many has at least as many. */
export const GROUP_UNREAD_CAP = 100

// ------------------------------------------------------------------- rows

export type GroupInfoRow = {
  conversation_id: string
  title: string
  photo_path: string | null
  book: { title?: string; author?: string | null; cover?: string | null; isbn?: string | null } | null
  source_post_id: string | null
  history: 'all' | 'since_join'
  entry_closed: boolean
  created_at: string
  role: 'admin' | 'member'
  muted_until: string | null
  can_manage: boolean
  member_count: number
  members: Array<{ id: string; name: string; avatar_path: string | null; updated_at: string; role: 'admin' | 'member'; joined_at: string }>
  former_members?: Array<{ id: string; name: string; avatar_path: string | null; updated_at: string; left_reason: 'left' | 'removed' }>
  /** D5's additions; optional, so a payload from before them still maps to the safe defaults. */
  visibility?: 'private' | 'public' | null
  description?: string | null
  notify?: boolean | null
}

/** `group_info`'s answer as the app's `GroupInfo`; `avatar` turns a path into a URL (`avatarPublicUrl`). */
export function toGroupInfo(
  row: GroupInfoRow,
  urls: { avatar: (path: string) => string; cover: (path: string) => string },
): GroupInfo {
  return {
    kind: 'group',
    conversationId: row.conversation_id,
    name: row.title,
    photoUrl: null,
    photoPath: row.photo_path,
    book: row.book
      ? {
          title: row.book.title ?? '',
          author: row.book.author ?? null,
          cover: row.book.cover ? urls.cover(row.book.cover) : null,
          isbn: row.book.isbn ?? null,
        }
      : null,
    sourcePostId: row.source_post_id,
    history: row.history,
    entryClosed: row.entry_closed,
    createdAt: row.created_at,
    role: row.role,
    mutedUntil: row.muted_until,
    canManage: row.can_manage,
    memberCount: row.member_count,
    members: row.members.map((m) => ({
      id: m.id,
      name: m.name,
      avatarUrl: m.avatar_path ? urls.avatar(m.avatar_path) : null,
      role: m.role,
      joinedAt: m.joined_at,
    })),
    formerMembers: (row.former_members ?? []).map((m) => ({
      id: m.id,
      name: m.name,
      avatarUrl: m.avatar_path ? urls.avatar(m.avatar_path) : null,
      leftReason: m.left_reason,
    })),
    // Only the exact word makes a community; anything else (an older payload, a future value) reads as a private group.
    visibility: row.visibility === 'public' ? 'public' : 'private',
    description: row.description ?? null,
    notify: typeof row.notify === 'boolean' ? row.notify : true,
  }
}

export type GroupInboxRow = {
  kind: 'group'
  conversation_id: string
  title: string
  photo_path: string | null
  book_cover: string | null
  faces: Array<{ id: string; name: string; avatar_path: string | null; updated_at: string }>
  member_count: number
  last_message_at: string
  last_kind: MessageKind | null
  last_media_kind?: MediaKind | null
  last_book?: MessageBookRow | null
  last_body: string | null
  last_at: string | null
  last_mine: boolean
  last_sender_id: string | null
  last_sender_name: string | null
  last_actor_id: string | null
  last_actor_name: string | null
  last_subject_id: string | null
  last_subject_name: string | null
  last_hidden?: boolean
  unread: number
  muted: boolean
}

/** A group row of `inbox()` as the app's `GroupRow`. */
export function toGroupRow(
  row: GroupInboxRow,
  urls: { avatar: (path: string) => string; cover: (path: string) => string },
): GroupRow {
  return {
    conversationId: row.conversation_id,
    title: row.title,
    photoUrl: null,
    photoPath: row.photo_path,
    bookCover: row.book_cover ? urls.cover(row.book_cover) : null,
    faces: row.faces.map((f) => ({ id: f.id, name: f.name, avatarUrl: f.avatar_path ? urls.avatar(f.avatar_path) : null })),
    memberCount: row.member_count,
    lastMessageAt: row.last_message_at,
    last:
      row.last_kind && row.last_at
        ? {
            kind: row.last_kind,
            body: row.last_body,
            mediaKind: row.last_media_kind ?? null,
            book: toMessageBook(row.last_book),
            at: row.last_at,
            mine: row.last_mine,
            senderId: row.last_sender_id,
            senderName: row.last_sender_name,
            actorId: row.last_actor_id,
            actorName: row.last_actor_name,
            subjectId: row.last_subject_id,
            subjectName: row.last_subject_name,
            hidden: row.last_hidden ?? false,
          }
        : null,
    unread: row.unread,
    muted: row.muted,
  }
}

/** The first word of a member's name: what a group line says („Mira: …“, „Mira hat Lena hinzugefügt.“). */
export const firstName = (full: string): string => full.trim().split(/\s+/)[0] ?? full

/** True for a group's unread count at the database's cap: shown „99+“ (the number is a lower bound). */
export const unreadCapped = (unread: number): boolean => unread >= GROUP_UNREAD_CAP

// ----------------------------------------------------------------- the calls

/**
 * Short-lived URLs of the 256 px faces of the pictures at `paths` (a private bucket, the database says who may read which),
 * keyed by the picture's path: one `createSignedUrls` call for all of a list's groups. A path it may not read is left out.
 */
export async function signGroupPhotos(client: SupabaseClient, paths: string[]): Promise<Record<string, string>> {
  const faces = new Map<string, string>()
  for (const path of paths) {
    const face = groupFacePath(path)
    if (face) faces.set(face, path)
  }
  if (faces.size === 0) return {}
  const { data, error } = await client.storage.from(GROUP_PHOTO_BUCKET).createSignedUrls([...faces.keys()], GROUP_PHOTO_URL_SECONDS)
  if (error) return {}
  const urls: Record<string, string> = {}
  for (const item of data ?? []) {
    const path = item.path ? faces.get(item.path) : undefined
    if (path && item.signedUrl && !item.error) urls[path] = item.signedUrl
  }
  return urls
}

/**
 * One group's own calls. Resolve to a `Loaded` with the German sentence (`translateChatError`), like `createChat`.
 */
export function createGroups(client: SupabaseClient) {
  const urls = {
    avatar: (path: string) => avatarPublicUrl(client, path),
    cover: (path: string) => coverPublicUrl(client, path),
  }

  const photoUrls = (paths: string[]) => signGroupPhotos(client, paths)

  return {
    /** The group's head, its members and her role (`group_info`); fails with „Diese Gruppe gibt es nicht mehr.“ when she is not in it. */
    async info(conversationId: string): Promise<Loaded<GroupInfo>> {
      const { data, error } = await client.rpc('group_info', { p_conversation: conversationId })
      if (error) {
        if (error.code === '22P02') return failed(translateChatError('group_unavailable'))
        return failed(translateChatError(error.message))
      }
      if (!data) return failed(translateChatError('group_unavailable'))
      const info = toGroupInfo(data as GroupInfoRow, urls)
      if (info.photoPath) info.photoUrl = (await photoUrls([info.photoPath]))[info.photoPath] ?? null
      return loaded(info)
    },

    /**
     * Everyone she may add to a group (`addable_members`: complete, visible both ways, not hidden or banned, not herself),
     * mapped for the picker and ordered by name. „Neue Gruppe“ and „Mitglieder hinzufügen“ read their list from here.
     */
    async addableMembers(): Promise<Loaded<Pickable[]>> {
      const { data, error } = await client.rpc('addable_members')
      if (error) return failed(translateChatError(error.message))
      const rows = (data ?? []) as AddableMemberRow[]
      return loaded(rows.map((row) => toPickable(row, urls.avatar)))
    },

    photoUrls,

    /**
     * A new picture for the group (admins): the cropped square `photo` goes to `{conversation}/photo-<ms>.jpg`, its 256 px
     * face next to it (cut here, on her phone), then `set_group_photo` points the group at them and the old pair goes to the
     * trash. A refused step takes the new objects back. Resolves to the path.
     */
    async setPhoto(
      conversationId: string,
      photo: Blob,
      options: { face?: Blob | null; now?: number } = {},
    ): Promise<Loaded<string>> {
      const path = newGroupPhotoPath(conversationId, options.now)
      const facePath = groupFacePath(path)!
      const face = options.face === undefined ? await resizeToFace(photo) : options.face
      if (!face) return failed(translateChatError('group_photo_invalid'))
      const storage = client.storage.from(GROUP_PHOTO_BUCKET)
      const upload = { contentType: 'image/jpeg', upsert: false, cacheControl: '31536000' }
      const first = await storage.upload(path, photo, upload)
      if (first.error) return failed(translateChatError(first.error.message))
      const second = await storage.upload(facePath, face, upload)
      if (second.error) {
        await storage.remove([path])
        return failed(translateChatError(second.error.message))
      }
      const { error } = await client.rpc('set_group_photo', { p_conversation: conversationId, p_path: path })
      if (error) {
        await storage.remove([path, facePath])
        return failed(translateChatError(error.message))
      }
      return loaded(path)
    },

    /** „Bild entfernen“ (admins): the group shows its book's cover or its members' faces again; the old pair goes to the trash. */
    async removePhoto(conversationId: string): Promise<Loaded<null>> {
      const { error } = await client.rpc('set_group_photo', { p_conversation: conversationId, p_path: null })
      if (error) return failed(translateChatError(error.message))
      return loaded(null)
    },

    /** „Gruppe verlassen“: the group leaves her list, a quiet line tells the others. */
    async leave(conversationId: string): Promise<Loaded<null>> {
      const { error } = await client.rpc('leave_group', { p_conversation: conversationId })
      if (error) return failed(translateChatError(error.message))
      return loaded(null)
    },

    /**
     * „Erstellen“: a group of her connections (`create_group`: 2–29 others, a name of 1–60). `clientId` makes it idempotent: a retry
     * after a lost answer finds the same group. Resolves to the conversation's id, which is the chat's address.
     */
    async create(title: string, members: string[], clientId: string): Promise<Loaded<string>> {
      const { data, error } = await client.rpc('create_group', { p_title: title, p_members: members, p_client_id: clientId })
      if (error) return failed(translateChatError(error.message))
      if (typeof data !== 'string') return failed(translateChatError('group_unavailable'))
      return loaded(data)
    },

    /** „Name ändern“ (admins): resolves to the name as saved (trimmed). */
    async rename(conversationId: string, title: string): Promise<Loaded<string>> {
      const { data, error } = await client.rpc('rename_group', { p_conversation: conversationId, p_title: title })
      if (error) return failed(translateChatError(error.message))
      return loaded(typeof data === 'string' ? data : title.trim())
    },

    /** „Mitglieder hinzufügen“ (admins, her connections only): resolves to how many came in. */
    async addMembers(conversationId: string, members: string[]): Promise<Loaded<number>> {
      const { data, error } = await client.rpc('add_group_members', { p_conversation: conversationId, p_members: members })
      if (error) return failed(translateChatError(error.message))
      return loaded(typeof data === 'number' ? data : 0)
    },

    /** „Aus der Gruppe entfernen“ (admins; never herself: that is „Gruppe verlassen“). */
    async removeMember(conversationId: string, memberId: string): Promise<Loaded<null>> {
      const { error } = await client.rpc('remove_group_member', { p_conversation: conversationId, p_member: memberId })
      if (error) return failed(translateChatError(error.message))
      return loaded(null)
    },

    /** Her mute of the group (`set_group_mute`): null = sound on, 'infinity' = always, else an ISO time. */
    async setMute(conversationId: string, until: string | null): Promise<Loaded<null>> {
      const { error } = await client.rpc('set_group_mute', { p_conversation: conversationId, p_until: until })
      if (error) return failed(translateChatError(error.message))
      return loaded(null)
    },

    /** An admin makes a member admin, or takes it back (`set_group_admin`: the last admin stays). */
    async setAdmin(conversationId: string, memberId: string, admin: boolean): Promise<Loaded<null>> {
      const { error } = await client.rpc('set_group_admin', { p_conversation: conversationId, p_member: memberId, p_admin: admin })
      if (error) return failed(translateChatError(error.message))
      return loaded(null)
    },
  }
}

export type Groups = ReturnType<typeof createGroups>

// ------------------------------------------------------------- the adapter

/** A `Loaded` as the layer's `Result`: the sentence is the error key's German, `retryable` is the queue's own rule. */
export function toResult<T>(answer: Loaded<T>): Result<T> {
  if (answer.error === null) return { ok: true, value: answer.data }
  return { ok: false, error: answer.error, retryable: isRetryable({ error: answer.error, field: null }) }
}

/**
 * A message as the layer's `ChatRecord`: the app's `chapterId` (the `chapter_id` column) is the layer's `threadId`, and the
 * group chat has none.
 */
export function toChatRecord(message: Message): ChatRecord {
  return {
    id: message.id,
    conversationId: message.conversationId,
    threadId: message.chapterId,
    senderId: message.senderId,
    clientId: message.clientId,
    kind: message.kind,
    body: message.body,
    createdAt: message.createdAt,
    replyTo: message.replyTo,
    spoiler: message.spoiler,
    media: message.media
      ? { kind: message.media.kind, path: message.media.path, url: message.media.url, width: message.media.width, height: message.media.height }
      : null,
    payload: { actorId: message.actorId, subjectId: message.subjectId },
  }
}

/** The layer's `GroupAdapter` over `createGroups`. */
export function createGroupAdapter(client: SupabaseClient): GroupAdapter {
  const groups = createGroups(client)
  return {
    async group(conversationId) {
      const answer = await groups.info(conversationId)
      if (answer.error !== null) return toResult(answer)
      const info = answer.data
      const members: GroupMemberInfo[] = info.members.map((m) => ({ id: m.id, name: m.name, avatar: m.avatarUrl, role: m.role }))
      return { ok: true, value: { title: info.name, myRole: info.role, muted: info.mutedUntil, members } }
    },
    async setAdmin(conversationId, memberId, admin) {
      const answer = await groups.setAdmin(conversationId, memberId, admin)
      return answer.error === null ? { ok: true, value: undefined } : toResult(answer)
    },
    async leave(conversationId) {
      const answer = await groups.leave(conversationId)
      return answer.error === null ? { ok: true, value: undefined } : toResult(answer)
    },
    async mute(conversationId, until) {
      const answer = await groups.setMute(conversationId, until)
      return answer.error === null ? { ok: true, value: undefined } : toResult(answer)
    },
  }
}

/** What an app hands the layer besides the database: who she is, the live channel, the device's storage. */
export type ChatAdapterDeps = {
  me: () => string | null
  can?: (action: ChatAction, conversationId: string) => boolean
  live: ChatAdapter['live']
  storage: ChatAdapter['storage']
  lock?: ChatAdapter['lock']
}

/**
 * The layer's `ChatAdapter` over `createChat`. Reads, sends, reactions, uploads and signing are the chat's own calls
 * (one set serves 1:1 and groups); the live channel, the storage and the lock are the app's, handed in.
 */
export function createChatAdapter(client: SupabaseClient, deps: ChatAdapterDeps): ChatAdapter {
  const chat = createChat(client)
  return {
    me: deps.me,
    can: (action, conversationId) => deps.can?.(action, conversationId) ?? action === 'write',
    async page({ conversationId, threadId, before, after, limit }) {
      const answer =
        after !== undefined && after !== null
          ? await chat.messagesSince(conversationId, after, threadId)
          : await chat.messages(conversationId, { before: before ?? null, limit, chapterId: threadId })
      if (answer.error !== null) return toResult(answer)
      const list = Array.isArray(answer.data) ? answer.data : answer.data.messages
      return { ok: true, value: list.map(toChatRecord) }
    },
    async send(job: SendJob) {
      const where = { chapterId: job.threadId, spoiler: job.spoiler }
      const answer =
        job.kind === 'media' && job.media
          ? await chat.sendMedia(job.conversationId, job.media as Parameters<typeof chat.sendMedia>[1], job.clientId, job.replyTo, where)
          : await chat.send(job.conversationId, job.body, job.clientId, job.replyTo, where)
      return answer.error === null ? { ok: true, value: toChatRecord(answer.data) } : toResult(answer)
    },
    async markRead({ conversationId, threadId, upTo }) {
      const answer = await chat.markRead(conversationId, upTo, threadId)
      return answer.error === null ? { ok: true, value: undefined } : toResult(answer)
    },
    async react(messageId, emoji) {
      const me = deps.me()
      if (!me) return { ok: false, error: translateChatError('not_signed_in'), retryable: false }
      const answer = await chat.react(messageId, me, emoji as Parameters<typeof chat.react>[2])
      return answer.error === null ? { ok: true, value: undefined } : toResult(answer)
    },
    async upload(conversationId, file, kind) {
      const answer = kind === 'voice' ? await chat.uploadVoice(conversationId, file) : await chat.uploadPhoto(conversationId, file)
      return answer.error === null ? { ok: true, value: { path: answer.data } } : toResult(answer)
    },
    async sign(paths) {
      const answer = await chat.mediaUrls(paths)
      return answer.error === null ? { ok: true, value: answer.data } : toResult(answer)
    },
    live: deps.live,
    storage: deps.storage,
    lock: deps.lock,
  }
}

export type { LiveHandlers }
