/**
 * The card's text in the list (r10-feed-more). A `line-clamp` cuts a long body without a cue of its own, and with
 * the formatting left on a paragraph break lands the cue alone on a line of its own. So the preview is one
 * paragraph — every line break becomes a space — while the expanded body keeps its own formatting
 * (`whitespace-pre-line`). Whether anything was cut is measured, not guessed: `-webkit-line-clamp` keeps the whole
 * text inside the box, so a box that scrolls taller than it shows was cut (Libellus' title, `book/[key].vue`).
 */

/** Her words as the clamped preview reads them: line breaks and blank lines become one space each. */
export function previewBody(body: string): string {
  return body.replace(/\s*\n+\s*/g, ' ').trim()
}

/** Whether a clamped box cut something off — the browsers' one-pixel slack included. */
export function isCutOff(scrollHeight: number, clientHeight: number): boolean {
  return scrollHeight > clientHeight + 1
}
