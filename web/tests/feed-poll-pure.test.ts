import { describe, expect, it } from 'vitest'
import { pollEndLabel } from '@/components/feed/time'
import {
  blankPollOption,
  defaultEnd,
  draftOfPoll,
  endParts,
  endsAtOf,
  newPollDraft,
  optionText,
  pollDraftProblem,
  pollLeaders,
  pollPayload,
  pollPercent,
  toFeedPoll,
  toFeedPollVoters,
  toggleChoice,
  translateFeedError,
  withVote,
  type FeedPoll,
  type FeedPollRow,
  type PollDraft,
} from '@/data/feed'

/**
 * The poll's pure rules (data/feedPoll.ts, components/feed/time.ts): the row as the app's poll, the percent and the leaders,
 * the tick, the draft in the composer with its checks and its payload, and the end time's words. Every rule of who sees what is
 * the database's: supabase/tests/feed_polls_test.sql; the calls are tests/feed-polls.test.ts.
 */

const client = { storage: { from: () => ({ getPublicUrl: (path: string) => ({ data: { publicUrl: `https://img/${path}` } }) }) } }

const row = (extra: Partial<FeedPollRow> = {}): FeedPollRow => ({
  question: 'Was lesen wir?',
  multi: false,
  ends_at: null,
  closed: false,
  voted: false,
  my_options: [],
  results: false,
  voters: null,
  locked: null,
  options: [
    { id: 'b', position: 1, label: null, book: { title: 'Emma', author: 'Jane Austen', cover: 'books/0123456789abcdef0123456789abcdef.jpg' }, count: null },
    { id: 'a', position: 0, label: 'Middlemarch', book: null, count: null },
  ],
  ...extra,
})
const poll = (extra: Partial<FeedPollRow> = {}): FeedPoll => toFeedPoll(client as never, row(extra))!

const NOW = new Date(2026, 9, 14, 12, 0)
const draft = (extra: Partial<PollDraft> = {}): PollDraft => ({
  ...newPollDraft(),
  question: 'Wer liest mit?',
  options: [{ ...blankPollOption(), label: 'Ich' }, { ...blankPollOption(), label: 'Du' }],
  ...extra,
})

describe('the poll as the app has it', () => {
  it('orders the options, turns a cover into our URL and keeps the counts hidden as null', () => {
    const p = poll()
    expect(p.options.map((o) => o.id)).toEqual(['a', 'b'])
    expect(p.options[1]!.book).toEqual({ title: 'Emma', author: 'Jane Austen', cover: 'https://img/books/0123456789abcdef0123456789abcdef.jpg' })
    expect(p.options.map((o) => o.count)).toEqual([null, null])
    expect(p.results).toBe(false)
    expect(optionText(p.options[0]!)).toBe('Middlemarch')
    expect(optionText(p.options[1]!)).toBe('Emma')
  })

  it('is no poll for a post of another kind', () => {
    expect(toFeedPoll(client as never, null)).toBeNull()
    expect(toFeedPoll(client as never, undefined)).toBeNull()
  })

  it('lists the voters per option with their faces', () => {
    const groups = toFeedPollVoters(client as never, [
      { option_id: 'a', voters: [{ id: 'm1', name: 'Berit', avatar_path: null, updated_at: null, voted_at: '2026-10-14T10:00:00Z' }] },
      { option_id: 'b', voters: [] },
    ])
    expect(groups[0]!.voters[0]).toMatchObject({ memberId: 'm1', name: 'Berit', avatarUrl: null })
    expect(groups[1]!.voters).toEqual([])
  })
})

