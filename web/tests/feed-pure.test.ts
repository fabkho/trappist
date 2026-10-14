import { describe, expect, it } from 'vitest'
import { isCutOff, previewBody } from '@/components/feed/body'
import { announcementParts, postTime } from '@/components/feed/time'
import { REACTIONS as CHAT_REACTIONS } from '@/data/chat'
import {
  commentTotal,
  cursorAfter,
  FEED_ERRORS,
  FEED_ERROR_KEYS,
  mentionFor,
  reactionTotal,
  replyTargetFor,
  toFeedImages,
  toFeedComment,
  toFeedPost,
  topReactions,
  translateFeedError,
  withCommentBody,
  withoutComment,
  withReaction,
  type FeedComment,
  type FeedCommentRow,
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

  it('carries the photos of a photo post in order, and none for a text post or a row without them', () => {
    const images = [
      { path: 'a1/x.jpg', width: 1200, height: 800, kind: 'image' as const },
      { path: 'a1/y.gif', width: 400, height: 400, kind: 'gif' as const },
    ]
    expect(post({ kind: 'image', body: null, images })).toMatchObject({ kind: 'image', body: '', images })
    expect(post({}).images).toEqual([])
    expect(post({ images: null }).images).toEqual([])
  })

  it('leaves out a photo the database would not send, and reads an unknown kind as a still', () => {
    expect(
      toFeedImages([
        { path: 'a/ok.jpg', width: 10, height: 20, kind: 'image' },
        { path: 'a/bad.jpg', width: 0, height: 20, kind: 'image' },
        { path: 'a/odd.jpg', width: 5, height: 5, kind: 'png' as never },
      ]),
    ).toEqual([
      { path: 'a/ok.jpg', width: 10, height: 20, kind: 'image' },
      { path: 'a/odd.jpg', width: 5, height: 5, kind: 'image' },
    ])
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

describe('feed.comment', () => {
  it('names the post; anything else is no event', () => {
    expect(toRealtimeEvent('feed.comment', { post_id: 'p' })).toEqual({ type: 'feed.comment', postId: 'p' })
    expect(toRealtimeEvent('feed.comment', {})).toBeNull()
  })
})

// ------------------------------------------------------------------- comments (F2)

const commentRow = (extra: Partial<FeedCommentRow> = {}): FeedCommentRow => ({
  id: 'c1',
  parent_id: null,
  author_id: 'a2',
  author_name: 'Anna Berg',
  author_avatar_path: null,
  author_updated_at: null,
  body: 'Ich bin dabei!',
  created_at: '2026-10-13T10:00:00Z',
  edited_at: null,
  deleted: false,
  hidden: false,
  mine: false,
  can_edit: false,
  can_delete: false,
  replies: [],
  ...extra,
})
const thread = (): FeedComment[] => [
  toFeedComment(
    client as never,
    commentRow({
      replies: [commentRow({ id: 'r1', parent_id: 'c1', body: 'Wie schön!' }), commentRow({ id: 'r2', parent_id: 'c1', author_name: 'Clara', body: '@Anna Ich auch' })],
    }),
  ),
  toFeedComment(client as never, commentRow({ id: 'c2', body: 'Und ich?' })),
]

describe('a GIF in a comment', () => {
  const gifRow = () =>
    commentRow({ id: 'g1', body: null, media_url: 'https://static.klipy.com/ii/a/b.webp', media_width: 480, media_height: 288, replies: [commentRow({ id: 'r1', parent_id: 'g1' })] })

  it('is KLIPY’s address with its size, alone or with words; none without both a size and an address', () => {
    expect(toFeedComment(client as never, gifRow())).toMatchObject({ body: '', gif: { url: 'https://static.klipy.com/ii/a/b.webp', width: 480, height: 288 } })
    expect(toFeedComment(client as never, commentRow({ id: 'x' })).gif).toBeNull()
    expect(toFeedComment(client as never, commentRow({ id: 'y', media_url: 'https://static.klipy.com/a.webp' })).gif).toBeNull()
  })

  it('is gone from a tombstone that keeps its replies', () => {
    const out = withoutComment([toFeedComment(client as never, gifRow())], 'g1')
    expect(out[0]).toMatchObject({ id: 'g1', deleted: true, gif: null })
  })
})

describe('the comment row', () => {
  it('becomes the app’s comment with its replies, a missing text as empty', () => {
    const [c] = thread()
    expect(c).toMatchObject({ id: 'c1', parentId: null, authorName: 'Anna Berg', body: 'Ich bin dabei!', deleted: false })
    expect(c!.replies.map((r) => [r.id, r.parentId])).toEqual([['r1', 'c1'], ['r2', 'c1']])
    expect(toFeedComment(client as never, commentRow({ deleted: true, body: null, author_id: null, author_name: null }))).toMatchObject({
      deleted: true,
      body: '',
      authorId: null,
      authorName: '',
    })
  })

  it('the post row carries its comment count (0 for an older database)', () => {
    expect(post({ comment_count: 4 }).commentCount).toBe(4)
    expect(post({}).commentCount).toBe(0)
  })

  it('counts the comments and replies of a thread, tombstones left out', () => {
    expect(commentTotal(thread())).toBe(4)
    expect(commentTotal(withoutComment(thread(), 'c2'))).toBe(3)
  })
})

describe('answering', () => {
  it('a comment is its own parent; a reply hangs under the same one and names the reply it answers', () => {
    const [c] = thread()
    expect(replyTargetFor(c!, null)).toEqual({ parentId: 'c1', replyToId: null, name: 'Anna Berg' })
    expect(replyTargetFor(c!.replies[1]!, c!)).toEqual({ parentId: 'c1', replyToId: 'r2', name: 'Clara' })
  })

  it('the mention is the first name', () => {
    expect(mentionFor('Anna Berg')).toBe('@Anna ')
    expect(mentionFor('  ')).toBe('')
  })
})

describe('a thread before the database answers', () => {
  it('an edit changes the text and says so', () => {
    const out = withCommentBody(thread(), 'r1', 'Neu', '2026-10-13T12:00:00Z')
    expect(out[0]!.replies[0]).toMatchObject({ body: 'Neu', editedAt: '2026-10-13T12:00:00Z' })
    expect(out[0]!.body).toBe('Ich bin dabei!')
  })

  it('a comment without replies goes; with replies it becomes a tombstone that keeps them', () => {
    expect(withoutComment(thread(), 'c2').map((c) => c.id)).toEqual(['c1'])
    const out = withoutComment(thread(), 'c1')
    expect(out[0]).toMatchObject({ id: 'c1', deleted: true, body: '', authorId: null })
    expect(out[0]!.replies).toHaveLength(2)
  })

  it('a tombstone goes with its last reply', () => {
    const tomb = withoutComment(thread(), 'c1')
    expect(withoutComment(withoutComment(tomb, 'r1'), 'r2').map((c) => c.id)).toEqual(['c2'])
    expect(withoutComment(tomb, 'r1')[0]!.replies).toHaveLength(1)
  })
})

describe('the comments’ sentences', () => {
  it('every refusal has one, none says Match', () => {
    for (const key of ['feed_comment_unavailable', 'feed_comment_hidden', 'feed_comment_empty', 'feed_comment_too_long', 'feed_comment_rate_limited', 'feed_comment_parent_invalid', 'report_comment_unavailable']) {
      expect(FEED_ERROR_KEYS).toContain(key)
      expect(translateFeedError(key)).toBe(FEED_ERRORS[key as keyof typeof FEED_ERRORS])
    }
    expect(JSON.stringify(feed.comments)).not.toMatch(/match/i)
  })
})
