import { useChatStore } from '~/stores/chat'
import { useInboxStore } from '~/stores/inbox'
import { useSessionStore } from '~/stores/session'

/**
 * Friends is read before she taps the tab: the signed-in shell (`layouts/tabs.vue`)
 * calls the returned `schedule(memberId)` once her profile is complete, and the
 * read starts when the browser is idle, so the screen she looks at is never slowed.
 * First the inbox with its suggestions (`stores/inbox.ts`), then the newest
 * conversation, so a chat opened from the list stands at once (`chat.warm`: one
 * thread, five small reads). Cheap by design: nothing else is preloaded.
 *
 * Returns `schedule` and `cancel`; a new `schedule` replaces the one waiting.
 */
export function usePreloadFriends() {
  const inbox = useInboxStore()
  const chat = useChatStore()
  const session = useSessionStore()
  let cancelIdle: (() => void) | null = null

  function cancel() {
    cancelIdle?.()
    cancelIdle = null
  }

  async function run(memberId: string) {
    if (session.user?.id !== memberId) return
    await inbox.preload(memberId)
    if (session.user?.id !== memberId || inbox.ownerId !== memberId) return
    const newest = inbox.conversations.find((c) => c.conversationId && !c.pending)
    if (newest?.kind === 'group') await chat.warm(newest.conversationId, null, false, 'group')
    else if (newest) await chat.warm(newest.conversationId, newest.memberId, !!newest.isHost)
  }

  function schedule(memberId: string) {
    cancel()
    cancelIdle = afterIdle(() => void run(memberId))
  }

  return { schedule, cancel }
}
