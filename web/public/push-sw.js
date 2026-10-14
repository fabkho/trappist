/*
 * Web Push in the service worker (#18). Loaded by the generated `sw.js`
 * (`workbox.importScripts` in nuxt.config.ts), next to Workbox's precache.
 *
 * Plain script, no build step: the pure part (`self.trappistPush`) turns a
 * push's JSON into what `showNotification` takes and a tap into the address to
 * open; the listeners below use it. `tests/push-sw.test.ts` runs this file in
 * a sandbox with stand-ins for both halves.
 *
 * One notification per thread: one per chat, one per Feed post. A message, an accept, a comment, a reply, a
 * reaction and a poll's end about the same thing are one thread. An iPhone does not do that by itself: WebKit
 * ignores `tag` (bugs.webkit.org 258922), so without the work below every push of a chat would sit next to the
 * last one and stay there after she read it (r10).
 * The worker keeps a thread to one notification by hand: it looks at what it has
 * shown (`registration.getNotifications()`, `close()` — on iOS only since
 * 18.3), closes the thread's older ones, shows the new one with the count
 * („3 neue Nachrichten“), and closes the thread's others when one is tapped.
 * The app tells it what she has read (`trappist:push-clear`), and a
 * notification for the screen she is looking at goes again at once
 * (`trappist:push-shown`).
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
  /** …that a thread's notification is on screen, so a window showing that thread can have it closed at once. */
  var SHOWN_MESSAGE = 'trappist:push-shown'
  /** …that she read a thread: everything the worker has shown of it goes (the same window sends this). */
  var CLEAR_MESSAGE = 'trappist:push-clear'

  /** Only paths inside the app; anything else opens the inbox. */
  function safeUrl(url) {
    return typeof url === 'string' && /^\/(?!\/)[^\s]*$/.test(url) ? url : FALLBACK.url
  }

  function text(value, fallback) {
    return typeof value === 'string' && value.trim() ? value.trim() : fallback
  }

  /**
   * The thread a push belongs to: what a member thinks of as one thing to read.
   * The chat of a message, the post of everything about it (the payload's tag
   * says `post:`, `react:` or `poll:` for those), and the tag itself for what
   * has no such thing (a request, an announcement, a friend's post, the Orga's
   * mail news). The app builds the same keys (`utils/pushNotifications.ts`).
   */
  function threadOf(tag) {
    var value = text(tag, '')
    var post = /^(?:post|react|poll):(.+)$/.exec(value)
    if (post) return 'post:' + post[1]
    return value || FALLBACK.tag
  }

  /** The thread of a notification the worker has shown; one from before this file's thread keys falls back to its tag. */
  function threadOfNotification(notification) {
    var data = notification && notification.data
    if (data && typeof data.thread === 'string' && data.thread) return data.thread
    return threadOf(notification && notification.tag)
  }

  /** What was shown of one thread, out of everything the registration has. */
  function notificationsOfThread(notifications, thread) {
    return (notifications || []).filter(function (one) {
      return threadOfNotification(one) === thread
    })
  }

  /**
   * What a thread's notification says once more than one event of its kind waits there: „3 neue Nachrichten“.
   * Only where the count is the same news (a chat's messages, a post's comments); anything else keeps the
   * sentence the function sent ("Neue Anfrage", "Neue Reaktion", …).
   */
  var COUNTED = { message: 'neue Nachrichten', feed_comment: 'neue Kommentare', feed_reply: 'neue Kommentare' }

  function countedTitle(kind, count) {
    var plural = COUNTED[kind]
    return count > 1 && plural ? count + ' ' + plural : null
  }

  /** What a kind counts as: a reply to her comment is a comment like the one before it. */
  function countedAs(kind) {
    return kind === 'feed_reply' ? 'feed_comment' : kind
  }

  /** How many events a notification already stands for (it carries the count; one from an older build: one). */
  function countIn(notification) {
    var value = notification && notification.data && Number(notification.data.count)
    return Number.isFinite(value) && value > 0 ? value : 1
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
    var tag = text(data.tag, FALLBACK.tag)
    return {
      title: text(data.title, FALLBACK.title),
      options: {
        body: text(data.body, FALLBACK.body),
        tag: tag,
        icon: ICON,
        badge: BADGE,
        // The thread, the kind and the count the worker keeps by; `url` and `thread` are the app's, `tag` the platform's.
        data: { url: url, thread: threadOf(tag), kind: text(data.kind, ''), count: 1 },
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

  // ------------------------------------------------------------- the threads

  /**
   * How long the list of what has been shown may take. Where it answers, it answers at once; a browser that
   * leaves it hanging must not swallow the notification (Safari drops a web app that takes a push without showing one).
   */
  var LIST_WAIT_MS = 2000

  /** `promise`, or `fallback` once LIST_WAIT_MS has passed and it has not answered. */
  function within(promise, fallback) {
    return new Promise(function (resolve) {
      var timer = setTimeout(function () {
        resolve(fallback)
      }, LIST_WAIT_MS)
      promise.then(
        function (value) {
          clearTimeout(timer)
          resolve(value)
        },
        function () {
          clearTimeout(timer)
          resolve(fallback)
        },
      )
    })
  }

  /** Everything the registration has shown of one thread; [] where the browser keeps no such list (or refuses it). */
  function shownOfThread(thread) {
    var registration = scope.registration
    if (!registration || typeof registration.getNotifications !== 'function') return Promise.resolve([])
    var list
    try {
      list = registration.getNotifications()
    } catch (e) {
      return Promise.resolve([])
    }
    return within(
      list.then(function (shown) {
        return notificationsOfThread(shown, thread)
      }),
      [],
    )
  }

  function closeQuietly(notification) {
    try {
      notification.close()
    } catch (e) {
      // Older WebKit: nothing to do about it.
    }
  }

  /** Closes what the worker has shown of a thread (a tapped one included: closing twice is harmless). */
  function closeThread(thread) {
    return shownOfThread(thread).then(function (shown) {
      shown.forEach(closeQuietly)
    })
  }

  /** Tells the open windows which thread was just shown (one of them may be looking at it). */
  function tellWindows(thread) {
    if (!scope.clients || typeof scope.clients.matchAll !== 'function') return Promise.resolve()
    var list
    try {
      list = scope.clients.matchAll({ type: 'window', includeUncontrolled: true })
    } catch (e) {
      return Promise.resolve()
    }
    return list.then(
      function (list) {
        ;(list || []).forEach(function (client) {
          try {
            client.postMessage({ type: SHOWN_MESSAGE, thread: thread })
          } catch (e) {
            // A window on its way out.
          }
        })
      },
      function () {
        // No windows to tell.
      },
    )
  }

  scope.trappistPush = {
    notificationFromPush: notificationFromPush,
    urlForClick: urlForClick,
    clickAction: clickAction,
    threadOf: threadOf,
    threadOfNotification: threadOfNotification,
    notificationsOfThread: notificationsOfThread,
    countedTitle: countedTitle,
    LIST_WAIT_MS: LIST_WAIT_MS,
    OPEN_MESSAGE: OPEN_MESSAGE,
    SHOWN_MESSAGE: SHOWN_MESSAGE,
    CLEAR_MESSAGE: CLEAR_MESSAGE,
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
    var thread = n.options.data.thread
    var kind = n.options.data.kind
    event.waitUntil(
      shownOfThread(thread)
        .then(function (shown) {
          // One notification per thread: the older ones go, and the newest carries what they stood for (the count).
          var same = shown.filter(function (one) {
            return countedAs(one.data && one.data.kind) === countedAs(kind)
          })
          var before = same.reduce(function (most, one) {
            return Math.max(most, countIn(one))
          }, 0)
          shown.forEach(closeQuietly)
          n.options.data.count = before + 1
          return scope.registration.showNotification(countedTitle(kind, before + 1) || n.title, n.options)
        })
        .then(function () {
          return tellWindows(thread)
        }),
    )
  })

  scope.addEventListener('notificationclick', function (event) {
    event.notification.close()
    var origin = scope.location.origin
    var data = event.notification.data
    var thread = threadOfNotification(event.notification)
    event.waitUntil(
      Promise.all([
        // Whatever the platform kept of this thread goes with the tap: an iPhone shows one per push (WebKit 258922).
        closeThread(thread),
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
      ]),
    )
  })

  /** The app read a thread: what the worker has shown of it goes (`plugins/push.client.ts`). */
  scope.addEventListener('message', function (event) {
    var data = event.data
    if (!data || data.type !== CLEAR_MESSAGE || !data.threads || !data.threads.length) return
    var work = Promise.all(
      data.threads.map(function (thread) {
        return closeThread(thread)
      }),
    )
    if (typeof event.waitUntil === 'function') event.waitUntil(work)
  })
})(self)
