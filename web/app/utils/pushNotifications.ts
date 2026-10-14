// What the app does about the notifications a push left on her phone (#18, r10). The service worker
// (public/push-sw.js) shows them and owns them: a page cannot see or close a delivered notification, so the
// app only tells the worker what she has read (`PUSH_CLEAR_MESSAGE`) and answers what it showed while she was
// looking at that thread (`PUSH_SHOWN_MESSAGE`, the worker's own word).
//
// A thread is what a member thinks of as one thing to read: one chat (`chat:<conversation id>`) or one
// Feed post (`post:<post id>`). Every push about one belongs to the same thread, so a chat keeps one
// notification (the worker counts the newer ones) and reading it takes them all away. The worker builds
// the same keys from the payload's tag; `tests/push-sw.test.ts` pins that both sides agree.
//
// Everything here is framework-free and takes the browser handed in, so Vitest runs it in Node
// (`tests/push-notifications.test.ts`); the plugin (plugins/push.client.ts) puts the app's state behind it.

/** The worker's message that closes the notifications of the threads named in it. */
export const PUSH_CLEAR_MESSAGE = 'trappist:push-clear'
/** The worker's message that it has shown a thread's notification, so a window looking at it can have it closed. */
export const PUSH_SHOWN_MESSAGE = 'trappist:push-shown'

/** The thread of one conversation. */
export const chatThread = (conversationId: string): string => `chat:${conversationId}`

/** The thread of one Feed post: its comments, replies, reactions and a poll's end are the same thing to read. */
export const postThread = (postId: string): string => `post:${postId}`

/** A path segment back as it was written (`%2F` and the like); what cannot be decoded stays as it is. */
function segment(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/**
 * The thread a screen shows, and null where a screen has no notifications of its own: the chat
 * (`/friends/<id>`, and `/inbox/<id>`, the address an older push notification opens) or the post
 * (`/feed/<id>`). Query and hash are not part of the path; the lists themselves (`/friends`, `/feed`)
 * show no single thread.
 */
export function threadOfPath(path: string): string | null {
  const chat = /^\/(?:friends|inbox)\/([^/?#]+)/.exec(path)
  if (chat) return chatThread(segment(chat[1]!))
  const post = /^\/feed\/([^/?#]+)/.exec(path)
  return post ? postThread(segment(post[1]!)) : null
}

/**
 * What the app's icon shows: the same news the dot on Friends stands for — the messages she has not read
 * and the requests waiting for her. Zero clears it.
 */
export function appBadge(news: { unreadTotal: number; incomingTotal: number }): number {
  const count = Math.trunc(news.unreadTotal) + Math.trunc(news.incomingTotal)
  return Number.isFinite(count) && count > 0 ? count : 0
}

/** What of `navigator` the Badging API uses (iOS 16.4+, Chrome and Edge; Firefox has none). */
export interface BadgeNavigator {
  setAppBadge?: (contents?: number) => Promise<void>
  clearAppBadge?: () => Promise<void>
}

/**
 * Keeps the app icon's badge in step with what she has not read: the count while there is news, nothing
 * when there is none. A browser without the Badging API keeps the dot in the app as its only sign, and one
 * that refuses the call is ignored — never a broken screen over a badge.
 */
export function syncAppBadge(count: number, nav: BadgeNavigator | undefined): void {
  if (!nav) return
  try {
    const call = count > 0 ? nav.setAppBadge?.(count) : nav.clearAppBadge?.()
    void call?.catch(() => undefined)
  } catch {
    // Ignored: a badge is not worth an error.
  }
}

/** What of the browser's service worker container this needs (`navigator.serviceWorker`). */
export interface WorkerContainer {
  readonly controller: ServiceWorker | null
  readonly ready: Promise<{ readonly active: ServiceWorker | null }>
}

/**
 * Tells the worker that these threads are read: it closes what it has shown of them. Nothing happens without
 * a worker (before the first one controls the page, or where there is no push at all). Best effort — the
 * worker takes care of it on the next tap anyway.
 */
export function clearPushThreads(threads: readonly string[], container: WorkerContainer | undefined): void {
  const wanted = [...new Set(threads.filter(Boolean))]
  if (!container || wanted.length === 0) return
  const message = { type: PUSH_CLEAR_MESSAGE, threads: wanted }
  const send = (worker: ServiceWorker | null | undefined) => {
    try {
      worker?.postMessage(message)
    } catch {
      // A worker on its way out.
    }
  }
  if (container.controller) {
    send(container.controller)
    return
  }
  void container.ready.then((registration) => send(registration.active)).catch(() => undefined)
}
