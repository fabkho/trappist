import type { Locator, Page } from '@playwright/test'

/**
 * Her own face on Karte: her pin, or the group her face has been folded into (it
 * folds like everyone else's, and a group that holds her carries `data-me`).
 * Which of the two it is depends on who else lives near her, so a flow that only
 * needs "she is on the map" waits for either.
 */
export const ownPin = (page: Page): Locator =>
  page.locator('[data-testid="karte.markerMe"], [data-testid="karte.cluster"][data-me]')

/**
 * The deepest zoom on her own city (dev builds put the map on the window): nothing
 * folds there, so every face of the city is its own button.
 */
export async function unfoldAroundMe(page: Page) {
  await page.evaluate(() => (window as unknown as { __trappistMap: { setZoom(z: number): void } }).__trappistMap.setZoom(13))
  await page.getByTestId('karte.locate').click()
}
