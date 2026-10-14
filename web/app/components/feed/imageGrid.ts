/**
 * How the photos of a post lie in its card (docs/plans/feed.md, wave F3; Instagram's layouts — Libellus shows no photos
 * of members, only its cover mosaic, `collections/Mosaic.vue`, two by two on a raised card):
 *
 * - **1** — one picture in its own proportions, held between 4:5 (portrait) and 16:9 (landscape) so a panorama or a
 *   screenshot never makes a sliver or a tower.
 * - **2** — two tall cells side by side (3:2 together, each about 3:4: what a phone takes).
 * - **3** — the first large on the left, the other two stacked on the right (4:3 together).
 * - **4** — two by two, squares.
 *
 * Every cell is `object-fit: cover`; a tap shows the picture whole in the viewer. Pure: the card turns the result into
 * CSS (`aspect-ratio`, `grid-template-*`, `grid-column` / `grid-row` per cell).
 */

export type GridCell = { column: string; row: string }

export type ImageGrid = {
  /** Width over height of the whole grid. */
  aspect: number
  columns: string
  rows: string
  cells: GridCell[]
}

/** The tallest a single picture is drawn (width over height). */
export const SINGLE_MIN_ASPECT = 4 / 5
/** The widest a single picture is drawn. */
export const SINGLE_MAX_ASPECT = 16 / 9

/** A single picture's frame: its own proportions between the two limits; a picture without a size reads as a square. */
export function singleAspect(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1
  return Math.min(SINGLE_MAX_ASPECT, Math.max(SINGLE_MIN_ASPECT, width / height))
}

/** The layout for these photos (at most the first four are laid out); an empty one for none. */
export function gridFor(images: ReadonlyArray<{ width: number; height: number }>): ImageGrid {
  const count = Math.min(images.length, 4)
  switch (count) {
    case 0:
      return { aspect: 1, columns: '1fr', rows: '1fr', cells: [] }
    case 1:
      return { aspect: singleAspect(images[0]!.width, images[0]!.height), columns: '1fr', rows: '1fr', cells: [{ column: '1', row: '1' }] }
    case 2:
      return {
        aspect: 3 / 2,
        columns: '1fr 1fr',
        rows: '1fr',
        cells: [
          { column: '1', row: '1' },
          { column: '2', row: '1' },
        ],
      }
    case 3:
      return {
        aspect: 4 / 3,
        columns: '2fr 1fr',
        rows: '1fr 1fr',
        cells: [
          { column: '1', row: '1 / span 2' },
          { column: '2', row: '1' },
          { column: '2', row: '2' },
        ],
      }
    default:
      return {
        aspect: 1,
        columns: '1fr 1fr',
        rows: '1fr 1fr',
        cells: [
          { column: '1', row: '1' },
          { column: '2', row: '1' },
          { column: '1', row: '2' },
          { column: '2', row: '2' },
        ],
      }
  }
}
