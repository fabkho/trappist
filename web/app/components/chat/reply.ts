import { chat } from '~/copy/chat'
import type { MediaKind, MessageKind } from '~/data/chat'

// Answering one message (owner's round r10, "wie bei WhatsApp"): the swipe that
// arms the reply, and the quote that is shown while it is being written and in
// the bubble that was sent. The rules are pure and live here so Vitest can hold
// them (tests/chat-reply.test.ts); `ChatMessage.vue` draws with them, the store
// builds the quotes with them.

/** How far right (px) the finger has to travel before letting go answers. */
export const REPLY_THRESHOLD = 60

/** How far the bubble follows the finger at most (px): a hint, not a move. */
export const REPLY_MAX = 88

/** The left edge of the screen belongs to the back swipe (the browser's or iOS's): a gesture that starts
 *  there is never a reply. */
export const EDGE_PX = 20

/** Before a finger has travelled this far (px) it has no direction yet: a tap or a wobble is no gesture. */
export const AXIS_PX = 8

/** How much more a finger has to go right than up or down before the gesture is the reply's. */
export const AXIS_RATIO = 1.5

/**
 * Which way the finger is going, once it has clearly gone somewhere. Only a
 * clearly **rightward** finger may become a reply — "clearly" because a thumb
 * that scrolls the thread wanders sideways as it goes, and a scroll must never
 * turn into an answer (nor an answer into a scroll): right by `AXIS_RATIO` times
 * the vertical travel, at least `AXIS_PX` far. Everything else — a finger to the
 * left (which can never answer), one that mostly goes up or down — is the
 * thread's, and nothing but a gesture that starts away from the left edge (the
 * back swipe) is looked at at all.
 */
export function gestureAxis(dx: number, dy: number): 'none' | 'horizontal' | 'vertical' {
  if (Math.abs(dx) < AXIS_PX && Math.abs(dy) < AXIS_PX) return 'none'
  return dx >= AXIS_PX && dx > AXIS_RATIO * Math.abs(dy) ? 'horizontal' : 'vertical'
}

/** Whether a finger that came down at `x` may start a reply at all (not in the back-swipe edge). */
export function canStartSwipe(x: number): boolean {
  return x > EDGE_PX
}

/** Whether letting go now would answer: past the threshold. */
export function replyArmed(dx: number): boolean {
  return dx >= REPLY_THRESHOLD
}

/**
 * How far the bubble follows the finger: 1:1 up to the threshold, then a third of
 * it (the pull has done its job), never more than `REPLY_MAX`.
 */
export function replyTravel(dx: number): number {
  if (dx <= 0) return 0
  const direct = Math.min(dx, REPLY_THRESHOLD)
  return Math.min(REPLY_MAX, direct + Math.max(0, dx - REPLY_THRESHOLD) / 3)
}

/** How far the arrow has come, 0 – 1: faded and small at the start, full at the threshold. */
export function replyProgress(dx: number): number {
  return Math.min(1, Math.max(0, dx / REPLY_THRESHOLD))
}

/** What a quote is drawn from: the words, or the kind of message it is. */
export type Quoted = {
  kind: MessageKind
  body: string
  media: { kind: MediaKind; removed: boolean } | null
}

/** A message's words as one line: the quote shows one (or two), whatever she wrote. */
export function oneline(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * What the quote of a message says under its name: her words on one line, or what
 * kind of a message it is — a voice message, a GIF, a photo; a picture or a
 * recording her sender took with her account reads as it does in the thread. A
 * number another member shared and that was cleared with her account is gone.
 */
export function quotePreview(quoted: Quoted): string {
  const media = quoted.media
  if (media) {
    if (media.removed) {
      if (media.kind === 'voice') return chat.voice.bubble.removed
      return media.kind === 'gif' ? chat.media.gifRemoved : chat.media.photoRemoved
    }
    if (media.kind === 'voice') return chat.reply.voice
    return media.kind === 'gif' ? chat.reply.gif : chat.reply.photo
  }
  if (quoted.kind === 'phone_share') return quoted.body === '' ? chat.departed.phoneGone : quoted.body
  return oneline(quoted.body)
}

/** What the quote calls the one who wrote the message it shows. */
export function quoteName(mine: boolean, herName: string): string {
  return mine ? chat.reply.you : herName
}
