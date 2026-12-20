/**
 * What this device keeps for one member in `localStorage`, and removing it when
 * her account is deleted. Member-scoped keys carry her id as a whole `.` or `:`
 * segment, e.g. `trappist:feature-intro:<introId>:<id>`,
 * `trappist:communities:visited:<id>`, `trappist:feed:pinned-seen:<id>` and
 * `trappist.chatQueue.<id>`. Device-wide keys (theme, what's new) and other
 * members' keys stay.
 */

/** Whether `key` belongs to `memberId` (her id is one complete `.`/`:`-separated segment). */
export function isMemberLocalStateKey(key: string, memberId: string): boolean {
  return memberId !== '' && key.split(/[:.]/).includes(memberId)
}

/** The keys in `storage` that belong to `memberId`. */
export function memberLocalStateKeys(storage: Pick<Storage, 'length' | 'key'>, memberId: string): string[] {
  const keys: string[] = []
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (key && isMemberLocalStateKey(key, memberId)) keys.push(key)
  }
  return keys
}

/** Removes every member-scoped `localStorage` key of `memberId`; safe when storage is blocked. */
export function clearMemberLocalState(
  memberId: string,
  storage?: Pick<Storage, 'length' | 'key' | 'removeItem'>,
): void {
  if (!memberId) return
  try {
    const store = storage ?? (typeof window === 'undefined' ? null : window.localStorage)
    if (!store) return
    for (const key of memberLocalStateKeys(store, memberId)) store.removeItem(key)
  } catch {
    // storage blocked: nothing can be cleared here
  }
}
