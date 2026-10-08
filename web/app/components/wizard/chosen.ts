/**
 * How a book was chosen in the search palette (BookSearchPalette.vue). `keyboard`: with Return (the place it
 * goes back to keeps its focus ring), not tapped. `cover`: the chosen suggestion's cover sheet (`[data-cover]`),
 * still on screen as the palette starts to leave, for a cover that flies on from there (Mein Profil's shelf);
 * null for a title as typed.
 */
export type ChosenHow = { keyboard: boolean; cover: HTMLElement | null }
