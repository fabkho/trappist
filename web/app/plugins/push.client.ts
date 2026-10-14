import { useInboxStore } from '~/stores/inbox'
import { usePushStore } from '~/stores/push'
import { useSessionStore } from '~/stores/session'
import {
  appBadge,
  clearPushThreads,
  PUSH_SHOWN_MESSAGE,
  syncAppBadge,
  threadOfPath,
  type WorkerContainer,
} from '~/utils/pushNotifications'

/**
 * Web Push on this device (#18). Whenever somebody is signed in (app start,
 * sign-in) her subscription is confirmed or renewed (`stores/push.ts`,
 * `resync`), and looked at again when the app comes back to the foreground
 * (she may have changed the permission meanwhile). A tapped notification while
 * the app is open arrives as a message from the service worker
 * (public/push-sw.js) and is routed here, without reloading the app.
 *
 * The phone's notifications are the worker's; this plugin tells it what she has
 * read (#18, r10, `utils/pushNotifications.ts`): the thread of the screen she
 * opens (a chat, a Feed post) or comes back to, and the icon's badge, which
 * shows the news the dot on Friends stands for. A notification the worker
 * showed for the thread she is looking at goes again at once, and one she
 * tapped never stays next to the others of its thread (the worker's part).
 */
export default defineNuxtPlugin({
  name: 'push',
  setup(nuxtApp) {
    const session = useSessionStore()
    const push = usePushStore()
    const inbox = useInboxStore()
    const router = useRouter()

    /** This page's worker; undefined where there is none (no push support, or none took over yet). */
    const worker = (): WorkerContainer | undefined => navigator.serviceWorker ?? undefined
    /** She is reading this screen: what the worker showed of its thread goes. */
    const clearThread = (path: string) => {
      const thread = threadOfPath(path)
      if (thread) clearPushThreads([thread], worker())
    }

    watch(
      () => (session.status === 'signedIn' ? (session.user?.id ?? null) : null),
      (id) => {
        if (id) void push.resync()
      },
      { immediate: true },
    )

    // The icon's badge: the unread messages and the requests waiting for her, nothing while she is signed out.
    watch(
      () => (session.status === 'signedIn' ? appBadge({ unreadTotal: inbox.unreadTotal, incomingTotal: inbox.incomingTotal }) : 0),
      (count) => syncAppBadge(count, navigator),
      { immediate: true },
    )

    // A chat or a post she opens is read: its notifications go (the worker closes them).
    router.afterEach((to) => clearThread(to.path))

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || session.status !== 'signedIn') return
      void push.refresh()
      clearThread(router.currentRoute.value.path)
    })

    navigator.serviceWorker?.addEventListener('message', (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown; thread?: unknown } | null
      // The worker showed a thread's notification while this window is on that thread: she is reading it.
      if (data?.type === PUSH_SHOWN_MESSAGE) {
        const here = document.visibilityState === 'visible' ? threadOfPath(router.currentRoute.value.path) : null
        if (typeof data.thread === 'string' && data.thread && data.thread === here) clearPushThreads([data.thread], worker())
        return
      }
      if (data?.type !== 'trappist:push-open' || typeof data.url !== 'string' || !/^\/(?!\/)/.test(data.url)) return
      void nuxtApp.runWithContext(() => navigateTo(data.url as string))
    })
  },
})
