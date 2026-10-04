import { usePushStore } from '~/stores/push'
import { useSessionStore } from '~/stores/session'

/**
 * Web Push on this device (#18). Whenever somebody is signed in (app start,
 * sign-in) her subscription is confirmed or renewed (`stores/push.ts`,
 * `resync`), and looked at again when the app comes back to the foreground
 * (she may have changed the permission meanwhile). A tapped notification while
 * the app is open arrives as a message from the service worker
 * (public/push-sw.js) and is routed here, without reloading the app.
 */
export default defineNuxtPlugin({
  name: 'push',
  setup(nuxtApp) {
    const session = useSessionStore()
    const push = usePushStore()

    watch(
      () => (session.status === 'signedIn' ? (session.user?.id ?? null) : null),
      (id) => {
        if (id) void push.resync()
      },
      { immediate: true },
    )

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && session.status === 'signedIn') void push.refresh()
    })

    navigator.serviceWorker?.addEventListener('message', (event: MessageEvent) => {
      const data = event.data as { type?: unknown; url?: unknown } | null
      if (data?.type !== 'trappist:push-open' || typeof data.url !== 'string' || !/^\/(?!\/)/.test(data.url)) return
      void nuxtApp.runWithContext(() => navigateTo(data.url as string))
    })
  },
})
