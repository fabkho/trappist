import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { authorSuggestionKey, createAuthorSearch, OL_AUTHOR_KEY, readAuthorSuggestions, type AuthorSuggestion } from '@/data/authorSearch'

/**
 * The author search behind „Auto-Buy-Autor:innen“ (app/data/authorSearch.ts) without the stack: what the
 * function's answer may look like before it is shown, and how the phone asks it (debounced by the palette,
 * an answer remembered, a failure an empty list). The function's own author mode runs in
 * books-authors.test.ts against an Open Library stub.
 */

/** A stub of `useBackend()`'s functions.invoke: what it answers, and what it was asked. */
function stub(answer: unknown, error: unknown = null) {
  const asked: { fn: string; body: unknown }[] = []
  const client = {
    functions: {
      invoke: async (fn: string, options: { body: unknown }) => {
        asked.push({ fn, body: options.body })
        return { data: answer, error }
      },
    },
  } as unknown as SupabaseClient
  return { client, asked }
}

const HOOVER: AuthorSuggestion = { key: 'OL7315784A', name: 'Colleen Hoover', topWork: 'It Ends with Us', works: 142 }

describe('what gets through of the function’s answer', () => {
  it('reads key, name, the top work trimmed and the works', () => {
    expect(
      readAuthorSuggestions({
        items: [{ key: 'OL7315784A', name: ' Colleen Hoover ', top_work: ' It Ends with Us ', works: 142 }],
      }),
    ).toEqual([HOOVER])
  })

  it('drops what has no Open Library key of the form OL…A or no name (never shown half)', () => {
    expect(
      readAuthorSuggestions({
        items: [
          { key: '/authors/OL7315784A', name: 'Slash Key' },
          { key: 'OL7315784A' },
          { key: 'OL7315784A', name: '   ' },
          { key: '7315784', name: 'Bare Number' },
          { key: 'OL7315784A', name: 'Colleen Hoover' },
        ],
      }),
    ).toEqual([{ key: 'OL7315784A', name: 'Colleen Hoover', topWork: null, works: null }])
  })

  it('takes a missing top work and a missing or wrong count as none', () => {
    expect(readAuthorSuggestions({ items: [{ key: 'OL1A', name: 'Jane Austen' }] })).toEqual([
      { key: 'OL1A', name: 'Jane Austen', topWork: null, works: null },
    ])
    expect(readAuthorSuggestions({ items: [{ key: 'OL1A', name: 'Jane Austen', top_work: ' ', works: 1.5 }] })).toEqual([
      { key: 'OL1A', name: 'Jane Austen', topWork: null, works: null },
    ])
  })

  it('caps the list at eight', () => {
    const items = Array.from({ length: 20 }, (_, n) => ({ key: `OL${n}A`, name: `Autor ${n}`, works: n }))
    expect(readAuthorSuggestions({ items })).toHaveLength(8)
  })

  it('garbage in, an empty list out', () => {
    for (const data of [null, undefined, {}, { items: null }, { items: {} }, { items: ['x'] }, { items: [null] }]) {
      expect(readAuthorSuggestions(data)).toEqual([])
    }
    expect(OL_AUTHOR_KEY.test('OL0A')).toBe(true)
    expect(OL_AUTHOR_KEY.test(`OL${'1'.repeat(12)}A`)).toBe(true)
    expect(OL_AUTHOR_KEY.test(`OL${'1'.repeat(13)}A`)).toBe(false)
    expect(authorSuggestionKey(HOOVER)).toBe('OL7315784A')
  })
})

describe('asking the function', () => {
  it('asks with the words as typed (trimmed, spaces folded) and remembers a real answer', async () => {
    const { client, asked } = stub({ items: [{ key: 'OL7315784A', name: 'Colleen Hoover', top_work: 'It Ends with Us', works: 142 }] })
    const search = createAuthorSearch(client)
    expect(await search.search('  colleen   hoover ')).toEqual([HOOVER])
    expect(await search.search('COLLEEN HOOVER')).toEqual([HOOVER])
    expect(asked).toEqual([{ fn: 'books', body: { author: 'colleen hoover' } }])
  })

  it('asks nothing under two characters, and nothing without words', async () => {
    const { client, asked } = stub({ items: [] })
    const search = createAuthorSearch(client)
    expect(await search.search('c')).toEqual([])
    expect(await search.search('   ')).toEqual([])
    expect(asked).toEqual([])
  })

  it('an empty answer is not remembered (a source may have failed); a failed call is an empty list', async () => {
    const none = stub({ items: [] })
    const search = createAuthorSearch(none.client)
    await search.search('colleen hoover')
    await search.search('colleen hoover')
    expect(none.asked).toHaveLength(2)

    const broken = stub(null, new Error('Function not found'))
    expect(await createAuthorSearch(broken.client).search('colleen hoover')).toEqual([])
  })

  it('a search the palette replaced rejects with an AbortError', async () => {
    const { client } = stub({ items: [HOOVER] })
    const controller = new AbortController()
    controller.abort()
    await expect(createAuthorSearch(client).search('colleen hoover', controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    })
  })
})
