/**
 * Loads and starts Sentry. Imported dynamically by plugins/sentry.client.ts and only when a DSN is set, so a build
 * without one never fetches this chunk (nor the SDK in it). The scrubber and the rules live in `sentryScrub.ts` /
 * `sentryConfig.ts`.
 */
import type { NuxtApp } from '#app'
import type { Router } from 'vue-router'
import { browserTracingIntegration, captureException, captureMessage, getClient, init, withScope } from '@sentry/nuxt'
import { DENIED_URLS, IGNORED_ERRORS, TRACES_SAMPLE_RATE } from './sentryConfig'
import { clickPath, deviceContexts, scrubEvent } from './sentryScrub'
import { FROZEN_MS, watchFrozen } from './uiFrozen'

export interface SentryStart {
  dsn: string
  environment: string
  /** The app's version (`version.txt`); '' leaves the release unset. */
  release: string
}

export function startSentry(nuxtApp: NuxtApp, { dsn, environment, release }: SentryStart) {
  // Browser and system by name and version, the kind of device: read once, the User-Agent itself never goes out.
  const device = deviceContexts(navigator.userAgent)
  init({
    dsn,
    environment,
    release: release || undefined,
    // No person, no IP, no cookies/headers from the SDK itself; `scrubEvent` removes what is left.
    sendDefaultPii: false,
    // SDK 11 collects by default what `sendDefaultPii` used to guard (user, IP inference by Sentry, cookies,
    // headers, bodies, query strings): every switch off. `scrubEvent` is the second lock.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
    // No session replay (not installed) and no feedback widget.
    tracesSampleRate: TRACES_SAMPLE_RATE,
    // Supabase and the other services sit on other origins: a `sentry-trace` header would need their CORS
    // to allow it and would break the request. Spans of those calls are still recorded (status, duration).
    tracePropagationTargets: [],
    ignoreErrors: IGNORED_ERRORS,
    denyUrls: DENIED_URLS,
    beforeSend: (event) => scrubEvent(event, device),
    beforeSendTransaction: (event) => scrubEvent(event, device),
    // A tap's breadcrumb names where it landed by tag names and test ids only (`clickPath`); Sentry's own path
    // (ids, classes, a label) never leaves, `scrubEvent` drops any other.
    beforeBreadcrumb: (crumb, hint) => {
      if (crumb.category === 'ui.click') crumb.message = clickPath((hint?.event as Event | undefined)?.target)
      return crumb
    },
  })
  const client = getClient()
  if (!client) return

  // `routeLabel: 'route'`: „/members/:id“ instead of the address with her friend's id in it.
  const router = (nuxtApp as { $router?: Router }).$router
  if (router) client.addIntegration(browserTracingIntegration({ router, routeLabel: 'route' }))

  // Vue's errors come through Nuxt's `vue:error` hook. Sentry's Vue integration is not installed on purpose: it
  // attaches the component's props (a message's text, a name) to the event.
  nuxtApp.hook('vue:error', (error, _instance, info) => {
    withScope((scope) => {
      scope.setTag('vue.info', String(info))
      captureException(error)
    })
  })
  nuxtApp.hook('app:error', (error) => captureException(error))

  // Unhandled promise rejections and `window.onerror` are the SDK's default integrations (GlobalHandlers).

  // „UI frozen“: README „Sentry“.
  watchFrozen(
    (blockedMs) => {
      withScope((scope) => {
        scope.setLevel('warning')
        scope.setFingerprint(['ui-frozen'])
        scope.setTag('ui.frozen', 'true')
        scope.setTag('route', router?.currentRoute.value.matched.at(-1)?.path ?? 'unknown')
        scope.setExtra('blockedMs', blockedMs)
        captureMessage(`UI frozen for ${Math.round(blockedMs / 1000)} s (more than ${FROZEN_MS / 1000} s)`)
      })
    },
    {
      now: () => performance.now(),
      every: (fn, ms) => {
        const id = setInterval(fn, ms)
        return () => clearInterval(id)
      },
      onVisibility: (fn) => {
        document.addEventListener('visibilitychange', fn)
        return () => document.removeEventListener('visibilitychange', fn)
      },
      isVisible: () => document.visibilityState === 'visible',
    },
  )
}
