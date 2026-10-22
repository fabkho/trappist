import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BookQuotePanel from '../../app/components/book/BookQuotePanel.vue'
import BookReadingCard from '../../app/components/book/BookReadingCard.vue'
import ChatBookCard from '../../app/components/chat/ChatBookCard.vue'
import type { ItemBook } from '../../app/stores/chat'

/**
 * The three book cards as the bubble draws them (G7): `ChatBookCard` is the body of a `book` message, made of the
 * Feed's props-only pieces (`BookReadingCard` for „Lese gerade“ and „Gerade beendet“, `BookQuotePanel` for a passage).
 * What the member reads and what a tap does, without a stack and without Nuxt; the Feed's own ids stay as they were.
 */

const base: ItemBook = {
  status: 'reading',
  title: 'Middlemarch',
  author: 'George Eliot',
  cover: 'https://example.test/covers/m.jpg',
  isbn: null,
  progressPage: 120,
  pageCount: 380,
  rating: null,
  verdict: null,
  quote: null,
  quotePage: null,
}

const card = (book: Partial<ItemBook>, words = '', slots: Record<string, string> = {}) =>
  mount(ChatBookCard, { props: { book: { ...base, ...book }, words }, slots })

describe('„Lese gerade“ in the bubble', () => {
  it('names the status, the book and how far she is, with the bar', () => {
    const w = card({})
    expect(w.find('[data-testid="chat.bookStatus"]').text()).toBe('Lese gerade')
    expect(w.find('[data-testid="chat.bookTitle"]').text()).toBe('Middlemarch')
    expect(w.text()).toContain('George Eliot')
    expect(w.find('[data-testid="chat.bookProgress"]').text()).toContain('Seite 120 / 380')
    expect(w.find('[data-testid="chat.bookProgress"]').text()).toContain('32 %')
    const bar = w.find('[role="progressbar"]')
    expect(bar.attributes('aria-label')).toBe('Lesefortschritt')
    expect(bar.attributes('aria-valuetext')).toBe('Seite 120 / 380')
    expect(bar.attributes('aria-valuenow')).toBe('32')
  })

  it('without the total there is the page and no bar', () => {
    const w = card({ pageCount: null })
    expect(w.find('[data-testid="chat.bookProgress"]').text()).toBe('Seite 120')
    expect(w.find('[role="progressbar"]').exists()).toBe(false)
    expect(w.text()).not.toContain('%')
  })

  it('without a page there is neither', () => {
    const w = card({ progressPage: null, pageCount: null })
    expect(w.find('[data-testid="chat.bookProgress"]').exists()).toBe(false)
  })

  it('a tap on the book says so, and the button is named for a screen reader', async () => {
    const w = card({})
    const open = w.find('[data-testid="chat.book"]')
    // Named by what it shows and then what a tap does (WCAG 2.5.3), not by a label that leaves the words out.
    expect(open.attributes('aria-label')).toBeUndefined()
    expect(open.text()).toContain('Middlemarch')
    expect(open.find('.sr-only').text()).toBe(', Buch öffnen')
    await open.trigger('click')
    expect(w.emitted('open')).toHaveLength(1)
  })

  it('draws the cover from our copy, sized for the bubble', () => {
    const cover = card({}).find('[data-ui="cover"]')
    expect(cover.attributes('data-src')).toBe('https://example.test/covers/m.jpg')
    expect(cover.attributes('data-size')).toBe('md')
  })
})

describe('„Gerade beendet“ in the bubble', () => {
  const finished = { status: 'finished' as const, progressPage: null, pageCount: null, rating: 4, verdict: 'Klüger als ihr Ruf.' }

  it('her stars as text with their name, and her one line', () => {
    const w = card(finished)
    expect(w.find('[data-testid="chat.bookStatus"]').text()).toBe('Gerade beendet')
    const stars = w.find('[data-testid="chat.bookStars"]')
    expect(stars.text()).toBe('★★★★☆')
    expect(stars.attributes('role')).toBe('img')
    expect(stars.attributes('aria-label')).toBe('4 von 5 Sternen')
    expect(w.find('[data-testid="chat.bookVerdict"]').text()).toBe('Klüger als ihr Ruf.')
    expect(w.find('[data-testid="chat.bookProgress"]').exists()).toBe(false)
  })

  it('without stars and without a line the card is the book alone', () => {
    const w = card({ ...finished, rating: null, verdict: null })
    expect(w.find('[data-testid="chat.bookStars"]').exists()).toBe(false)
    expect(w.find('[data-testid="chat.bookVerdict"]').exists()).toBe(false)
    expect(w.find('[data-testid="chat.bookTitle"]').text()).toBe('Middlemarch')
  })
})

