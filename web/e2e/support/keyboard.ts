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
    const viewport = new EventTarget()
    const state = { up: false, height: 0, offsetTop: 0 }
    const height = () => (state.up ? state.height : window.innerHeight)
    Object.defineProperties(viewport, {
      width: { get: () => window.innerWidth },
      height: { get: height },
      offsetLeft: { get: () => 0 },
      offsetTop: { get: () => (state.up ? state.offsetTop : 0) },
      pageLeft: { get: () => window.scrollX },
      pageTop: { get: () => window.scrollY + (state.up ? state.offsetTop : 0) },
      scale: { get: () => 1 },
    })
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => viewport })
    Object.defineProperty(window, '__keyboard', {
      value: {
        /** The keyboard (with the accessory pill) up, `visible` px of the page left in view, panned down by `offsetTop`. */
        show(visible: number, offsetTop = 0) {
          const resized = !state.up || state.height !== visible
          const panned = (state.up ? state.offsetTop : 0) !== offsetTop
          Object.assign(state, { up: true, height: visible, offsetTop })
          if (resized) viewport.dispatchEvent(new Event('resize'))
          if (panned) viewport.dispatchEvent(new Event('scroll'))
        },
        hide() {
          Object.assign(state, { up: false, height: 0, offsetTop: 0 })
          viewport.dispatchEvent(new Event('resize'))
        },
      },
    })
  })
}

/** Raises the fake keyboard (fakeKeyboard): `visible` px left in view, the visual viewport panned by `offsetTop`. */
export async function showKeyboard(page: Page, visible: number, offsetTop = 0): Promise<void> {
  await page.evaluate(([v, o]) => (window as unknown as { __keyboard: { show(v: number, o: number): void } }).__keyboard.show(v!, o!), [visible, offsetTop])
}
