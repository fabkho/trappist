import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { BOOK_SEARCH_DEBOUNCE_MS, BOOK_SEARCH_MAX, createBookSearch, isAbort, mergeLate, suggestionKey, type BookSuggestion } from '@/data/bookSearch'

/**
 * The book search's two-step answer (data/bookSearch.ts): Apple's list first, the full list after, and which of
 * the two she sees where. No stack: the function is a fake that streams as told.
 */

const book = (title: string, author = 'Anna Autorin'): BookSuggestion => ({ title, author, year: 2020, cover: null, isbn: null, blurb: null })
const titles = (list: BookSuggestion[]) => list.map((b) => b.title)

describe('mergeLate: the full list after the first one', () => {
  const first = [book('Fourth Wing'), book('Iron Flame'), book('Onyx Storm')]
  const full = [book('Fourth Wing'), book('Das vierte Flügelpaar'), book('Iron Flame'), book('Onyx Storm')]

  it('untouched: the full list takes the first one’s place, in its order', () => {
    expect(titles(mergeLate(first, full, false))).toEqual(titles(full))
  })

  it('touched: the rows she sees stay in place and only new ones are added at the far end', () => {
    expect(titles(mergeLate(first, full, true))).toEqual(['Fourth Wing', 'Iron Flame', 'Onyx Storm', 'Das vierte Flügelpaar'])
  })

  it('touched: the same book in other case or spacing is not added twice', () => {
    const shown = [book('Fourth  Wing', 'Rebecca Yarros')]
    expect(mergeLate(shown, [book('fourth wing', 'rebecca  yarros'), book('Verity', 'Colleen Hoover')], true)).toEqual([
      shown[0],
      book('Verity', 'Colleen Hoover'),
    ])
  })

  it('touched: never more than the list shows at most', () => {
    const many = Array.from({ length: BOOK_SEARCH_MAX }, (_, i) => book(`Band ${i}`))
    expect(mergeLate(many, [...many, book('Band 99')], true)).toHaveLength(BOOK_SEARCH_MAX)
  })

  it('an answer without rows leaves a list that shows some alone', () => {
    expect(mergeLate(first, [], false)).toEqual(first)
    expect(mergeLate(first, [], true)).toEqual(first)
  })

  it('the same list in the same order changes nothing', () => {
    expect(mergeLate(first, [...first], false)).toEqual(first)
  })

  it('a suggestion is the same book when title and author match, case and spaces aside', () => {
    expect(suggestionKey(book(' Fourth  Wing ', 'Rebecca Yarros'))).toBe(suggestionKey(book('fourth wing', 'REBECCA YARROS')))
    expect(suggestionKey(book('Fourth Wing', 'A'))).not.toBe(suggestionKey(book('Fourth Wing', 'B')))
  })
})

describe('the typing pause', () => {
  it('is Libellus’ 220 ms', () => {
    expect(BOOK_SEARCH_DEBOUNCE_MS).toBe(220)
  })
})

// ------------------------------------------------------------------ the stream

const enc = new TextEncoder()
const event = (data: unknown) => `data: ${JSON.stringify(data)}\n\n`

/** An event stream whose chunks arrive when `push` is called; `end` closes it. */
function stream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) })
  return {
    response: new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    push: (text: string) => controller.enqueue(enc.encode(text)),
    end: () => controller.close(),
    fail: (e: unknown) => controller.error(e),
  }
}

const tick = () => new Promise((r) => setTimeout(r, 0))

function clientAnswering(respond: () => unknown) {
  const calls: Array<{ name: string; body?: unknown }> = []
  const client = {
    functions: {
      invoke: async (name: string, options: { body?: unknown; signal?: AbortSignal } = {}) => {
        calls.push({ name, body: options.body })
        return { data: respond(), error: null }
      },
    },
  } as unknown as SupabaseClient
  return { client, calls }
}

