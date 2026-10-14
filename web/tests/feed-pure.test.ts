import { describe, expect, it } from 'vitest'
import { isCutOff, previewBody } from '@/components/feed/body'
import { announcementParts, postTime } from '@/components/feed/time'
import { REACTIONS as CHAT_REACTIONS } from '@/data/chat'
import {
  cursorAfter,
  FEED_ERRORS,
  FEED_ERROR_KEYS,
  reactionTotal,
  toFeedPost,
  topReactions,
  translateFeedError,
  withReaction,
  type FeedPost,
  type FeedPostRow,
} from '@/data/feed'
import { REACTIONS } from '@/data/reactions'
import { toRealtimeEvent } from '@/data/realtime'
import { feed } from '@/copy/feed'

/**
 * The Feed's pure rules (data/feed.ts, components/feed/time.ts): the row as the app's post, the reaction counts and
 * their optimistic move, the cursor, how long ago a post was written, the pinned card's headline, the sentences of
 * the database's refusals, and the live event. The database's own rules are supabase/tests/feed_test.sql, the
 * calls against it tests/feed.test.ts.
 */

const client = { storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://img/${path}` } }) }) } }

const row = (extra: Partial<FeedPostRow> = {}): FeedPostRow => ({
  id: 'p1',
  author_id: 'a1',
  author_name: 'Berit Kaiser',
  author_avatar_path: null,
  author_updated_at: null,
  kind: 'text',
  visibility: 'friends',
  body: 'Wer liest mit?',
  created_at: '2026-10-13T10:00:00Z',
  edited_at: null,
  pinned: false,
  hidden: false,
  mine: false,
  can_edit: false,
  my_reaction: null,
  reactions: { '🔥': 2, '❤️': 1 },
  ...extra,
})

const post = (extra: Partial<FeedPostRow> = {}): FeedPost => toFeedPost(client as never, row(extra))

describe('the post row', () => {
  it('becomes the app’s post, with only the reactions it knows', () => {
    const p = post({ reactions: { '🔥': 2, '👍': 5, '❤️': 0 }, my_reaction: '🔥', edited_at: '2026-10-13T11:00:00Z' })
    expect(p).toMatchObject({
      id: 'p1',
      authorId: 'a1',
      authorName: 'Berit Kaiser',
      avatarUrl: null,
      visibility: 'friends',
      body: 'Wer liest mit?',
      editedAt: '2026-10-13T11:00:00Z',
      myReaction: '🔥',
      reactions: { '🔥': 2 },
    })
  })

  it('reads a reaction it does not know as none, and a missing body as empty', () => {
    expect(post({ my_reaction: '👍', body: null, reactions: null })).toMatchObject({ myReaction: null, body: '', reactions: {} })
  })
})

describe('reactions', () => {
  it('are the chat’s six, in the chat’s order', () => {
    expect([...REACTIONS]).toEqual([...CHAT_REACTIONS])
    expect(REACTIONS).toHaveLength(6)
  })

  it('count and sort: the most chosen first, ties in the bar’s order, at most three', () => {
    const p = post({ reactions: { '📚': 1, '❤️': 1, '🔥': 3, '😂': 1 } })
    expect(reactionTotal(p)).toBe(6)
    expect(topReactions(p, REACTIONS)).toEqual(['🔥', '❤️', '😂'])
    expect(topReactions(p, REACTIONS, 1)).toEqual(['🔥'])
  })

  it('move with hers: put, replace, take back', () => {
    const none = post({ reactions: {} })
    const put = withReaction(none, '❤️')
    expect(put).toMatchObject({ myReaction: '❤️', reactions: { '❤️': 1 } })
    const replaced = withReaction(put, '🔥')
    expect(replaced).toMatchObject({ myReaction: '🔥', reactions: { '🔥': 1 } })
    expect(withReaction(replaced, null)).toMatchObject({ myReaction: null, reactions: {} })
    expect(withReaction(replaced, '🔥')).toBe(replaced)
    // Others' counts stay.
    expect(withReaction(post({ reactions: { '🔥': 2 }, my_reaction: '🔥' }), null).reactions).toEqual({ '🔥': 1 })
  })
})

describe('the cursor', () => {
  it('is the last post of a page; an empty page has none', () => {
    expect(cursorAfter([post({ id: 'a', created_at: 't1' }), post({ id: 'b', created_at: 't2' })])).toEqual({ createdAt: 't2', id: 'b' })
    expect(cursorAfter([])).toBeNull()
  })
})

describe('how long ago', () => {
  const now = new Date(2026, 9, 13, 15, 0, 0)
  const at = (h: number, m = 0, day = 13) => new Date(2026, 9, day, h, m, 0).toISOString()

  it('says minutes, hours, yesterday, days, then the date', () => {
    expect(postTime(new Date(now.getTime() - 20_000).toISOString(), now)).toBe(feed.time.now)
    expect(postTime(new Date(now.getTime() - 12 * 60_000).toISOString(), now)).toBe('vor 12 Min')
    expect(postTime(at(12), now)).toBe('vor 3 Std')
    expect(postTime(at(20, 0, 12), now)).toBe(feed.time.yesterday)
    expect(postTime(at(9, 0, 11), now)).toBe('vor 2 Tagen')
    expect(postTime(at(9, 0, 1), now)).toBe('01.10.')
    expect(postTime(new Date(2025, 11, 24, 9).toISOString(), now)).toBe('24.12.2025')
    expect(postTime('not a date', now)).toBe('')
  })
})

describe('the pinned card’s headline', () => {
  it('is the first line when there is a break, else the whole short text, else none', () => {
    expect(announcementParts('Volume 5 im März\nWir lesen am Kamin.')).toEqual({ headline: 'Volume 5 im März', rest: 'Wir lesen am Kamin.' })
    expect(announcementParts('Kurz und gut')).toEqual({ headline: 'Kurz und gut', rest: '' })
    const long = 'x'.repeat(200)
    expect(announcementParts(long)).toEqual({ headline: null, rest: long })
  })
})

describe('the cut body', () => {
  it('reads as one paragraph in the preview, whatever she wrote', () => {
    expect(previewBody('Ein Absatz.\n\nDer zweite.')).toBe('Ein Absatz. Der zweite.')
    expect(previewBody('Zeile eins\nZeile zwei')).toBe('Zeile eins Zeile zwei')
    expect(previewBody('Erst das.\n\n\n   Und dann das.  ')).toBe('Erst das. Und dann das.')
    expect(previewBody('Kein Bruch')).toBe('Kein Bruch')
    expect(previewBody('')).toBe('')
  })

  it('is cut only when the box really overflows, with the browsers’ one-pixel slack', () => {
    expect(isCutOff(1814, 224)).toBe(true)
    expect(isCutOff(224, 224)).toBe(false)
    expect(isCutOff(225, 224)).toBe(false)
    expect(isCutOff(226, 224)).toBe(true)
  })
})

describe('the database’s refusals', () => {
  it('are all worded, in German, and found inside the database’s message', () => {
    expect(FEED_ERROR_KEYS.length).toBe(Object.keys(FEED_ERRORS).length)
    for (const key of FEED_ERROR_KEYS) {
      expect(FEED_ERRORS[key]).toMatch(/\S/)
      expect(translateFeedError(`ERROR: ${key} (P0001)`)).toBe(FEED_ERRORS[key])
    }
    expect(translateFeedError('report_rate_limited')).toMatch(/5 Meldungen/)
    expect(translateFeedError('TypeError: Failed to fetch')).toMatch(/Verbindung|Netz/i)
  })

  it('never use the word Match', () => {
    expect(JSON.stringify([FEED_ERRORS, feed])).not.toMatch(/match/i)
  })
})

describe('feed.new', () => {
  it('is a live event with the post and its author', () => {
    expect(toRealtimeEvent('feed.new', { post_id: 'p', author_id: 'a', visibility: 'all' })).toEqual({
      type: 'feed.new',
      postId: 'p',
      authorId: 'a',
      visibility: 'all',
    })
    expect(toRealtimeEvent('feed.new', { post_id: 'p', author_id: 'a', visibility: 'public' })).toBeNull()
    expect(toRealtimeEvent('feed.new', {})).toBeNull()
  })
})
