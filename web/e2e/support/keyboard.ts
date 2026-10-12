import type { Page } from '@playwright/test'

/**
 * An iPhone's keyboard, as far as a desktop WebKit can stand in for it. Playwright's WebKit raises no
 * keyboard, so the visual viewport never shrinks: `simulateKeyboard` (before the page loads) swaps
 * `window.visualViewport` for one whose height is the window's minus the keyboard's, which is all the UI
 * layer's `useKeyboardViewport` reads (iOS lays the keyboard over the page: the layout viewport keeps
 * its height, utils/keyboard.ts). `setKeyboard` moves it. With `draw`, a grey keyboard and iOS 26's form
 * accessory bar (the floating pill, ‹ › ✓) are painted over the page, for the screenshots only: they take
 * no taps and no part in any assertion.
 *
 * What this cannot say: whether iOS counts the accessory bar in `visualViewport.height` on a given
 * version, how its pan and its keyboard curve look, what the QuickType bar suggests. That is a phone.
 */

/** iPhone 15 / 16 in portrait, measured: the keyboard with the QuickType row (pt). */
export const KEYBOARD_HEIGHT = 334
/** iOS 26's form accessory bar: its height and the gap above the keyboard (pt), what UiSheet keeps free (`--size-keyboard-accessory`). */
export const ACCESSORY = 56

export async function simulateKeyboard(page: Page, { draw = false }: { draw?: boolean } = {}): Promise<void> {
  await page.addInitScript((drawn) => {
    const target = new EventTarget()
    let keyboard = 0
    const fake = {
      get height() {
        return window.innerHeight - keyboard
      },
      get width() {
        return window.innerWidth
      },
      offsetTop: 0,
      offsetLeft: 0,
      pageTop: 0,
      pageLeft: 0,
      scale: 1,
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
    }
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake })

    let paint: () => void = () => {}
    if (drawn) {
      addEventListener('DOMContentLoaded', () => {
        const board = document.createElement('div')
        board.style.cssText =
          'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;pointer-events:none;background:#d1d4dc;border-radius:12px 12px 0 0;display:none'
        const pill = document.createElement('div')
        pill.style.cssText =
          'position:fixed;left:8px;right:8px;z-index:2147483647;pointer-events:none;height:48px;border-radius:24px;background:rgb(250 248 244 / 0.82);backdrop-filter:blur(14px);box-shadow:0 1px 6px rgb(0 0 0 / 0.15);display:none;font:20px system-ui;color:#222;align-items:center;justify-content:space-between;padding:0 24px'
        pill.innerHTML = '<span>⌃ ⌄</span><span>✓</span>'
        document.documentElement.append(board, pill)
        paint = () => {
          board.style.display = pill.style.display = keyboard ? '' : 'none'
          if (keyboard) {
            board.style.height = `${keyboard}px`
            pill.style.bottom = `${keyboard + 8}px`
            pill.style.display = 'flex'
          }
        }
        paint()
      })
    }
    Object.defineProperty(window, '__setKeyboard', {
      value: (height: number) => {
        keyboard = height
        paint()
        target.dispatchEvent(new Event('resize'))
      },
    })
  }, draw)
}

/** Raises (or with 0 lowers) the simulated keyboard. */
export async function setKeyboard(page: Page, height: number): Promise<void> {
  await page.evaluate((px) => (window as unknown as { __setKeyboard: (h: number) => void }).__setKeyboard(px), height)
}

/**
 * A drag of the finger on `selector`: a `touchstart` and `touchmove`s `dy` px apart, as the browser would send
 * them (Playwright's touchscreen has no swipe). Resolves when the events are dispatched.
 */
export async function dragOn(page: Page, selector: string, dy: number): Promise<void> {
  await page.evaluate(
    ([sel, delta]) => {
      const el = document.querySelector(sel as string)!
      const box = el.getBoundingClientRect()
      const x = box.left + box.width / 2
      const y = box.top + box.height / 2
      const send = (type: string, clientY: number) => {
        const event = new Event(type, { bubbles: true, cancelable: true })
        const touch = { identifier: 1, target: el, clientX: x, clientY, pageX: x, pageY: clientY }
        Object.defineProperty(event, 'touches', { value: type === 'touchend' ? [] : [touch] })
        el.dispatchEvent(event)
      }
      send('touchstart', y)
      send('touchmove', y + (delta as number) / 2)
      send('touchmove', y + (delta as number))
      send('touchend', y + (delta as number))
    },
    [selector, dy] as const,
  )
}
