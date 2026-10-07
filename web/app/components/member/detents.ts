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