describe('a passage in the bubble', () => {
  const quote = { status: 'quote' as const, progressPage: null, pageCount: null, quote: 'Es ist eine allgemein anerkannte Wahrheit.', quotePage: 1 }

  it('the words in the serif, the page and the book under them', () => {
    const w = card(quote)
    expect(w.find('[data-testid="chat.bookPost"]').attributes('data-status')).toBe('quote')
    expect(w.find('[data-testid="chat.quoteText"]').text()).toBe('Es ist eine allgemein anerkannte Wahrheit.')
    expect(w.text()).toContain('Seite 1')
    expect(w.text()).toContain('Middlemarch')
    expect(w.text()).toContain('George Eliot')
    expect(w.find('[data-testid="chat.bookStatus"]').exists()).toBe(false)
  })

  it('without a page there is no page', () => {
    expect(card({ ...quote, quotePage: null }).text()).not.toContain('Seite')
  })

  it('a tap on it opens the book (the chat has no large view of a passage)', async () => {
    const w = card(quote)
    const open = w.find('[data-testid="chat.quote"]')
    expect(open.attributes('aria-label')).toBeUndefined()
    expect(open.find('.sr-only').text()).toBe(', Buch öffnen')
    await open.trigger('click')
    expect(w.emitted('open')).toHaveLength(1)
  })

  it('the cover blurs behind the words only when there is one', () => {
    expect(card(quote).find('img.blurred').attributes('src')).toBe('https://example.test/covers/m.jpg')
    expect(card({ ...quote, cover: null }).find('img.blurred').exists()).toBe(false)
  })
})

describe('her words and the quote of an answer', () => {
  it('her words stand under the card, as she wrote them', () => {
    const w = card({}, 'Das zieht sich.\nAber schön.')
    const words = w.find('[data-testid="chat.bookWords"]')
    expect(words.text()).toContain('Das zieht sich.')
    expect(words.classes()).toContain('whitespace-pre-wrap')
  })

  it('no words, no line', () => {
    expect(card({}).find('[data-testid="chat.bookWords"]').exists()).toBe(false)
  })

  it('the answered message is quoted on top (the default slot), for every kind', () => {
    for (const book of [{}, { status: 'finished' as const }, { status: 'quote' as const, quote: 'Ein Satz.' }]) {
      const w = card(book, '', { default: '<p data-testid="quoted">Beendet: Emma</p>' })
      const children = w.find('[data-testid="chat.bookCard"]').element.children
      expect(children[0]!.getAttribute('data-testid')).toBe('quoted')
    }
  })

  it('carries its status for the bubble\'s styling and its test ids for the chat', () => {
    const w = card({ status: 'finished', rating: 5 })
    expect(w.find('[data-testid="chat.bookCard"]').attributes('data-status')).toBe('finished')
    expect(w.find('[data-testid="chat.bookPost"]').exists()).toBe(true)
  })
})

describe('the Feed\'s wrappers keep their own ids', () => {
  const feed = { ...base, status: 'finished' as const, rating: 3, verdict: 'Gut.' }

  it('BookReadingCard under `feed`, with the space above it the Feed has', () => {
    const w = mount(BookReadingCard, { props: { book: feed } })
    expect(w.find('[data-testid="feed.bookPost"]').exists()).toBe(true)
    expect(w.find('[data-testid="feed.book"]').classes()).toEqual(expect.arrayContaining(['mt-md', 'flex', 'w-full', 'gap-md', 'text-left']))
    expect(w.find('[data-testid="feed.bookStars"]').text()).toBe('★★★☆☆')
    expect(w.find('[data-testid="feed.bookVerdict"]').exists()).toBe(true)
    expect(w.find('[data-ui="cover"]').attributes('data-size')).toBe('lg')
  })

  it('BookQuotePanel under `feed`', async () => {
    const w = mount(BookQuotePanel, { props: { book: { ...base, status: 'quote', quote: 'Ein Satz.', quotePage: 4 } } })
    expect(w.find('[data-testid="feed.quote"]').classes()).toContain('mt-md')
    expect(w.find('[data-testid="feed.quoteText"]').text()).toBe('Ein Satz.')
    expect(w.find('[data-testid="feed.quote"] .sr-only').text()).toBe(', Die Stelle groß lesen')
    await w.find('[data-testid="feed.quote"]').trigger('click')
    expect(w.emitted('openQuote')).toHaveLength(1)
  })
})
