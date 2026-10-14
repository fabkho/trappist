import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import {
  appBadge,
  clearPushThreads,
  PUSH_CLEAR_MESSAGE,
  PUSH_SHOWN_MESSAGE,
  syncAppBadge,
  threadOfPath,
} from '@/utils/pushNotifications'

/**
 * What the app tells the service worker about the notifications she has read (#18, r10), and the icon's
 * badge. Framework-free and given the browser, so it runs in Node; the worker's own half is
 * `tests/push-sw.test.ts`, which pins that both sides use the same thread keys and message names.
 * No stack needed.
 */

const CONV = '0b8a7b0c-1111-4222-8333-444455556666'
const POST = '5b1f3c2a-1111-4222-8333-444455556666'

describe('the thread a screen shows', () => {
  it('is the chat of a conversation, under both of its addresses', () => {
    expect(threadOfPath(`/friends/${CONV}`)).toBe(`chat:${CONV}`)
    // A push notification of an older build opens `/inbox/<id>` (the page redirects to Friends).
    expect(threadOfPath(`/inbox/${CONV}`)).toBe(`chat:${CONV}`)
  })

  it('is the post of a Feed post, and nothing for a list or another screen', () => {
    expect(threadOfPath(`/feed/${POST}`)).toBe(`post:${POST}`)
    for (const path of ['/', '/friends', '/feed', '/karte', '/profil/einstellungen', '/friends/', '/feed/']) {
      expect(threadOfPath(path)).toBeNull()
    }
  })

  it('leaves out the query and the hash, and takes an escaped segment back as it was written', () => {
    expect(threadOfPath(`/feed/${POST}?kommentar=1#c-2`)).toBe(`post:${POST}`)
    expect(threadOfPath('/friends/a%20b')).toBe('chat:a b')
    // What cannot be decoded is left alone (never a throw on a strange address).
    expect(threadOfPath('/friends/a%')).toBe('chat:a%')
  })
})

describe('the badge on the app icon', () => {
  it('is the news the dot on Friends stands for: unread messages and open requests', () => {
    expect(appBadge({ unreadTotal: 0, incomingTotal: 0 })).toBe(0)
    expect(appBadge({ unreadTotal: 3, incomingTotal: 0 })).toBe(3)
    expect(appBadge({ unreadTotal: 2, incomingTotal: 1 })).toBe(3)
    // Nothing to say, or nonsense: no badge (the dot in the app still shows it).
    expect(appBadge({ unreadTotal: -1, incomingTotal: 0 })).toBe(0)
    expect(appBadge({ unreadTotal: Number.NaN, incomingTotal: 2 })).toBe(0)
  })

  it('is set while there is news and cleared when there is none', async () => {
    const nav = { setAppBadge: vi.fn(async () => {}), clearAppBadge: vi.fn(async () => {}) }
    syncAppBadge(3, nav)
    expect(nav.setAppBadge).toHaveBeenCalledWith(3)
    syncAppBadge(0, nav)
    expect(nav.clearAppBadge).toHaveBeenCalled()
  })

  it('never gets in the way of a browser that has no Badging API or refuses it', () => {
    expect(() => syncAppBadge(2, {})).not.toThrow()
    expect(() => syncAppBadge(0, undefined)).not.toThrow()
    expect(() =>
      syncAppBadge(2, {
        setAppBadge: () => {
          throw new Error('nope')
        },
      }),
    ).not.toThrow()
    expect(() => syncAppBadge(2, { setAppBadge: () => Promise.reject(new Error('nope')) })).not.toThrow()
  })
})

describe('telling the worker what she has read', () => {
  const container = (controller: unknown, active: unknown = null) => ({
    controller,
    ready: Promise.resolve({ active }),
  })

  it('goes to the worker that controls the page', () => {
    const postMessage = vi.fn()
    clearPushThreads([`chat:${CONV}`, `post:${POST}`], container({ postMessage }) as never)
    expect(postMessage).toHaveBeenCalledWith({ type: PUSH_CLEAR_MESSAGE, threads: [`chat:${CONV}`, `post:${POST}`] })
  })

  it('waits for the registration where the page has no worker yet, and says each thread once', async () => {
    const postMessage = vi.fn()
    clearPushThreads([`chat:${CONV}`, `chat:${CONV}`], container(null, { postMessage }) as never)
    await Promise.resolve()
    await Promise.resolve()
    expect(postMessage).toHaveBeenCalledWith({ type: PUSH_CLEAR_MESSAGE, threads: [`chat:${CONV}`] })
  })

  it('does nothing without a worker or without a thread, and never throws', () => {
    expect(() => clearPushThreads([`chat:${CONV}`], undefined)).not.toThrow()
    const postMessage = vi.fn()
    clearPushThreads([], container({ postMessage }) as never)
    expect(postMessage).not.toHaveBeenCalled()
    // A worker on its way out must not break the screen she is on.
    clearPushThreads([`chat:${CONV}`], container({ postMessage: () => { throw new Error('gone') } }) as never)
  })
})

describe('the two sides agree', () => {
  const source = readFileSync(fileURLToPath(new URL('../public/push-sw.js', import.meta.url)), 'utf8')

  it('the worker knows the messages this module sends and hears', () => {
    expect(source).toContain(`'${PUSH_CLEAR_MESSAGE}'`)
    expect(source).toContain(`'${PUSH_SHOWN_MESSAGE}'`)
  })
})