describe('the result', () => {
  it('is a share of the voters in whole percent', () => {
    expect(pollPercent(1, 3)).toBe(33)
    expect(pollPercent(2, 3)).toBe(67)
    expect(pollPercent(3, 3)).toBe(100)
    expect(pollPercent(0, 5)).toBe(0)
    expect(pollPercent(null, null)).toBe(0)
    expect(pollPercent(4, 0)).toBe(0)
  })

  it('lights the options in front, and none while nobody voted', () => {
    expect(pollLeaders({ options: poll({ results: true, voters: 0, options: [{ id: 'a', position: 0, label: 'A', book: null, count: 0 }] }).options })).toEqual([])
    const p = poll({
      results: true,
      voters: 3,
      options: [
        { id: 'a', position: 0, label: 'A', book: null, count: 2 },
        { id: 'b', position: 1, label: 'B', book: null, count: 2 },
        { id: 'c', position: 2, label: 'C', book: null, count: 1 },
      ],
    })
    expect(pollLeaders(p)).toEqual(['a', 'b'])
  })

  it('counts her voice in before the database answers', () => {
    const after = withVote(poll({ results: false }), ['a'])
    expect(after).toMatchObject({ voted: true, results: true, voters: 1, myOptions: ['a'] })
    expect(after.options.map((o) => o.count)).toEqual([1, 0])
    // Final: a poll she voted on does not move.
    expect(withVote(after, ['b'])).toBe(after)
  })
})

describe('the tick', () => {
  it('replaces the last one on a single-select poll and takes it back when tapped again', () => {
    expect(toggleChoice({ multi: false }, [], 'a')).toEqual(['a'])
    expect(toggleChoice({ multi: false }, ['a'], 'b')).toEqual(['b'])
    expect(toggleChoice({ multi: false }, ['a'], 'a')).toEqual([])
  })
  it('adds and takes away on a multi-select poll', () => {
    expect(toggleChoice({ multi: true }, ['a'], 'b')).toEqual(['a', 'b'])
    expect(toggleChoice({ multi: true }, ['a', 'b'], 'a')).toEqual(['b'])
  })
})

describe('the draft in the composer', () => {
  it('starts with two empty answers, single select and no end', () => {
    const d = newPollDraft()
    expect(d.options).toHaveLength(2)
    expect(d).toMatchObject({ question: '', multi: false, endsOn: false })
    expect(d.options[0]!.key).not.toBe(d.options[1]!.key)
  })

  it('needs a question and two answers, none the same', () => {
    expect(pollDraftProblem(draft(), NOW)).toBeNull()
    expect(pollDraftProblem(draft({ question: '  ' }), NOW)).toBe('question')
    expect(pollDraftProblem(draft({ question: 'x'.repeat(301) }), NOW)).toBe('question')
    expect(pollDraftProblem(draft({ options: [{ ...blankPollOption(), label: 'Ich' }, blankPollOption()] }), NOW)).toBe('options')
    expect(pollDraftProblem(draft({ options: [{ ...blankPollOption(), label: 'Ja' }, { ...blankPollOption(), label: ' ja ' }] }), NOW)).toBe('duplicate')
    const seven = Array.from({ length: 7 }, (_, i) => ({ ...blankPollOption(), label: `A${i}` }))
    expect(pollDraftProblem(draft({ options: seven }), NOW)).toBe('options')
  })

  it('takes a book as an answer; the same title by another author is another book', () => {
    const emma = (author: string) => ({ ...blankPollOption(), book: { title: 'Emma', author, source: null } })
    expect(pollDraftProblem(draft({ options: [emma('Jane Austen'), { ...blankPollOption(), label: 'Anderes' }] }), NOW)).toBeNull()
    expect(pollDraftProblem(draft({ options: [emma('Jane Austen'), emma('Jane Austen')] }), NOW)).toBe('duplicate')
    expect(pollDraftProblem(draft({ options: [emma('Jane Austen'), emma('Anna Autor')] }), NOW)).toBeNull()
  })

  it('wants an end 5 minutes to 30 days away, once it is on', () => {
    const at = (ms: number) => {
      const d = new Date(NOW.getTime() + ms)
      return endParts(d.toISOString())
    }
    expect(pollDraftProblem(draft({ endsOn: true, ...at(2 * 3600_000) }), NOW)).toBeNull()
    expect(pollDraftProblem(draft({ endsOn: true, ...at(2 * 60_000) }), NOW)).toBe('end')
    expect(pollDraftProblem(draft({ endsOn: true, ...at(31 * 24 * 3600_000) }), NOW)).toBe('end')
    expect(pollDraftProblem(draft({ endsOn: true, day: '', time: '' }), NOW)).toBe('end')
    // Off: whatever day it holds does not matter.
    expect(pollDraftProblem(draft({ endsOn: false, day: '2000-01-01', time: '00:00' }), NOW)).toBeNull()
  })

  it('when she changes a poll only the question and a future end count', () => {
    expect(pollDraftProblem(draft({ options: [blankPollOption(), blankPollOption()] }), NOW, true)).toBeNull()
    expect(pollDraftProblem(draft({ question: '' }), NOW, true)).toBe('question')
    expect(pollDraftProblem(draft({ endsOn: true, day: '2026-10-14', time: '11:00' }), NOW, true)).toBe('end')
    expect(pollDraftProblem(draft({ endsOn: true, day: '2026-10-14', time: '12:01' }), NOW, true)).toBeNull()
  })

  it('reads her local day and time, and offers tomorrow at 18:00', () => {
    expect(endsAtOf('2026-10-15', '18:00')!.getTime()).toBe(new Date(2026, 9, 15, 18, 0).getTime())
    expect(endsAtOf('', '18:00')).toBeNull()
    expect(endsAtOf('2026-10-15', '')).toBeNull()
    expect(defaultEnd(NOW)).toEqual({ day: '2026-10-15', time: '18:00' })
    expect(endParts(new Date(2026, 9, 15, 7, 5).toISOString())).toEqual({ day: '2026-10-15', time: '07:05' })
  })

  it('makes the payload: empty answers left out, a book with the cover our server kept', () => {
    const d = draft({
      multi: true,
      options: [
        { ...blankPollOption(), label: '  Ich  ' },
        blankPollOption(),
        { ...blankPollOption(), book: { title: ' Emma ', author: 'Jane Austen', source: 'https://apple/c.jpg' } },
        { ...blankPollOption(), book: { title: 'Ohne', author: '', source: null } },
      ],
      endsOn: true,
      day: '2026-10-15',
      time: '18:00',
    })
    expect(pollPayload(d, { 'https://apple/c.jpg': 'books/0123456789abcdef0123456789abcdef.jpg' })).toEqual({
      question: 'Wer liest mit?',
      multi: true,
      ends_at: new Date(2026, 9, 15, 18, 0).toISOString(),
      options: [
        { label: 'Ich' },
        { title: 'Emma', author: 'Jane Austen', cover: 'books/0123456789abcdef0123456789abcdef.jpg' },
        { title: 'Ohne', author: null, cover: null },
      ],
    })
    expect(pollPayload(draft()).ends_at).toBeNull()
    // A cover that could not be kept: the book stays, without it.
    expect(pollPayload(d, { 'https://apple/c.jpg': null }).options[1]).toMatchObject({ cover: null })
  })

  it('shows the poll she changes as it stands', () => {
    const d = draftOfPoll(poll({ ends_at: new Date(2026, 9, 15, 18, 0).toISOString() }))
    expect(d).toMatchObject({ question: 'Was lesen wir?', endsOn: true, day: '2026-10-15', time: '18:00' })
    expect(d.options.map((o) => o.label || o.book?.title)).toEqual(['Middlemarch', 'Emma'])
    expect(draftOfPoll(poll()).endsOn).toBe(false)
  })
})

