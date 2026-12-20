import { ref } from 'vue'

/**
 * The dot on Friends' globe button (Communities): a one-time discovery hint until the member has opened the
 * Communities screen on this device (kept per member in localStorage like the Feed's `seenKey`, beside a module-level
 * record so Friends drops the hint the moment Communities marks the visit without a reload), and after that an
 * unread marker while any joined community has unread messages (`hasCommunityUnread`). `markVisited` only clears the
 * discovery hint, never unread.
 */
export const communityGlobeDotKey = (memberId: string) => `trappist:communities:visited:${memberId}`

const visited = ref<Record<string, boolean>>({})

/** `window.localStorage` when there is a browser; null in SSR or when storage is unavailable. */
function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

function hasVisited(memberId: string): boolean {
  if (visited.value[memberId]) return true
  try {
    const store = storage()
    return store ? store.getItem(communityGlobeDotKey(memberId)) !== null : false
  } catch {
    return false
  }
}

/** The shape the globe dot reads from the inbox's conversation rows (a community is a group with `visibility: 'public'`). */
export type CommunityUnreadRow = {
  kind: 'direct' | 'group'
  visibility?: 'private' | 'public'
  unread: number
}

/**
 * Any joined community (public group) with unread messages. Muted communities count too: the row keeps its unread
 * count and a mute only silences pushes and the tab's total (data/inbox.ts); private groups and buddy reads never count.
 */
export function hasCommunityUnread(conversations: readonly CommunityUnreadRow[]): boolean {
  return conversations.some((c) => c.kind === 'group' && c.visibility === 'public' && c.unread > 0)
}

export function useCommunityGlobeDot() {
  /** Whether this member has already opened Communities on this device. */
  function beenVisited(memberId: string | null | undefined): boolean {
    return memberId ? hasVisited(memberId) : false
  }

  /** She opened the Communities screen: remember it for this session and on this device. */
  function markVisited(memberId: string | null | undefined) {
    if (!memberId) return
    const store = storage()
    if (!store) return
    visited.value = { ...visited.value, [memberId]: true }
    try {
      store.setItem(communityGlobeDotKey(memberId), '1')
    } catch {
      // storage blocked: the session's record still hides the dot until reload
    }
  }

  return { beenVisited, markVisited }
}
