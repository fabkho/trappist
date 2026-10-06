/*
 * Web Push in the service worker (#18). Loaded by the generated `sw.js`
 * (`workbox.importScripts` in nuxt.config.ts), next to Workbox's precache.
 *
 * Plain script, no build step: the pure part (`self.trappistPush`) turns a
 * push's JSON into what `showNotification` takes and a tap into the address to
 * open; the listeners below use it. `tests/push-sw.test.ts` runs this file in
 * a sandbox with stand-ins for both halves.
 *
 * Every push shows a notification, also one the app cannot read: Safari takes
 * the subscription away from a web app that receives pushes without one.
 * The payload is built by supabase/functions/push/payload.ts:
 * { kind, title, body, url, tag }. It never carries a message's text.
 */
;(function (scope) {
  'use strict'

  var FALLBACK = { title: 'Bookretreats', body: 'Es gibt Neues für dich.', url: '/inbox', tag: 'trappist' }
  var ICON = '/icon-192.png'
  /** Android draws the badge from its alpha only: a white mark on transparent (public/badge-96.png). */
  var BADGE = '/badge-96.png'
  /** The message an open window gets to go somewhere (plugins/push.client.ts listens). */
  var OPEN_MESSAGE = 'trappist:push-open'

  /** Only paths inside the app; anything else opens the inbox. */
  function safeUrl(url) {
    return typeof url === 'string' && /^\/(?!\/)[^\s]*$/.test(url) ? url : FALLBACK.url
  }

  function text(value, fallback) {
    return typeof value === 'string' && value.trim() ? value.trim() : fallback
  }

  /** The push's JSON (or text, or nothing) → [title, options] for showNotification. */
  function notificationFromPush(raw) {
    var data = null
    if (raw && typeof raw === 'object') data = raw
    else if (typeof raw === 'string') {
      try {
        data = JSON.parse(raw)
      } catch (e) {
        data = null
      }
    }
    if (!data || typeof data !== 'object') data = {}
    var url = safeUrl(data.url)
    return {
      title: text(data.title, FALLBACK.title),
      options: {
        body: text(data.body, FALLBACK.body),
        tag: text(data.tag, FALLBACK.tag),
        icon: ICON,
        badge: BADGE,
        data: { url: url },
      },
    }
  }

  /** Where a tapped notification leads: its own path on this origin. */
  function urlForClick(notificationData, origin) {
    var path = safeUrl(notificationData && notificationData.url)
    return new URL(path, origin).href
  }

  /**
   * What a tap does: an open window of the app is focused and told to go to
   * the path (the app's router takes it there, without reloading); with none
   * open, a new window opens at the address.
   */
  function clickAction(notificationData, windowClients, origin) {
    var path = safeUrl(notificationData && notificationData.url)
    var own = (windowClients || []).filter(function (c) {
      try {
        return new URL(c.url).origin === origin
      } catch (e) {
        return false
      }
    })
    var focused = own.filter(function (c) {
      return c.focused
    })
    var client = focused[0] || own[0] || null
    if (client) return { type: 'focus', client: client, message: { type: OPEN_MESSAGE, url: path } }
    return { type: 'open', url: new URL(path, origin).href }
  }

  scope.trappistPush = {
    notificationFromPush: notificationFromPush,
    urlForClick: urlForClick,
    clickAction: clickAction,
    OPEN_MESSAGE: OPEN_MESSAGE,
  }

  // ------------------------------------------------------------- listeners

  if (!scope.registration || typeof scope.addEventListener !== 'function') return

  scope.addEventListener('push', function (event) {
    var raw = null
    if (event.data) {
      try {
        raw = event.data.json()
      } catch (e) {
        try {
          raw = event.data.text()
        } catch (e2) {
          raw = null
        }
      }
    }
    var n = notificationFromPush(raw)
    event.waitUntil(scope.registration.showNotification(n.title, n.options))
  })

  scope.addEventListener('notificationclick', function (event) {
    event.notification.close()
    var origin = scope.location.origin
    var data = event.notification.data
    event.waitUntil(
      scope.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
        var action = clickAction(data, list, origin)
        if (action.type === 'open') return scope.clients.openWindow(action.url)
        return action.client.focus().then(
          function (focused) {
            ;(focused || action.client).postMessage(action.message)
          },
          function () {
            return scope.clients.openWindow(urlForClick(data, origin))
          },
        )
      }),
    )
  })
})(self)
