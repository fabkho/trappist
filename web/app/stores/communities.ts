import { defineStore } from 'pinia'
import { createCommunities, type CommunityRow } from '~/data/communities'
import { createGroups } from '~/data/groups'
import { translateProfileError } from '~/data/profile'
import { failed, type Loaded } from '~/data/result'

export type CommunitiesStatus = 'idle' | 'loading' | 'ready' | 'error'

/** The generic sentence for a call that never left the device (no backend), as `stores/chat.ts` words it. */
const SOMETHING_WRONG = translateProfileError('')

/**
 * Communities discovery and membership (docs/plans/chat-list-and-communities.md, C1/C4): the public list
 * (`communities()`), joining (`join_community`), leaving (`leave_group`, the group call), the notifications opt-in
 * (`set_group_notify`) and the non-member preview (`community_public`).
 *
 * No live channel of its own: C2 reads the list when the screen opens (`load()`), when the app returns to the
 * foreground, and on `group.changed` (another member joined or wrote); `load()` is quiet while rows are shown, so a
 * re-read never flashes the list. Every action resolves to `null` on success or the database's German sentence (the
 * failed one is also kept in `actionError` for a banner); `load()` keeps its own sentence in `error` and leaves what
 * is already shown in place. `find(conversationId)` gives a fresh row after a reload; `preview(id)` reads one
 * community's public face for a non-member and returns it (or `null` when it is not a public community).
 */
export const useCommunitiesStore = defineStore('communities', () => {
  const items = ref<CommunityRow[]>([])
  const status = ref<CommunitiesStatus>('idle')
  /** Why the list could not be read (only while nothing is shown); a failed read with rows keeps them and stays quiet. */
  const error = ref<string | null>(null)
  /** The sentence for the last action the database refused (join, leave, notify). */
  const actionError = ref<string | null>(null)

  /** The read that is on its way, so a second caller waits for it instead of starting another. */
  let reading: Promise<void> | null = null
  let loadSeq = 0

  function find(conversationId: string): CommunityRow | null {
    return items.value.find((row) => row.conversationId === conversationId) ?? null
  }

  function reset() {
    items.value = []
    status.value = 'idle'
    error.value = null
    actionError.value = null
    reading = null
    loadSeq++
  }

  async function readList() {
    const client = useBackend()
    const seq = ++loadSeq
    error.value = null
    if (!client) {
      status.value = items.value.length ? 'ready' : 'error'
      error.value = items.value.length ? null : SOMETHING_WRONG
      return
    }
    if (!items.value.length) status.value = 'loading'
    const result = await createCommunities(client).communities()
    if (seq !== loadSeq) return
    if (result.error !== null) {
      // What is already shown stays; only an empty screen says it failed.
      const shown = items.value.length > 0
      status.value = shown ? 'ready' : 'error'
      error.value = shown ? null : result.error
      return
    }
    items.value = result.data
    status.value = 'ready'
    error.value = null
  }

  /** Reads discovery. Quiet while there are rows; waits for a read already on its way unless `force` asks for a new one. */
  function load(force = false): Promise<void> {
    if (reading && !force) return reading
    const read = readList()
    reading = read
    void read.finally(() => {
      if (reading === read) reading = null
    })
    return read
  }

  /** Reads discovery again even while a read is on its way (the retry after a failure, and after a membership change). */
  function reload(): Promise<void> {
    return load(true)
  }

  /**
   * „Beitreten“: the row becomes joined and counts her, then the list reads again so the order (joined first, by
   * activity) and the count are the database's. Resolves to the refusal sentence, else null.
   */
  async function join(conversationId: string): Promise<string | null> {
    const client = useBackend()
    if (!client) return SOMETHING_WRONG
    actionError.value = null
    const result = await createCommunities(client).joinCommunity(conversationId)
    if (result.error !== null) {
      actionError.value = result.error
      return result.error
    }
    items.value = items.value.map((row) =>
      row.conversationId === conversationId && !row.joined ? { ...row, joined: true, memberCount: row.memberCount + 1 } : row,
    )
    await load(true)
    return null
  }

  /**
   * „Community verlassen“: `leave_group` (the same call as a group's leave); the row stays in discovery as not joined
   * and loses her from the count, then the list reads again for the order. Resolves to the refusal sentence, else null.
   */
  async function leave(conversationId: string): Promise<string | null> {
    const client = useBackend()
    if (!client) return SOMETHING_WRONG
    actionError.value = null
    const result = await createGroups(client).leave(conversationId)
    if (result.error !== null) {
      actionError.value = result.error
      return result.error
    }
    items.value = items.value.map((row) =>
      row.conversationId === conversationId && row.joined
        ? { ...row, joined: false, memberCount: Math.max(0, row.memberCount - 1) }
        : row,
    )
    await load(true)
    return null
  }

  /** „Benachrichtigungen“ (`set_group_notify`): her own opt-in for the community's messages. Resolves to the sentence, else null. */
  async function setNotify(conversationId: string, notify: boolean): Promise<string | null> {
    const client = useBackend()
    if (!client) return SOMETHING_WRONG
    actionError.value = null
    const result = await createCommunities(client).setGroupNotify(conversationId, notify)
    if (result.error !== null) {
      actionError.value = result.error
      return result.error
    }
    return null
  }

  /**
   * The non-member preview (`community_public`): the row, `null` data for a conversation that is not a public
   * community, or the refusal sentence. For C2's preview sheet; per call, so the sheet owns its loading state.
   */
  async function preview(conversationId: string): Promise<Loaded<CommunityRow | null>> {
    const client = useBackend()
    if (!client) return failed(SOMETHING_WRONG)
    return createCommunities(client).communityPublic(conversationId)
  }

  return {
    items,
    status,
    error,
    actionError,
    find,
    reset,
    load,
    reload,
    join,
    leave,
    setNotify,
    preview,
  }
})
