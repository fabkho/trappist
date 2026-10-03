import { useChatStore } from '~/stores/chat'
import { useRealtimeStore } from '~/stores/realtime'
import { useSessionStore } from '~/stores/session'

/**
 * One live channel per session (`stores/realtime.ts`): joined as soon as
 * somebody is signed in — a relaunch with a stored session, a code typed in —
 * and left when she signs out or somebody else signs in on this device. The
 * session store's sign-out leaves it first, while her token still lets it go
 * cleanly; this watcher is the net for a session that ends any other way.
 * The chat's send queue (`stores/chat.ts`) follows the same signed-in member.
 */
export default defineNuxtPlugin({
  name: 'realtime',
  // Before or after the session plugin's restore makes no difference: this
  // follows the store, whenever it changes.
  setup() {
    const session = useSessionStore()
    const live = useRealtimeStore()
    const chat = useChatStore()
    watch(
      () => (session.status === 'signedIn' ? (session.user?.id ?? null) : null),
      (id) => {
        // Her messages still on their way (a reload, a killed app) go out from
        // here, whichever screen she opens.
        if (id) {
          live.start(id)
          chat.attach(id)
        } else {
          void live.stop()
          chat.detach()
        }
      },
      { immediate: true },
    )
  },
})
