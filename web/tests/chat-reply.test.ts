import { describe, expect, it } from 'vitest'
import {
  AXIS_PX,
  AXIS_RATIO,
  EDGE_PX,
  REPLY_MAX,
  REPLY_THRESHOLD,
  canStartSwipe,
  gestureAxis,
  oneline,
  quoteName,
  quotePreview,
  replyArmed,
  replyProgress,
  replyTravel,
} from '../app/components/chat/reply'

// The chat's pure reply rules (docs/parity.md, Chat, "Antworten"): the swipe
// that arms a reply and the words a quote shows. The gesture itself (the
// pointer events, the bubble that follows the finger) is `ChatMessage.vue`'s and
// is driven in the e2e flow; what is decided here is arithmetic.

describe('the swipe', () => {
  it('starts anywhere but in the back-swipe edge', () => {
    expect(canStartSwipe(0)).toBe(false)
    expect(canStartSwipe(EDGE_PX)).toBe(false)
    expect(canStartSwipe(EDGE_PX + 1)).toBe(true)
    expect(canStartSwipe(200)).toBe(true)
  })

  it('has no direction until the finger has clearly gone somewhere', () => {
    expect(gestureAxis(0, 0)).toBe('none')
    expect(gestureAxis(AXIS_PX - 1, AXIS_PX - 1)).toBe('none')
    expect(gestureAxis(AXIS_PX, 0)).toBe('horizontal')
    expect(gestureAxis(0, AXIS_PX)).toBe('vertical')
    expect(gestureAxis(6, 40)).toBe('vertical')
  })

  it('keeps the thread scrolling: only a clearly rightward finger is the swipe\'s', () => {
    // A thumb that scrolls wanders sideways as it goes, and a finger to the left never answers.
    expect(gestureAxis(-AXIS_PX, 0)).toBe('vertical')
    expect(gestureAxis(-60, 4)).toBe('vertical')
    expect(gestureAxis(AXIS_PX, AXIS_PX - 1)).toBe('vertical')
    expect(gestureAxis(40, 30)).toBe('vertical')
    // Right enough to be a swipe.
    expect(gestureAxis(40, 6)).toBe('horizontal')
    expect(gestureAxis(AXIS_PX, 0)).toBe('horizontal')
    expect(gestureAxis(60, 39)).toBe('horizontal')
    expect(gestureAxis(60, 41)).toBe('vertical')
    // The ratio is the rule, not a magic number.
    expect(gestureAxis(REPLY_THRESHOLD, REPLY_THRESHOLD / AXIS_RATIO - 1)).toBe('horizontal')
    expect(gestureAxis(REPLY_THRESHOLD, REPLY_THRESHOLD / AXIS_RATIO + 1)).toBe('vertical')
  })

  it('answers only past the threshold', () => {
    expect(replyArmed(0)).toBe(false)
    expect(replyArmed(REPLY_THRESHOLD - 1)).toBe(false)
    expect(replyArmed(REPLY_THRESHOLD)).toBe(true)
    expect(replyArmed(REPLY_THRESHOLD * 3)).toBe(true)
  })

  it('pulls the bubble with the finger, and no further', () => {
    expect(replyTravel(-40)).toBe(0)
    expect(replyTravel(0)).toBe(0)
    expect(replyTravel(30)).toBe(30)
    expect(replyTravel(REPLY_THRESHOLD)).toBe(REPLY_THRESHOLD)
    // Past the threshold the pull has done its job: a third of the rest, never more than the cap.
    expect(replyTravel(REPLY_THRESHOLD + 30)).toBe(REPLY_THRESHOLD + 10)
    expect(replyTravel(500)).toBe(REPLY_MAX)
  })

  it('has the arrow there by the time letting go would answer', () => {
    expect(replyProgress(0)).toBe(0)
    expect(replyProgress(REPLY_THRESHOLD / 2)).toBe(0.5)
    expect(replyProgress(REPLY_THRESHOLD)).toBe(1)
    expect(replyProgress(REPLY_THRESHOLD * 2)).toBe(1)
  })
})

describe('the words a quote shows', () => {
  it('keeps what she wrote on one line', () => {
    expect(oneline('Hallo   Bea,\n\nwie geht es dir? ')).toBe('Hallo Bea, wie geht es dir?')
    expect(oneline('\n\n  ')).toBe('')
  })

  it('is her words for a text', () => {
    expect(quotePreview({ kind: 'text', body: 'Hallo   Bea,\nwie geht es dir?', media: null })).toBe(
      'Hallo Bea, wie geht es dir?',
    )
  })

  it('names the kind of message for what is not words', () => {
    expect(quotePreview({ kind: 'media', body: '', media: { kind: 'voice', removed: false } })).toBe('🎤 Sprachnachricht')
    expect(quotePreview({ kind: 'media', body: '', media: { kind: 'gif', removed: false } })).toBe('GIF')
    expect(quotePreview({ kind: 'media', body: '', media: { kind: 'image', removed: false } })).toBe('Foto')
  })

  it('says what happened to a picture or a recording whose sender is gone', () => {
    expect(quotePreview({ kind: 'media', body: '', media: { kind: 'voice', removed: true } })).toBe('Sprachnachricht entfernt')
    expect(quotePreview({ kind: 'media', body: '', media: { kind: 'gif', removed: true } })).toBe('GIF entfernt')
    expect(quotePreview({ kind: 'media', body: '', media: { kind: 'image', removed: true } })).toBe('Foto entfernt')
  })

  it('shows a shared number as it was shared, and says when it is gone', () => {
    expect(quotePreview({ kind: 'phone_share', body: '+4915123456789', media: null })).toBe('+4915123456789')
    expect(quotePreview({ kind: 'phone_share', body: '', media: null })).toBe('Nicht mehr verfügbar')
  })

  it('calls her own message "Du" and hers by her name', () => {
    expect(quoteName(true, 'Berit')).toBe('Du')
    expect(quoteName(false, 'Berit')).toBe('Berit')
  })
})