describe('when a poll ends, in words', () => {
  it('says today, tomorrow, the weekday within a week, then the date', () => {
    expect(pollEndLabel(new Date(2026, 9, 14, 18, 30).toISOString(), NOW)).toBe('heute, 18:30')
    expect(pollEndLabel(new Date(2026, 9, 15, 9, 5).toISOString(), NOW)).toBe('morgen, 09:05')
    expect(pollEndLabel(new Date(2026, 9, 16, 18, 0).toISOString(), NOW)).toBe('Fr, 18:00')
    expect(pollEndLabel(new Date(2026, 9, 28, 18, 0).toISOString(), NOW)).toBe('28.10., 18:00')
    expect(pollEndLabel(new Date(2027, 0, 5, 18, 0).toISOString(), NOW)).toBe('05.01.2027, 18:00')
    expect(pollEndLabel('nonsense', NOW)).toBe('')
  })
})

describe('the poll refusals', () => {
  it('are worded in German', () => {
    expect(translateFeedError('ERROR: feed_poll_voted')).toMatch(/schon abgestimmt/)
    expect(translateFeedError('feed_poll_locked')).toMatch(/Seit der ersten Stimme/)
    expect(translateFeedError('feed_poll_closed')).toBe('Diese Umfrage ist beendet.')
    expect(translateFeedError('feed_poll_options_invalid')).toMatch(/zwei bis sechs/)
  })
})
