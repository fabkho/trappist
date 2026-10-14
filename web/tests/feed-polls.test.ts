import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { blankPollOption, createFeed, newPollDraft, newPostId, type PollDraft } from '@/data/feed'
import { useFeedStore } from '@/stores/feed'
import { useSessionStore } from '@/stores/session'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'

/**
 * Polls through the data layer and the store the screens use (data/feed.ts, stores/feed.ts, wave F4): a poll is written, the result
 * stays hidden until she voted, a vote is final, only the creator reads who voted what, the lock, ending it, the composer's
 * submit and the store's vote. Every rule and refusal is covered in full by supabase/tests/feed_polls_test.sql; the pure helpers
 * are tests/feed-poll-pure.test.ts.
 */

const draft = (question: string, labels: string[], extra: Partial<PollDraft> = {}): PollDraft => ({
  ...newPollDraft(),
  question,
  options: labels.map((label) => ({ ...blankPollOption(), label })),
  ...extra,
})

describe('polls', () => {
  let ida: Member
  let berit: Member
  let clara: Member

  beforeAll(async () => {
    ;[ida, berit, clara] = await Promise.all(['Ida Umfrage', 'Berit Umfrage', 'Clara Umfrage'].map((n) => signUpMember(n)))
    for (const m of [ida, berit, clara]) await completeMember(m)
    await connectMembers(ida, berit)
  })
  afterEach(() => closeApp())

  const feed = (m: Member) => createFeed(m.client)

  it('hides the result until she voted, keeps a vote final, and shows the voters to the creator only', async () => {
    const made = await feed(ida).createPoll(newPostId(), 'all', draft('Welches Buch?', ['Emma', 'Middlemarch']))
    expect(made.error).toBeNull()
    expect(made.data).toMatchObject({ kind: 'poll', body: '', mine: true })
    const id = made.data!.id
    expect(made.data!.poll).toMatchObject({ question: 'Welches Buch?', multi: false, closed: false, voted: false, results: true, locked: false })

    const seen = (await feed(berit).post(id)).data!.poll!
    expect(seen).toMatchObject({ results: false, voters: null, locked: null })
    expect(seen.options.map((o) => o.count)).toEqual([null, null])

    const voted = await feed(berit).vote(id, [seen.options[1]!.id])
    expect(voted.error).toBeNull()
    expect(voted.data).toMatchObject({ voted: true, results: true, voters: 1, myOptions: [seen.options[1]!.id] })
    expect(voted.data!.options.map((o) => o.count)).toEqual([0, 1])

    expect((await feed(berit).vote(id, [seen.options[0]!.id])).error).toBe('Du hast schon abgestimmt. Eine Stimme lässt sich nicht mehr ändern.')
    expect((await feed(clara).vote(id, [seen.options[0]!.id])).data!.voted).toBe(true)

    expect((await feed(berit).pollVoters(id)).error).toBe('Nur wer die Umfrage gestellt hat, sieht, wer was gewählt hat.')
    const voters = (await feed(ida).pollVoters(id)).data!
    expect(voters.map((g) => g.voters.map((v) => v.name))).toEqual([['Clara Umfrage'], ['Berit Umfrage']])
    // The post carries the poll for the post's card, with the result for a member who voted.
    expect((await feed(clara).post(id)).data!.poll!.options.map((o) => o.count)).toEqual([1, 1])
  })

  it('takes several answers on a multi-select poll and none on a single-select one', async () => {
    const single = (await feed(ida).createPoll(newPostId(), 'all', draft('Eine?', ['A', 'B']))).data!
    const o = single.poll!.options
    expect((await feed(berit).vote(single.id, [o[0]!.id, o[1]!.id])).error).toBe('Bei dieser Umfrage zählt nur eine Antwort.')
    expect((await feed(berit).vote(single.id, [])).error).toBe('Wähle mindestens eine Antwort aus.')

    const multi = (await feed(ida).createPoll(newPostId(), 'all', draft('Mehrere?', ['A', 'B', 'C'], { multi: true }))).data!
    const m = multi.poll!.options
    const result = await feed(berit).vote(multi.id, [m[0]!.id, m[2]!.id])
    expect(result.data).toMatchObject({ voters: 1 })
    expect(result.data!.options.map((x) => x.count)).toEqual([1, 0, 1])
  })

  it('locks the question once a vote exists and lets the creator end it, which shows the result to everybody', async () => {
    const post = (await feed(ida).createPoll(newPostId(), 'all', draft('Sperre?', ['Ja', 'Nein']))).data!
    expect((await feed(ida).editPoll(post.id, 'Sperre jetzt?', null)).data!.question).toBe('Sperre jetzt?')
    await feed(berit).vote(post.id, [post.poll!.options[0]!.id])
    expect((await feed(ida).editPoll(post.id, 'Anders?', null)).error).toMatch(/Seit der ersten Stimme/)
    expect((await feed(ida).post(post.id)).data!.poll!.locked).toBe(true)

    expect((await feed(berit).endPoll(post.id)).error).toBe('Diesen Beitrag gibt es nicht mehr.')
    const ended = await feed(ida).endPoll(post.id)
    expect(ended.data).toMatchObject({ closed: true, results: true, voters: 1 })
    expect((await feed(clara).post(post.id)).data!.poll).toMatchObject({ closed: true, results: true, voters: 1 })
    expect((await feed(clara).vote(post.id, [post.poll!.options[1]!.id])).error).toBe('Diese Umfrage ist beendet.')
    expect((await feed(ida).endPoll(post.id)).error).toBe('Diese Umfrage ist beendet.')
  })

  it('refuses a poll with one answer, in German', async () => {
    const made = await feed(ida).createPoll(newPostId(), 'all', draft('Nur eine?', ['Allein']))
    expect(made.error).toBe('Eine Umfrage hat zwei bis sechs verschiedene Antworten.')
  })

  describe('in the store', () => {
    it('writes a poll through the composer, votes, opens the voters and ends it', async () => {
      const device = newDevice()
      launchApp(device, { backend: ida.client })
      await useSessionStore().restore()
      const store = useFeedStore()
      await store.open(ida.id)

      store.openComposer()
      store.setKind('poll')
      expect(store.canSubmit).toBe(false)
      expect(store.pollProblem).toBe('question')
      store.composer.poll.question = 'Im Store?'
      store.composer.poll.options[0]!.label = 'Ja'
      store.composer.poll.options[1]!.label = 'Nein'
      store.setPollEnds(true)
      expect(store.composer.poll.endsOn).toBe(true)
      expect(store.composer.poll.time).toBe('18:00')
      expect(store.canSubmit).toBe(true)
      expect(await store.submit()).toBe(true)
      expect(store.composer.open).toBe(false)
      expect(store.composer.kind).toBe('text')
      const posted = store.posts[0]!
      expect(posted).toMatchObject({ kind: 'poll', mine: true })
      expect(posted.poll!.endsAt).not.toBeNull()

      // Berit votes through her own store.
      closeApp()
      launchApp(newDevice(), { backend: berit.client })
      await useSessionStore().restore()
      const herStore = useFeedStore()
      await herStore.open(berit.id)
      const shown = herStore.posts.find((p) => p.id === posted.id)!
      expect(shown.poll!.results).toBe(false)
      expect(await herStore.vote(shown, [shown.poll!.options[0]!.id])).toBe(true)
      expect(herStore.votingId).toBeNull()
      expect(herStore.posts.find((p) => p.id === posted.id)!.poll).toMatchObject({ voted: true, voters: 1 })
      expect(await herStore.vote(shown, [shown.poll!.options[1]!.id])).toBe(false)
      expect(herStore.actionError).toMatch(/schon abgestimmt/)

      // The creator opens the sheet, ends the poll after the question.
      closeApp()
      launchApp(newDevice(), { backend: ida.client })
      await useSessionStore().restore()
      const mine = useFeedStore()
      await mine.open(ida.id)
      const own = mine.posts.find((p) => p.id === posted.id)!
      await mine.openVoters(own)
      expect(mine.votersStatus).toBe('ready')
      expect(mine.voters.flatMap((g) => g.voters.map((v) => v.name))).toEqual(['Berit Umfrage'])
      mine.ask({ kind: 'endPoll', post: own })
      expect(await mine.confirmEndPoll()).toBe(true)
      expect(mine.posts.find((p) => p.id === posted.id)!.poll!.closed).toBe(true)
      expect(mine.votersFor).toBeNull()
    })
  })
})
