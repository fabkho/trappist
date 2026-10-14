/**
 * The profile sheet's detents (MemberSheet.vue, docs/parity.md Profil-Sheet):
 * the arithmetic of where it stands and when a drag lets it go. Framework-free,
 * so Vitest pins it.
 */

/** `large` as a share of the screen: the map keeps a strip above it. */
export const LARGE = 0.92
/** How far below medium (as a share of medium's height) a released drag closes the sheet. */
export const CLOSE_SHARE = 0.35

/**
 * Medium's height in whole px: the grabber, the head and the action footer
 * (`parts`, measured). Rounded down (a part of a pixel too many would show the
 * top edge of a tile) and never as tall as large, or the two would be one.
 */
export function mediumHeight(parts: readonly number[], viewport: number, large = LARGE): number {
  const height = parts.reduce((sum, part) => sum + part, 0)
  return Math.min(Math.floor(height), Math.floor(viewport * (large - 0.1)))
}

/**
 * Whether a drag released with the sheet's top edge at `top` closes it: when it
 * stands more than `CLOSE_SHARE` of medium's height below medium, from either
 * detent and whatever the speed (Vaul closes a slow drag only on a flick).
 */
export function closesOnRelease(top: number, viewport: number, medium: number, share = CLOSE_SHARE): boolean {
  const below = top - (viewport - medium)
  return below > medium * share
}

/**
 * The dim over the map at the place the sheet stands (`position`, px below large): full at both
 * detents, thinning to nothing over medium's height under medium, as Vaul's own fade does
 * (`fade-from-index` 0). A finger writes it while it drags the sheet below medium, and the sheet
 * writes it back to rest when the finger lets go.
 *
 * The value has to be written, never left to the stylesheet: Vaul hides its overlay as soon as the
 * sheet stands above `fadeFromIndex` (`[data-vaul-overlay][data-vaul-snap-points=true]:not(
 * [data-vaul-snap-points-overlay=true]){opacity:0}` — that is the large detent), so at large the dim
 * lives in the inline opacity alone. r10: a pull at the content's top took the property away instead
 * of writing it and the dim was gone for good, came back the moment the next drag wrote an opacity
 * again — the flicker the owner saw.
 */
export function scrimAt(position: number, mediumPosition: number, mediumHeight: number): number {
  const below = Math.max(0, position - mediumPosition)
  return 1 - Math.min(1, below / Math.max(1, mediumHeight))
}
