import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createInbox } from '@/data/inbox'
import { createFeed, dayOf, newBookDraft, newPostId, type BookDraft } from '@/data/feed'
import { useFeedStore } from '@/stores/feed'
import { useSessionStore } from '@/stores/session'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'

/**
 * Book posts through the data layer and the store the screens use (data/feed.ts, stores/feed.ts): a post of each status is
 * written and read back, a call is joined and left with its count and faces, the list of joiners, the composer's submit
 * and the store's join. Every rule and refusal is covered in full by supabase/tests/feed_book_posts_test.sql; the pure helpers
 * are tests/feed-book-pure.test.ts.
 */

const book = { title: 'Homo faber', author: 'Max Frisch', source: null, isbn: null, blurb: null }
const draft = (over: Partial<BookDraft> = {}): BookDraft => ({ ...newBookDraft(), book, ...over })

describe('book posts', () => {
  let ida: Member
  let berit: Member
  let clara: Member
  let dora: Member
  let emil: Member

  beforeAll(async () => {
    ;[ida, berit, clara, dora, emil] = await Promise.all(['Ida Buch', 'Berit Buch', 'Clara Buch', 'Dora Buch', 'Emil Buch'].map((n) => signUpMember(n)))
    for (const m of [ida, berit, clara, dora, emil]) await completeMember(m)
    await connectMembers(ida, berit)
  })
  afterEach(() => closeApp())

  const feed = (m: Member) => createFeed(m.client)

  it('writes a post of each status and reads it back with only that status’s fields', async () => {
    const reading = await feed(ida).createBook(newPostId(), 'all', 'Langsam, aber gern.', draft({ page: '120', pageCount: '380' }))
    expect(reading.error).toBeNull()
    expect(reading.data).toMatchObject({ kind: 'book', body: 'Langsam, aber gern.', mine: true, poll: null })
    expect(reading.data!.book).toMatchObject({ status: 'reading', title: 'Homo faber', author: 'Max Frisch', progressPage: 120, pageCount: 380, rating: null, joined: false, joinCount: 0 })

    const finished = (await feed(ida).createBook(newPostId(), 'all', '', draft({ status: 'finished', rating: 4, verdict: 'Ein Thriller.' }))).data!
    expect(finished.body).toBe('')
    expect(finished.book).toMatchObject({ status: 'finished', rating: 4, verdict: 'Ein Thriller.', progressPage: null })

    const quote = (await feed(ida).createBook(newPostId(), 'friends', 'Der letzte Satz.', draft({ status: 'quote', quote: 'Das ist ein zu weites Feld.', quotePage: '299' }))).data!
    expect(quote.visibility).toBe('friends')
    expect(quote.book).toMatchObject({ status: 'quote', quote: 'Das ist ein zu weites Feld.', quotePage: 299 })
    // A friend reads it, a stranger does not.
    expect((await feed(berit).post(quote.id)).data!.book!.quote).toBe('Das ist ein zu weites Feld.')
    expect((await feed(clara).post(quote.id)).error).toBe('Diesen Beitrag gibt es nicht mehr.')

    const next = (await feed(ida).createBook(newPostId(), 'all', '', draft({ status: 'next' }))).data!
    expect(next.book!.status).toBe('next')
  })

  it('refuses a book post the database does not take, in German', async () => {
    const made = await feed(ida).createBook(newPostId(), 'all', '', draft({ status: 'quote', quote: '' }))
    expect(made.error).toBe('Schreib eine Stelle mit höchstens 400 Zeichen.')
    expect((await feed(ida).createBook(newPostId(), 'all', '', draft({ page: '500', pageCount: '300' }))).error).toMatch(/Seitenzahlen/)
  })

  it('joins and leaves a call: the count, the faces, the list, never her own call', async () => {
    const starts = dayOf(new Date(Date.now() + 14 * 24 * 3600_000))
    const call = (await feed(ida).createBook(newPostId(), 'all', 'Wer liest mit?', draft({ status: 'buddy', startsOn: starts }))).data!
    expect(call.book).toMatchObject({ status: 'buddy', startsOn: starts, joined: false, joinCount: 0 })

    expect((await feed(ida).joinBook(call.id)).error).toBe('Du liest bei deinem eigenen Aufruf ohnehin mit.')
    const joined = await feed(berit).joinBook(call.id)
    expect(joined.data).toMatchObject({ joined: true, joinCount: 1 })
    expect(joined.data!.joiners.map((j) => j.name)).toEqual(['Berit Buch'])
    // Twice is the same.
    expect((await feed(berit).joinBook(call.id)).data!.joinCount).toBe(1)
    await feed(clara).joinBook(call.id)

    const seen = (await feed(ida).post(call.id)).data!.book!
    expect(seen).toMatchObject({ joined: false, joinCount: 2 })
    expect((await feed(ida).bookJoiners(call.id)).data!.map((j) => j.name)).toEqual(['Berit Buch', 'Clara Buch'])

    const left = await feed(berit).leaveBook(call.id)
    expect(left.data).toMatchObject({ joined: false, joinCount: 1 })
    expect((await feed(berit).leaveBook(call.id)).data!.joinCount).toBe(1)

    // Not a call: no join, no list.
    const reading = (await feed(ida).createBook(newPostId(), 'all', '', draft())).data!
    expect((await feed(berit).joinBook(reading.id)).error).toBe('Diesen Beitrag gibt es nicht mehr.')
    expect((await feed(berit).bookJoiners(reading.id)).error).toBe('Diesen Beitrag gibt es nicht mehr.')
  })

  describe('a call\'s group', () => {
    const call = async () => (await feed(ida).createBook(newPostId(), 'all', '', draft({ status: 'buddy' }))).data!
    /** Her open invitations to the call (the members are shared by the tests, so only this call's). */
    const invitations = async (m: Member, postId: string) => (await createInbox(m.client).inbox()).data!.invitations.filter((i) => i.postId === postId)

    it('is made by its author once somebody is dabei, invites the joiners and adds nobody', async () => {
      const post = await call()
      expect(post.book).toMatchObject({ groupId: null, inGroup: false, invited: false, groupOpen: false })
      // Nobody dabei: nothing to create. A joiner and a stranger cannot create it.
      expect((await feed(ida).createBuddyGroup(post.id)).error).toBe('Erstellen kannst du den Gruppenchat, sobald jemand dabei ist.')
      await feed(berit).joinBook(post.id)
      expect((await feed(berit).createBuddyGroup(post.id)).error).toBe('Diesen Beitrag gibt es nicht mehr.')
      expect((await feed(berit).joinBuddyGroup(post.id)).error).toBe('Diese Gruppe gibt es nicht mehr.')

      const made = await feed(ida).createBuddyGroup(post.id)
      expect(made.error).toBeNull()
      expect((await feed(ida).createBuddyGroup(post.id)).data).toBe(made.data)

      // She is in; the joiner is invited, not added; a stranger is neither.
      expect((await feed(ida).post(post.id)).data!.book).toMatchObject({ groupId: made.data, inGroup: true, invited: false, groupOpen: true })
      expect((await feed(berit).post(post.id)).data!.book).toMatchObject({ groupId: made.data, inGroup: false, invited: true, groupOpen: true, joined: true })
      expect((await feed(clara).post(post.id)).data!.book).toMatchObject({ inGroup: false, invited: false })
      expect((await feed(clara).joinBuddyGroup(post.id)).error).toBe('Tippe zuerst auf „Ich bin dabei“.')
    })

    it('lists the invitation in Friends and its dot until she answers: „Nicht jetzt“ keeps the button, joining ends it', async () => {
      const post = await call()
      await feed(berit).joinBook(post.id)
      await feed(clara).joinBook(post.id)
      const group = (await feed(ida).createBuddyGroup(post.id)).data!

      const rows = await invitations(berit, post.id)
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ postId: post.id, conversationId: group, bookTitle: 'Homo faber', authorName: 'Ida Buch' })
      // The tab's dot counts it (the members are shared by the tests: compare before and after).
      const before = (await createInbox(berit.client).summary()).data!
      expect(before).toMatchObject({ hasNews: true })
      expect(before.openInvitations).toBeGreaterThanOrEqual(1)

      expect((await feed(berit).dismissBuddyGroupInvite(post.id)).error).toBeNull()
      expect(await invitations(berit, post.id)).toHaveLength(0)
      expect((await createInbox(berit.client).summary()).data!.openInvitations).toBe(before.openInvitations - 1)
      expect((await feed(berit).post(post.id)).data!.book).toMatchObject({ invited: true })

      // Joining answers with the conversation; twice is the same; Ida sees „im Chat“ for her and for nobody else.
      const joined = await feed(clara).joinBuddyGroup(post.id)
      expect(joined.data).toBe(group)
      expect((await feed(clara).joinBuddyGroup(post.id)).data).toBe(group)
      expect(await invitations(clara, post.id)).toHaveLength(0)
      const list = (await feed(ida).bookJoiners(post.id)).data!
      expect(list.map((j) => [j.name, j.inChat])).toEqual([['Berit Buch', false], ['Clara Buch', true]])
      expect((await feed(berit).bookJoiners(post.id)).data!.every((j) => j.inChat === undefined)).toBe(true)

      // The prompt's content: who opened it and who is in (the author not counted).
      const preview = (await feed(berit).buddyGroupPreview(post.id)).data!
      expect(preview).toMatchObject({ conversationId: group, title: 'Homo faber', openedBy: { name: 'Ida Buch' }, memberCount: 1 })
      expect(preview.faces.map((f) => f.name)).toEqual(['Clara Buch'])
      expect((await feed(emil).buddyGroupPreview(post.id)).data).toBeNull()

      // Taking „Ich bin dabei“ back leaves the group.
      expect((await feed(clara).leaveBook(post.id)).data).toMatchObject({ joined: false, inGroup: false, invited: false })
    })

    it('closes and opens the door for new readers (D17), the author only', async () => {
      const post = await call()
      await feed(berit).joinBook(post.id)
      await feed(ida).createBuddyGroup(post.id)
      expect((await feed(berit).setBookChat(post.id, false)).error).toBe('Das darf nur, wer den Aufruf gepostet hat.')
      expect((await feed(ida).setBookChat(post.id, false)).data).toBe(false)
      expect((await feed(berit).post(post.id)).data!.book).toMatchObject({ invited: false, groupOpen: false })
      expect(await invitations(berit, post.id)).toHaveLength(0)
      expect((await feed(berit).joinBuddyGroup(post.id)).error).toBe('Zu diesem Aufruf kommt gerade niemand neu in den Gruppenchat.')
      expect((await feed(ida).setBookChat(post.id, true)).data).toBe(true)
      expect((await feed(berit).post(post.id)).data!.book).toMatchObject({ invited: true, groupOpen: true })
    })

    it('makes one group and invites her exactly once when a join comes at the moment of the creation', async () => {
      for (let round = 0; round < 3; round++) {
        const post = await call()
        await feed(berit).joinBook(post.id)
        const [joined, made] = await Promise.all([feed(dora).joinBook(post.id), feed(ida).createBuddyGroup(post.id)])
        expect(joined.error).toBeNull()
        expect(made.error).toBeNull()
        // One group, however the two interleaved; the second creation answers with the same one.
        expect((await feed(ida).createBuddyGroup(post.id)).data).toBe(made.data)
        const seen = (await feed(dora).post(post.id)).data!.book!
        expect(seen).toMatchObject({ groupId: made.data, invited: true, inGroup: false })
        // Invited once, not twice: one row in Friends, and one conversation behind joining, however often she taps.
        const mine = await invitations(dora, post.id)
        expect(mine).toHaveLength(1)
        const [a, b] = await Promise.all([feed(dora).joinBuddyGroup(post.id), feed(dora).joinBuddyGroup(post.id)])
        expect(a.data).toBe(made.data)
        expect(b.data).toBe(made.data)
        expect((await feed(ida).bookJoiners(post.id)).data!.filter((j) => j.inChat)).toHaveLength(1)
      }
    })
  })

  describe('in the store', () => {
    it('writes a book post through the composer, edits only her words, and joins a call', async () => {
      launchApp(newDevice(), { backend: ida.client })
      await useSessionStore().restore()
      const store = useFeedStore()
      await store.open(ida.id)

      store.openComposer()
      store.setKind('book')
      expect(store.canSubmit).toBe(false)
      expect(store.bookProblem).toBe('book')
      store.composer.book.book = { ...book }
      store.composer.book.status = 'quote'
      expect(store.bookProblem).toBe('quote')
      expect(store.canSubmit).toBe(false)
      store.composer.book.quote = 'Eine Stelle.'
      expect(store.canSubmit).toBe(true)
      expect(await store.submit()).toBe(true)
      expect(store.composer.open).toBe(false)
      expect(store.composer.kind).toBe('text')
      expect(store.composer.book.book).toBeNull()
      const posted = store.posts[0]!
      expect(posted).toMatchObject({ kind: 'book', body: '', mine: true })
      expect(posted.book).toMatchObject({ status: 'quote', quote: 'Eine Stelle.' })

      // Changing it changes her words and nothing else; the words may be empty.
      store.openEdit(posted)
      expect(store.composer.kind).toBe('book')
      expect(store.canSubmit).toBe(true)
      store.setText('Nachgetragen.')
      expect(await store.submit()).toBe(true)
      const edited = store.posts.find((p) => p.id === posted.id)!
      expect(edited.body).toBe('Nachgetragen.')
      expect(edited.editedAt).not.toBeNull()
      expect(edited.book).toMatchObject({ status: 'quote', quote: 'Eine Stelle.' })

      // A call of hers: she cannot join it; Berit can, through her store.
      store.openComposer()
      store.setKind('book')
      store.composer.book.book = { ...book }
      store.composer.book.status = 'buddy'
      expect(await store.submit()).toBe(true)
      const call = store.posts[0]!
      expect(await store.setJoined(call, true)).toBe(false)

      closeApp()
      launchApp(newDevice(), { backend: berit.client })
      await useSessionStore().restore()
      const herStore = useFeedStore()
      await herStore.open(berit.id)
      const shown = herStore.posts.find((p) => p.id === call.id)!
      expect(shown.book).toMatchObject({ joined: false, joinCount: 0 })
      expect(await herStore.setJoined(shown, true)).toBe(true)
      expect(herStore.joiningId).toBeNull()
      expect(herStore.posts.find((p) => p.id === call.id)!.book).toMatchObject({ joined: true, joinCount: 1 })
      await herStore.openJoiners(shown)
      expect(herStore.joinersStatus).toBe('ready')
      expect(herStore.joiners.map((j) => j.name)).toEqual(['Berit Buch'])
      // Her own tap changes the list that is open.
      expect(await herStore.setJoined(herStore.posts.find((p) => p.id === call.id)!, false)).toBe(true)
      await vi_flush()
      expect(herStore.posts.find((p) => p.id === call.id)!.book).toMatchObject({ joined: false, joinCount: 0 })
      herStore.openBook(shown)
      expect(herStore.bookFor?.id).toBe(call.id)
      herStore.closeBook()
      expect(herStore.bookFor).toBeNull()
    })
  })
})

/** Lets the list the store reads again after a tap arrive. */
const vi_flush = () => new Promise<void>((resolve) => setTimeout(resolve, 150))
