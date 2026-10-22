import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { messageBookPayload, newBookDraft, type BookDraft } from '@/data/bookMoment'
import { createChat } from '@/data/chat'
import { useChatStore } from '@/stores/chat'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'

/**
 * The book card in a chat message (G7, D10) through the data layer and the store the screens use: `sendBook` posts the
 * card (`send_book`), the other member reads it with the page, a refused card says so in German, the store's job queues
 * the card, keeps the cover first and shows it at once with its words and its quote. The database's own rules (every
 * shape per status, a group, push, export) are `supabase/tests/message_book_test.sql`.
 */

const COVER = 'books/0123456789abcdef0123456789abcdef.jpg'

const draft = (over: Partial<BookDraft> = {}): BookDraft => ({
  ...newBookDraft(),
  book: { title: 'Middlemarch', author: 'George Eliot', source: null, isbn: '978-3-596-90432-3', blurb: null },
  ...over,
})

describe('a book card through the data layer', () => {
  let ida: Member
  let berit: Member
  let nora: Member
  let conversation: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Karte')
    berit = await signUpMember('Berit Karte')
    nora = await signUpMember('Nora Karte')
    for (const m of [ida, berit, nora]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
  })

  it('posts each of the three cards; the other member reads them with their fields', async () => {
    const chat = createChat(ida.client)
    const reading = await chat.sendBook(conversation, messageBookPayload(draft({ page: '120', pageCount: '380' }), COVER), ' Das zieht sich. ', crypto.randomUUID())
    expect(reading.error).toBeNull()
    expect(reading.data).toMatchObject({
      kind: 'book',
      body: 'Das zieht sich.',
      senderId: ida.id,
      book: { status: 'reading', title: 'Middlemarch', cover: COVER, isbn: '9783596904323', progressPage: 120, pageCount: 380 },
    })
    const finished = await chat.sendBook(conversation, messageBookPayload(draft({ status: 'finished', rating: 4, verdict: 'Klüger als ihr Ruf.' }), null), '', crypto.randomUUID())
    expect(finished.data?.book).toMatchObject({ status: 'finished', rating: 4, verdict: 'Klüger als ihr Ruf.', cover: null, progressPage: null })
    const quote = await chat.sendBook(conversation, messageBookPayload(draft({ status: 'quote', quote: 'Ein Satz.', quotePage: '12' }), null), '', crypto.randomUUID())
    expect(quote.data?.book).toMatchObject({ status: 'quote', quote: 'Ein Satz.', quotePage: 12 })

    const page = await createChat(berit.client).messages(conversation)
    const cards = page.data!.messages.filter((m) => m.kind === 'book').map((m) => m.book?.status)
    expect(cards).toEqual(['quote', 'finished', 'reading'])
    // A single one by its id, as the quote of an answer fetches it.
    const one = await createChat(berit.client).message(reading.data!.id)
    expect(one.data?.book?.title).toBe('Middlemarch')
  })

  it('is idempotent on the client id, and refuses what is no card, in German', async () => {
    const chat = createChat(ida.client)
    const key = crypto.randomUUID()
    const first = await chat.sendBook(conversation, messageBookPayload(draft(), null), '', key)
    const again = await chat.sendBook(conversation, messageBookPayload(draft({ page: '5' }), null), 'anders', key)
    expect(again.data?.id).toBe(first.data?.id)

    const bad = await chat.sendBook(conversation, { ...messageBookPayload(draft(), null), status: 'next' as never }, '', crypto.randomUUID())
    expect(bad.error).toBe('Dieser Lesestand konnte nicht gesendet werden. Bitte prüf die Angaben.')
    const long = await chat.sendBook(conversation, messageBookPayload(draft(), null), 'x'.repeat(2001), crypto.randomUUID())
    expect(long.error).toBe('Eine Nachricht darf höchstens 2000 Zeichen lang sein.')
  })

  it('a member who is not in the conversation sends nothing into it', async () => {
    const result = await createChat(nora.client).sendBook(conversation, messageBookPayload(draft(), null), '', crypto.randomUUID())
    expect(result.error).toBe('Dieses Gespräch ist gerade nicht verfügbar.')
  })

  it('keeps the cover of a picked book once, and falls back to none when our server does not answer', async () => {
    // `client.functions` is a getter that makes a new client at every access: the getter is what is replaced.
    const invoke = vi.fn()
    vi.spyOn(ida.client, 'functions', 'get').mockReturnValue({ invoke } as never)
    invoke.mockResolvedValueOnce({ data: { cover: COVER }, error: null } as never)
    expect(await createChat(ida.client).keepCover('https://covers.example/m.jpg')).toBe(COVER)
    expect(invoke).toHaveBeenCalledWith('books', { body: { store: 'https://covers.example/m.jpg' } })
    invoke.mockResolvedValueOnce({ data: { cover: 'https://evil.example/c.jpg' }, error: null } as never)
    expect(await createChat(ida.client).keepCover('https://covers.example/m.jpg')).toBeNull()
    invoke.mockRejectedValueOnce(new Error('offline'))
    expect(await createChat(ida.client).keepCover('https://covers.example/m.jpg')).toBeNull()
    vi.restoreAllMocks()
  })
})

