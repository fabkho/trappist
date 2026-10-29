import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { defineComponent, h } from 'vue'

/**
 * A Feed post's screen and the base's keyboard code (`#layers/ui`, composables/useKeyboardInset.ts) on an installed
 * iPhone app, as WebKit reports it (P0, 2026-10-28: „die App hängt sich auf, wenn ich in die Kommentare gehe“).
 * The post (pages/feed/[id].vue) holds the window for its comment bar from the moment it opens
 * (`useKeyboardViewport(() => true, { pin: true })`), and the base's watcher (`watchStrandedViewport`, always on in
 * WebKit on an iPhone) puts right what iOS 26 leaves behind once the keyboard has gone.
 *
 * What the member saw, in her screen recording: she scrolled to the one comment, the comment bar and its GIF chip went
 * under the screen, „Antworten“ and „…“ did nothing, Back neither, and a moment later the list jumped to its top. No
 * keyboard had been up. The watcher had read a pan iOS reported with the keyboard down and moved the bottom chrome
 * and every sheet down by it (`--viewport-pan`: the bar under the screen, the „…“ sheet rising under it while, as a
 * modal layer, it made the rest of the app inert), then flipped the page to measure it again (the reflow, which puts
 * every scrolled list back to its top). And the post, opened from far down the Feed, held the Feed's scroll: every
 * scroll event on it scrolled the window back there.
 *
 * Here the device is played by hand: WebKit on an iPhone (`-webkit-touch-callout`), the installed app
 * (`display-mode: standalone`) and a visual viewport whose `offsetTop` the test sets. The watcher and the pin keep
 * module state, so each test loads the base afresh.
 */

const HEIGHT = 852
const FEED_SCROLL = 1479

let viewport: EventTarget & { height: number; offsetTop: number; scale: number; width: number; offsetLeft: number }
let scrollY = 0
const scrollTo = vi.fn((options: ScrollToOptions) => {
  scrollY = options.top ?? scrollY
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetModules()
  ;(globalThis as Record<string, unknown>).onUnmounted = vue.onUnmounted
  viewport = Object.assign(new EventTarget(), { height: HEIGHT, offsetTop: 0, scale: 1, width: 393, offsetLeft: 0 })
  Object.defineProperty(window, 'visualViewport', { value: viewport, configurable: true })
  Object.defineProperty(window, 'innerHeight', { value: HEIGHT, configurable: true })
  Object.defineProperty(window, 'innerWidth', { value: 393, configurable: true })
  Object.defineProperty(window, 'scrollY', { get: () => scrollY, configurable: true })
  Object.defineProperty(window, 'scrollX', { get: () => 0, configurable: true })
  window.scrollTo = scrollTo as unknown as typeof window.scrollTo
  vi.stubGlobal('CSS', { supports: (property: string) => property === '-webkit-touch-callout' })
  window.matchMedia = ((query: string) => ({ matches: query.includes('standalone'), media: query })) as unknown as typeof window.matchMedia
  scrollY = FEED_SCROLL
  scrollTo.mockClear()
})

afterEach(() => {
  document.body.innerHTML = ''
  Reflect.deleteProperty(document.body, 'offsetHeight')
  document.documentElement.removeAttribute('style')
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** The post opens from far down the Feed: its pin starts while the window is still where the Feed was. */
async function openPost() {
  const { useKeyboardViewport, watchStrandedViewport } = await import('#layers/ui/app/composables/useKeyboardInset')
  watchStrandedViewport()
  const Post = defineComponent({
    setup() {
      useKeyboardViewport(() => true, { pin: true })
      return () => h('textarea', { id: 'comment' })
    },
  })
  const wrapper = mount(Post, { attachTo: document.body })
  // The router puts the fixed post screen at the top.
  scrollY = 0
  return wrapper
}

/** iOS reports the visual viewport panned by `offsetTop`, and the watcher looks once things are still. */
function iosReports(offsetTop: number) {
  viewport.offsetTop = offsetTop
  viewport.dispatchEvent(new Event('scroll'))
  vi.advanceTimersByTime(2_000)
}

const pan = () => document.documentElement.style.getPropertyValue('--viewport-pan')

describe('a Feed post opened from far down the Feed, no keyboard', () => {
  it('never scrolls the window back to where the Feed was', async () => {
    await openPost()
    window.dispatchEvent(new Event('scroll'))
    vi.advanceTimersByTime(1_000)
    expect(scrollTo.mock.calls.map(([options]) => options.top)).not.toContain(FEED_SCROLL)
  })

  it('keeps the comment bar and the sheets on the screen when iOS reports a pan while she scrolls the comments', async () => {
    await openPost()
    iosReports(140)
    expect(pan()).toBe('')
    iosReports(0)
    expect(pan()).toBe('')
  })

  it('does not flip the page (the list would jump to its top) when the viewport reads shorter', async () => {
    await openPost()
    // The flip lays the page out once with the body hidden: its one read of the body's height.
    let flips = 0
    Object.defineProperty(document.body, 'offsetHeight', { get: () => (flips += 1), configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: HEIGHT - 120, configurable: true })
    viewport.height = HEIGHT - 120
    iosReports(0)
    expect(flips).toBe(0)
  })
})

describe('after a keyboard', () => {
  it('still puts the bar back on the screen when iOS leaves the pan behind (r10), and lets go once iOS does', async () => {
    const wrapper = await openPost()
    const field = wrapper.get('#comment').element as HTMLTextAreaElement
    field.focus()
    vi.advanceTimersByTime(500)
    // iOS panned to the field; the keyboard goes and the pan stays.
    viewport.offsetTop = 140
    field.blur()
    iosReports(140)
    expect(pan()).toBe('140px')
    iosReports(0)
    expect(pan()).toBe('')
    // The keyboard is forgotten once the viewport read clear: the next pan without one is left alone.
    iosReports(140)
    expect(pan()).toBe('')
  })
})