describe('the app reads the function’s stream', () => {
  it('asks for a stream, hands Apple’s list over when it arrives and answers with the full one', async () => {
    const s = stream()
    const { client, calls } = clientAnswering(() => s.response)
    const seen: string[][] = []
    const pending = createBookSearch(client).search('fourth wing', undefined, (list) => seen.push(titles(list)))
    await tick()
    expect(calls).toEqual([{ name: 'books', body: { q: 'fourth wing', stream: true } }])
    s.push(event({ items: [book('Fourth Wing')], partial: true }))
    await tick()
    expect(seen).toEqual([['Fourth Wing']])
    s.push(event({ items: [book('Fourth Wing'), book('Das vierte Flügelpaar')] }))
    s.end()
    expect(titles(await pending)).toEqual(['Fourth Wing', 'Das vierte Flügelpaar'])
    expect(seen).toHaveLength(1)
  })

  it('reads an event cut in the middle of a chunk and several in one', async () => {
    const s = stream()
    const { client } = clientAnswering(() => s.response)
    const seen: string[][] = []
    const pending = createBookSearch(client).search('fourth wing', undefined, (list) => seen.push(titles(list)))
    const one = event({ items: [book('Eins')], partial: true })
    const two = event({ items: [book('Eins'), book('Zwei')] })
    await tick()
    s.push(one.slice(0, 12))
    await tick()
    expect(seen).toEqual([])
    s.push(one.slice(12) + two)
    s.end()
    expect(titles(await pending)).toEqual(['Eins', 'Zwei'])
    expect(seen).toEqual([['Eins']])
  })

  it('remembers the full answer for the session: asked again, no request and no first list', async () => {
    const { client, calls } = clientAnswering(() => {
      const s = stream()
      s.push(event({ items: [book('Verity')], partial: true }) + event({ items: [book('Verity'), book('Verity (Hörbuch)')] }))
      s.end()
      return s.response
    })
    const search = createBookSearch(client)
    expect(await search.search('verity')).toHaveLength(2)
    const seen: unknown[] = []
    expect(await search.search('Verity', undefined, (l) => seen.push(l))).toHaveLength(2)
    expect(calls).toHaveLength(1)
    expect(seen).toEqual([])
  })

  it('a stream that dies after the first list leaves her that list, and it is asked again next time', async () => {
    let dying = true
    const { client, calls } = clientAnswering(() => {
      const s = stream()
      if (dying) {
        s.push(event({ items: [book('Verity')], partial: true }))
        s.end()
      } else {
        s.push(event({ items: [book('Verity'), book('Mehr')] }))
        s.end()
      }
      return s.response
    })
    const search = createBookSearch(client)
    expect(titles(await search.search('verity'))).toEqual(['Verity'])
    dying = false
    expect(titles(await search.search('verity'))).toEqual(['Verity', 'Mehr'])
    expect(calls).toHaveLength(2)
  })

  it('a full answer without rows after a first list keeps the first list', async () => {
    const { client } = clientAnswering(() => {
      const s = stream()
      s.push(event({ items: [book('Verity')], partial: true }) + event({ items: [] }))
      s.end()
      return s.response
    })
    expect(titles(await createBookSearch(client).search('verity'))).toEqual(['Verity'])
  })

  it('a failing stream without any list is an empty list', async () => {
    const s = stream()
    const { client } = clientAnswering(() => s.response)
    const pending = createBookSearch(client).search('verity')
    await tick()
    s.fail(new TypeError('network error'))
    expect(await pending).toEqual([])
  })

  it('aborting while the stream is open rejects with an abort and shows nothing late', async () => {
    const s = stream()
    const { client } = clientAnswering(() => s.response)
    const controller = new AbortController()
    const seen: unknown[] = []
    const pending = createBookSearch(client).search('verity', controller.signal, (l) => seen.push(l))
    await tick()
    controller.abort()
    s.push(event({ items: [book('Verity')], partial: true }))
    s.fail(new DOMException('aborted', 'AbortError'))
    await expect(pending).rejects.toSatisfy(isAbort)
    expect(seen).toEqual([])
  })

  it('an older function that answers plain JSON works as before', async () => {
    const { client } = clientAnswering(() => ({ items: [book('Verity')] }))
    expect(titles(await createBookSearch(client).search('verity'))).toEqual(['Verity'])
  })
})