describe('a book card through the store', () => {
  let ida: Member
  let berit: Member
  let conversation: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Store')
    berit = await signUpMember('Berit Store')
    for (const m of [ida, berit]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    closeApp()
  })

  async function opened(as: Member) {
    const device = newDevice()
    launchApp(device, { backend: as.client })
    // The store's save queue sweeps for the lines of closed tabs on a timer; the stand-in's window has none.
    vi.stubGlobal('window', { ...device, addEventListener: () => undefined, removeEventListener: () => undefined, setInterval: () => 0 })
    const store = useChatStore()
    await store.open(conversation)
    store.attach(as.id)
    return store
  }

  it('shows the card at once, keeps the cover first, and swaps in the stored row', async () => {
    const invoke = vi.fn().mockResolvedValue({ data: { cover: COVER }, error: null })
    vi.spyOn(ida.client, 'functions', 'get').mockReturnValue({ invoke } as never)
    const store = await opened(ida)

    const sent = await store.sendBook(draft({ status: 'finished', rating: 5, verdict: 'Wunderbar.', book: { title: 'Emma', author: 'Jane Austen', source: 'https://covers.example/e.jpg', isbn: null, blurb: null } }), '  Unbedingt lesen!  ')
    expect(sent).toBe(true)

    const card = () => store.items.find((i) => i.kind === 'book')!
    expect(card()).toMatchObject({ mine: true, body: 'Unbedingt lesen!', book: { status: 'finished', title: 'Emma', rating: 5, verdict: 'Wunderbar.' } })
    // The cover is our copy's public URL, built from the path the server kept.
    expect(card().book?.cover).toMatch(new RegExp(`/storage/v1/object/public/covers/${COVER}$`))

    await vi.waitFor(() => expect(card().delivery).toBe('sent'))
    expect(card().id).toBeTruthy()
    expect(store.items.filter((i) => i.kind === 'book')).toHaveLength(1)
  })

  it('refuses a draft that is no card, and sends nothing', async () => {
    const store = await opened(ida)
    const before = store.items.length
    expect(await store.sendBook(draft({ status: 'next' }), '')).toBe(false)
    expect(await store.sendBook(draft({ status: 'quote', quote: '' }), '')).toBe(false)
    expect(await store.sendBook({ ...newBookDraft() }, '')).toBe(false)
    expect(store.items).toHaveLength(before)
  })

  it('the other member sees the card; a quote of it reads like the chat list, her words stay in the bubble', async () => {
    const store = await opened(berit)
    const card = store.items.find((i) => i.kind === 'book' && i.book?.title === 'Emma')!
    expect(card).toMatchObject({ mine: false, body: 'Unbedingt lesen!', book: { status: 'finished', rating: 5 } })

    expect(store.startReply(card)).toBe(true)
    expect(store.replyQuote?.preview).toBe('Beendet: Emma ★★★★★')

    store.send('Mach ich!')
    await vi.waitFor(() => expect(store.items.find((i) => i.body === 'Mach ich!')?.delivery).toBe('sent'))
    expect(store.items.find((i) => i.body === 'Mach ich!')?.quote?.preview).toBe('Beendet: Emma ★★★★★')
  })
})
