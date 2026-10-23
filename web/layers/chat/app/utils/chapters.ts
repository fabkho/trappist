// How a buddy read is divided into chapters, in plain TypeScript (Vitest drives it in Node): the division by count, with
// grouping, or by pages, as ranges. The server has the same arithmetic (`set_buddy_chapters`); this is what the setup's
// preview draws before it is asked. No words: the app says „Kapitel 1–2“ over a range.

/** One chapter of a plan: the numbers it covers (`from` … `to`), and for a division by pages the pages. */
export interface ChapterRange {
  from: number
  to: number
  startPage?: number
  endPage?: number
}

/** The most chapters a buddy read has (the whole-book thread comes on top). */
export const MAX_CHAPTERS = 100
/** Above this many chapters the setup offers to group them. */
export const GROUPING_ABOVE = 30
/** The largest grouping the setup offers („je 3 zusammen“). */
export const MAX_GROUPING = 3
/** Pages in a part when nothing else is said. */
export const DEFAULT_PAGES_PER_PART = 50
export const MAX_PAGES = 10000

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n)

/** The groupings on offer for a book of `count` chapters: only one chapter each up to 30, then „je 2“ and „je 3“ as well. */
export function groupingsFor(count: number): readonly number[] {
  return whole(count) && count > GROUPING_ABOVE ? [1, 2, 3] : [1]
}

/** `count` chapters, `per` of them together: [1–2], [3–4] … (the last may be shorter). Empty for numbers out of range. */
export function planByCount(count: number, per = 1): ChapterRange[] {
  if (!whole(count) || !whole(per) || count < 1 || count > MAX_CHAPTERS || per < 1 || per > 5) return []
  const ranges: ChapterRange[] = []
  for (let from = 1; from <= count; from += per) ranges.push({ from, to: Math.min(from + per - 1, count) })
  return ranges
}

/** A book of `pageCount` pages in parts of `perPart` pages: chapter 1 is pages 1–50 … Empty for numbers out of range, or above 100 parts. */
export function planByPages(pageCount: number, perPart = DEFAULT_PAGES_PER_PART): ChapterRange[] {
  if (!whole(pageCount) || !whole(perPart) || pageCount < 1 || pageCount > MAX_PAGES || perPart < 1 || perPart > MAX_PAGES) return []
  const parts = Math.ceil(pageCount / perPart)
  if (parts > MAX_CHAPTERS) return []
  return Array.from({ length: parts }, (_, i) => ({
    from: i + 1,
    to: i + 1,
    startPage: i * perPart + 1,
    endPage: Math.min((i + 1) * perPart, pageCount),
  }))
}

/** What is wrong with the numbers typed, or null: `count` outside 1–100, `pages` empty or in more than 100 parts. */
export function planProblem(plan: { from: 'count' | 'pages'; count?: number | null; per?: number | null; pageCount?: number | null }): 'count' | 'pages' | null {
  if (plan.from === 'count') return planByCount(plan.count ?? NaN, plan.per ?? 1).length > 0 ? null : 'count'
  return planByPages(plan.pageCount ?? NaN, plan.per ?? DEFAULT_PAGES_PER_PART).length > 0 ? null : 'pages'
}

/** How many chapters a plan makes (without the whole-book thread). */
export const chaptersIn = (ranges: readonly ChapterRange[]): number => ranges.length

/**
 * Who is „here“ on a chapter: the members whose marker stands on it (the chapter she has read through), never more.
 * The whole-book thread is where those stand who have read the last chapter. `last` is the number of chapters.
 */
export function whoIsAt<Member>(
  chapter: { position: number; kind: 'chapter' | 'end' },
  marks: readonly { memberId: Member; readThrough: number }[],
  last: number,
): Member[] {
  if (chapter.kind === 'end') return last >= 1 ? marks.filter((m) => m.readThrough >= last).map((m) => m.memberId) : []
  return marks.filter((m) => m.readThrough === chapter.position).map((m) => m.memberId)
}
