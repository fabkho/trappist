import type { Page } from '@playwright/test'

/**
 * An iOS keyboard for the flows (WebKit in Playwright has none): `window.visualViewport` is replaced, before the
 * app starts, by one whose `height` and `offsetTop` the flow sets, firing `resize` and `scroll` as iOS does. The
 * layout viewport keeps its height, as on iOS, so whatever stands on the keyboard (useKeyboardViewport) has to lift
 * itself, and a pan (`offsetTop`) moves what the member sees down the layout viewport: a layer stands right on the
 * keyboard when its bottom is at `offsetTop + height` (utils/keyboard.ts, readViewport).
 */
export async function fakeKeyboard(page: Page): Promise<void> {
  await page.addInitScript(() => {
    // WebKit on an iPhone, as far as the app asks (`-webkit-touch-callout`, which only iOS knows): the iOS-only
    // paths of the keyboard reader and the viewport watcher (composables/useKeyboardInset.ts) run too.
    const supports = CSS.supports.bind(CSS)
    CSS.supports = ((...args: [string, string?]) =>
      /-webkit-touch-callout/.test(args[0]) ? true : supports(...(args as [string, string]))) as typeof CSS.supports
    const viewport = new EventTarget()
    const state = { up: false, height: 0, offsetTop: 0 }
    const height = () => (state.up ? state.height : window.innerHeight)
    Object.defineProperties(viewport, {
      width: { get: () => window.innerWidth },
      height: { get: height },
      offsetLeft: { get: () => 0 },
      offsetTop: { get: () => state.offsetTop },
      pageLeft: { get: () => window.scrollX },
      pageTop: { get: () => window.scrollY + state.offsetTop },
      scale: { get: () => 1 },
    })
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => viewport })
    Object.defineProperty(window, '__keyboard', {
      value: {
        /** The keyboard (with the accessory pill) up, `visible` px of the page left in view, panned down by `offsetTop`. */
        show(visible: number, offsetTop = 0) {
          const resized = !state.up || state.height !== visible
          const panned = state.offsetTop !== offsetTop
          Object.assign(state, { up: true, height: visible, offsetTop })
          if (resized) viewport.dispatchEvent(new Event('resize'))
          if (panned) viewport.dispatchEvent(new Event('scroll'))
        },
        /** The keyboard down; `offsetTop` > 0 is a pan iOS 26 left behind (Apple Developer Forums 800125). */
        hide(offsetTop = 0) {
          const panned = state.offsetTop !== offsetTop
          Object.assign(state, { up: false, height: 0, offsetTop })
          viewport.dispatchEvent(new Event('resize'))
          if (panned) viewport.dispatchEvent(new Event('scroll'))
        },
      },
    })
  })
}

/** Raises the fake keyboard (fakeKeyboard): `visible` px left in view, the visual viewport panned by `offsetTop`. */
export async function showKeyboard(page: Page, visible: number, offsetTop = 0): Promise<void> {
  await page.evaluate(([v, o]) => (window as unknown as { __keyboard: { show(v: number, o: number): void } }).__keyboard.show(v!, o!), [visible, offsetTop])
}

/** Lowers the fake keyboard (fakeKeyboard), leaving the visual viewport panned by `offsetTop`. */
export async function hideKeyboard(page: Page, offsetTop = 0): Promise<void> {
  await page.evaluate((o) => (window as unknown as { __keyboard: { hide(o: number): void } }).__keyboard.hide(o), offsetTop)
}
