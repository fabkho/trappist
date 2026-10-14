import { afterEach, beforeAll, describe, expect, it } from 'vitest'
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

  beforeAll(async () => {
    ;[ida, berit, clara] = await Promise.all(['Ida Buch', 'Berit Buch', 'Clara Buch'].map((n) => signUpMember(n)))
    for (const m of [ida, berit, clara]) await completeMember(m)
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
