import { ref } from 'vue'

/**
 * The dot on Friends' globe button (Communities): shown until the member has opened the Communities screen on this
 * device, then gone for good. Kept per member in localStorage like the Feed's `seenKey` (stores/feed.ts), beside a
 * module-level record so the Friends heading drops the dot the moment the Communities screen marks the visit and the
 * next visit to Friends in the same session does not need a reload.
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
