import type { SupabaseClient } from '@supabase/supabase-js'
import { translateChatError } from './chat'
import { communities as copy } from '../copy/communities'
import { signGroupPhotos } from './groups'
import { failed, loaded, type Loaded } from './result'

/**
 * Communities (docs/plans/chat-list-and-communities.md, C1): public groups open to every registered member. The same
 * conversation, messages and group calls (mute, leave, roles, photo) serve a community; what is its own is discovery
 * (`communities`), the non-member preview (`community_public`), joining (`join_community`), creating
 * (`create_community`) and the notifications opt-in (`set_group_notify`). Framework-free, like the rest of `app/data/`.
 */

/** A community's description is 1–200 characters in the database (`create_community`); a community needs one. */
export const COMMUNITY_DESCRIPTION_MAX = 200

/** The title of a community: 1–60 characters, as a group's (`create_community`). */
export const COMMUNITY_TITLE_MAX = 60

/**
 * The refusal sentences of community calls: the shared group sentences (`translateChatError`) with the community's own
 * words where a group's sentence would name a private group's 30-member cap or the group rate (C1's note; C2). `kind`
 * separates the create rate (3 communities a day) from the join rate; `'other'` keeps the shared sentence.
 */
export function translateCommunityError(message: string, kind: 'create' | 'join' | 'other' = 'other'): string {
  if (message.includes('group_too_many')) return copy.errors.tooMany
  if (message.includes('group_full')) return copy.errors.full
  if (message.includes('group_removed')) return copy.errors.removed
  if (message.includes('group_title_invalid')) return copy.errors.titleInvalid
  if (message.includes('group_rate_limited') && kind !== 'other') {
    return kind === 'create' ? copy.errors.rateCreate : copy.errors.rateJoin
  }
  return translateChatError(message)
}

// -------------------------------------------------------------------- types

/**
 * A community as discovery and the public preview draw it (`communities()`, `community_public()`): the public face
 * only — no roster, no former members, no message text.
 */
export type CommunityRow = {
  conversationId: string
  title: string
  /** The description the creator wrote (1–200 characters in the database). */
  description: string | null
  /** The picture's path in the group picture bucket; null: none. Signed into `photoUrl` by the calls. */
  photoPath: string | null
  /** The signed URL of the picture's 256 px face; null without one or when it may not be signed. */
  photoUrl: string | null
  /** Active members (a community caps at 200). */
  memberCount: number
  createdAt: string
  /** The last message's time; null for a community nobody wrote in yet. */
  lastMessageAt: string | null
  /** She is an active member (discovery orders the joined ones first). */
  joined: boolean
}

/** A row of `communities()` or `community_public()` (`20270520120000_communities_read.sql`). */
export type CommunityRowData = {
  conversation_id: string
  title: string
  description: string | null
  photo_path: string | null
  member_count: number
  created_at: string
  last_message_at: string | null
  joined: boolean
}

/** The trimmed description is 1–200 characters; mirrors `create_community`'s check (it decides again). */
export const descriptionValid = (description: string): boolean => {
  const n = [...description.trim()].length
  return n >= 1 && n <= COMMUNITY_DESCRIPTION_MAX
}

/** A row of `communities()`/`community_public()` as the app's `CommunityRow`; `photo` turns a path into a signed URL. */
export function toCommunityRow(row: CommunityRowData, urls: { photo: (path: string) => string | null }): CommunityRow {
  return {
    conversationId: row.conversation_id,
    title: row.title,
    description: row.description ?? null,
    photoPath: row.photo_path,
    photoUrl: row.photo_path ? urls.photo(row.photo_path) : null,
    memberCount: row.member_count,
    createdAt: row.created_at,
    lastMessageAt: row.last_message_at,
    joined: row.joined,
  }
}

// ----------------------------------------------------------------- the calls

/**
 * A community's own calls. Resolve to a `Loaded` with the German sentence (`translateChatError`, which reads the group
 * list too), like `createGroups`.
 */
export function createCommunities(client: SupabaseClient) {
  /** Maps rows and signs the faces of those with a picture in one `createSignedUrls` call. */
  async function withPhotos(rows: CommunityRowData[]): Promise<CommunityRow[]> {
    const paths = rows.map((row) => row.photo_path).filter((path): path is string => !!path)
    const signed = paths.length ? await signGroupPhotos(client, paths) : {}
    return rows.map((row) => toCommunityRow(row, { photo: (path) => signed[path] ?? null }))
  }

  return {
    /**
     * Discovery (`communities`): every public community, joined first, then by recent activity. Fails with
     * `group_not_allowed` for an incomplete profile and `not_signed_in` without a session.
     */
    async communities(): Promise<Loaded<CommunityRow[]>> {
      const { data, error } = await client.rpc('communities')
      if (error) return failed(translateCommunityError(error.message))
      return loaded(await withPhotos((data ?? []) as CommunityRowData[]))
    },

    /** The public preview of one community (`community_public`): null when it is not a public community she may see. */
    async communityPublic(conversationId: string): Promise<Loaded<CommunityRow | null>> {
      const { data, error } = await client.rpc('community_public', { p_conversation: conversationId })
      if (error) return failed(translateCommunityError(error.message))
      const rows = (data ?? []) as CommunityRowData[]
      if (!rows.length) return loaded(null)
      const [row] = await withPhotos(rows)
      return loaded(row!)
    },

    /**
     * „Beitreten“ (`join_community`): an active member is a no-op, a member who left comes back with notifications off,
     * one an admin removed is refused (`group_removed`), the cap is 200 and joining is rate limited.
     */
    async joinCommunity(conversationId: string): Promise<Loaded<null>> {
      const { error } = await client.rpc('join_community', { p_conversation: conversationId })
      if (error) return failed(translateCommunityError(error.message, 'join'))
      return loaded(null)
    },

    /** „Benachrichtigungen“ (`set_group_notify`): her own opt-in for a community's messages (any active member). */
    async setGroupNotify(conversationId: string, notify: boolean): Promise<Loaded<null>> {
      const { error } = await client.rpc('set_group_notify', { p_conversation: conversationId, p_notify: notify })
      if (error) return failed(translateCommunityError(error.message))
      return loaded(null)
    },

    /**
     * „Erstellen“ (`create_community`): title 1–60, description 1–200, 0–199 initial members; `clientId` makes it
     * idempotent (a retry after a lost answer finds the same community). Resolves to the new conversation's id.
     */
    async createCommunity(input: { title: string; description: string; members: string[]; clientId: string }): Promise<Loaded<{ conversationId: string }>> {
      const { data, error } = await client.rpc('create_community', {
        p_title: input.title,
        p_description: input.description,
        p_members: input.members,
        p_client_id: input.clientId,
      })
      if (error) return failed(translateCommunityError(error.message, 'create'))
      if (typeof data !== 'string') return failed(translateCommunityError('group_unavailable'))
      return loaded({ conversationId: data })
    },
  }
}

export type Communities = ReturnType<typeof createCommunities>
