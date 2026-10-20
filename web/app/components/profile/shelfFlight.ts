/**
 * A book onto her shelf (docs/MOTION.md, "A book onto the shelf"): on Mein Profil a „+“ opens the book
 * search right there, and the book she picks takes its place on the shelf at once. The suggestion's cover
 * flies from its row in the leaving palette into its place over `sheet` on the `sheet` curve, the places
 * after it on that shelf move aside over `standard`, and once it has landed its title and label (and the cover's light)
 * fade in under it over `standard`. A title taken as typed has no cover to fly: its place arrives (fades in
 * and rises `xs`) instead. Reduce Motion: the new place fades in where it is, nothing moves.
 *
 * A FLIP with the Web Animations API: the places are measured before the shelf changes (`shelfPlaces`) and
 * after (`flyOntoShelf`, called once the new book is drawn), and each moves from where it was. Every value
 * is a token (`durationToken`, `easingToken`); nothing here waits for an animation to finish to be right:
 * cancelled or not, the shelf is the shelf.
 */
import { durationToken, easingToken, prefersReducedMotion } from '#layers/ui/app/utils/motion'

/** Each place on the shelf carries its name in `data-shelf` (ProfileBody.vue). */
const PLACE = '[data-shelf]'
/** A cover's sheet (UiCover): the image or cloth, without its light. */
const COVER = '[data-cover]'
/** Over the leaving palette (z 50) and its veil. A stacking order, not a length. */
const FLIGHT_LAYER_Z = '60'

/** Where a cover was when it was chosen: its box, and a copy of what it showed. */
export type Departure = { box: DOMRect; copy: HTMLElement }

/** Takes the chosen suggestion's cover while it is still on screen; null when it is not (or there is none). */
export function departureOf(cover: HTMLElement | null): Departure | null {
  if (!cover) return null
  const box = cover.getBoundingClientRect()
  if (box.width === 0 || box.height === 0) return null
  return { box, copy: cover.cloneNode(true) as HTMLElement }
}

/** Where every place on the shelf stands now, by name. */
export function shelfPlaces(shelf: Element | null): Map<string, DOMRect> {
  const places = new Map<string, DOMRect>()
  for (const place of shelf?.querySelectorAll<HTMLElement>(PLACE) ?? []) {
    places.set(place.dataset.shelf!, place.getBoundingClientRect())
  }
  return places
}

let landing: (() => void) | null = null

/**
 * Plays the arrival of the place named `key` on `shelf`, the shelf already drawn with it. `before` is
 * `shelfPlaces` from before the change; `from` the chosen cover (`departureOf`), or null.
 */
export function flyOntoShelf(shelf: Element | null, key: string, before: Map<string, DOMRect>, from: Departure | null): void {
  // A flight still in the air lands at once.
  landing?.()
  const target = shelf?.querySelector<HTMLElement>(`[data-shelf="${CSS.escape(key)}"]`)
  if (!shelf || !target) return
  const standard = { duration: durationToken('standard'), easing: easingToken('standard') }

  if (prefersReducedMotion()) {
    target.animate([{ opacity: 0 }, { opacity: 1 }], standard)
    return
  }

  // The places that were there already move from where they stood.
  for (const place of shelf.querySelectorAll<HTMLElement>(PLACE)) {
    if (place === target) continue
    const was = before.get(place.dataset.shelf!)
    if (!was) continue
    const now = place.getBoundingClientRect()
    const dx = was.left - now.left
    const dy = was.top - now.top
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue
    place.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], standard)
  }

  const sheet = target.querySelector<HTMLElement>(COVER)
  const to = sheet?.getBoundingClientRect()
  if (!from || !sheet || !to || to.width === 0) {
    // Nothing to fly (a title as typed): the place arrives, as anything does once its data has come.
    const rise = getComputedStyle(document.documentElement).getPropertyValue('--spacing-xs').trim() || '0px'
    target.animate([{ opacity: 0, transform: `translateY(${rise})` }, { opacity: 1, transform: 'none' }], standard)
    return
  }

  // The copy of the chosen cover, laid out at the place's size and moved back to where it was chosen.
  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.dataset.testid = 'profile.addFlight'
  Object.assign(layer.style, {
    position: 'fixed',
    left: `${to.left}px`,
    top: `${to.top}px`,
    width: `${to.width}px`,
    height: `${to.height}px`,
    zIndex: FLIGHT_LAYER_Z,
    pointerEvents: 'none',
    transformOrigin: '0 0',
  })
  Object.assign(from.copy.style, { width: '100%', height: '100%', borderRadius: getComputedStyle(sheet).borderRadius })
  layer.append(from.copy)
  document.body.append(layer)

  // The place itself waits under it, unseen, until the cover has landed.
  target.style.opacity = '0'
  const scale = from.box.width / to.width
  const flight = layer.animate(
    [
      { transform: `translate(${from.box.left - to.left}px, ${from.box.top - to.top}px) scale(${scale})` },
      { transform: 'none' },
    ],
    { duration: durationToken('sheet'), easing: easingToken('sheet') },
  )

  let done = false
  const land = () => {
    if (done) return
    done = true
    if (landing === land) landing = null
    flight.cancel()
    layer.remove()
    target.style.opacity = ''
  }
  landing = land
  flight.finished.then(
    () => {
      if (done) return
      // Landed: the place (its title, its label, the cover's light) fades in under the copy, which then goes.
      target.style.opacity = ''
      target.animate([{ opacity: 0 }, { opacity: 1 }], standard).finished.then(land, land)
    },
    land,
  )
}
