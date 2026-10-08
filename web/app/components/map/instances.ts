/**
 * How many maps this page load has made. Karte stays in memory across tab
 * switches (`definePageMeta({ keepalive: true })`), so going to another tab and
 * back must leave this number alone; the canvas puts its own on the container as
 * `data-map-instance`, which the flows read (e2e/map.spec.ts).
 */
let made = 0

export function nextInstance(): number {
  return ++made
}
