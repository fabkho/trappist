import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent, reactive } from 'vue'
import BookFields from '../../app/components/book/BookFields.vue'
import { MESSAGE_BOOK_STATUSES, newBookDraft, type BookDraft } from '../../app/data/bookMoment'

// The search palette reads the book search; here it only has to say which book was picked.
vi.mock('../../app/components/wizard/BookSearchPalette.vue', () => ({
  default: defineComponent({
    props: { open: Boolean, initial: String, index: Number, testid: String },
    emits: ['pick', 'typed', 'update:open'],
    template: '<div data-ui="palette" :data-open="open" :data-testid="testid" />',
  }),
}))

/**
 * The fields of a book at a moment, props only (G7): the Feed's composer and the chat's „Lesestand teilen“ draw the same
 * ones, the parent says which statuses and under which test ids.
 */
const withBook = (over: Partial<BookDraft> = {}) =>
  reactive<BookDraft>({ ...newBookDraft(), book: { title: 'Emma', author: 'Jane Austen', source: null, isbn: null, blurb: null }, ...over })

const stubs = { UiButton: { template: '<button><slot /></button>' }, UiPill: { template: '<button role="radio"><slot /></button>' }, UiField: { template: '<input />' }, UiTextArea: { template: '<textarea />' }, UiRowGroup: { template: '<div><slot /></div>' }, UiDateRow: { template: '<div />' } }

describe('BookFields', () => {
  it('a chat message offers three statuses, the Feed all five', () => {
    const chat = mount(BookFields, { props: { draft: withBook(), statuses: MESSAGE_BOOK_STATUSES, testid: 'chat' }, global: { stubs } })
    expect(chat.findAll('[data-testid^="chat.bookStatus."]').map((e) => e.attributes('data-testid'))).toEqual([
      'chat.bookStatus.reading',
      'chat.bookStatus.finished',
      'chat.bookStatus.quote',
    ])
    const feed = mount(BookFields, { props: { draft: withBook() }, global: { stubs } })
    expect(feed.findAll('[data-testid^="feed.bookStatus."]')).toHaveLength(5)
  })

  it('choosing a status changes the draft and says `edit`', async () => {
    const draft = withBook()
    const w = mount(BookFields, { props: { draft, statuses: MESSAGE_BOOK_STATUSES, testid: 'chat' }, global: { stubs } })
    expect(w.find('[data-testid="chat.fieldsReading"]').exists()).toBe(true)
    await w.find('[data-testid="chat.bookStatus.quote"]').trigger('click')
    expect(draft.status).toBe('quote')
    expect(w.emitted('edit')).toHaveLength(1)
    expect(w.find('[data-testid="chat.fieldsQuote"]').exists()).toBe(true)
    expect(w.find('[data-testid="chat.fieldsReading"]').exists()).toBe(false)
  })

  it('shows the book as a row, or asks for one', () => {
    const picked = mount(BookFields, { props: { draft: withBook(), testid: 'chat' }, global: { stubs } })
    expect(picked.find('[data-testid="chat.composerBookRow"]').text()).toContain('Emma')
    const none = mount(BookFields, { props: { draft: withBook({ book: null }), testid: 'chat' }, global: { stubs } })
    expect(none.find('[data-testid="chat.composerBookRow"]').exists()).toBe(false)
    expect(none.find('[data-testid="chat.composerBookSearch"]').exists()).toBe(true)
  })

  it('says what is wrong, except about the book (the row asks for that)', () => {
    const w = mount(BookFields, { props: { draft: withBook(), problem: 'progress', testid: 'chat' }, global: { stubs } })
    expect(w.find('[data-testid="chat.bookProblem"]').text()).toContain('Prüf die Seitenzahlen')
    expect(w.find('[role="alert"]').attributes('data-testid')).toBe('chat.bookProblem')
    const book = mount(BookFields, { props: { draft: withBook(), problem: 'book', testid: 'chat' }, global: { stubs } })
    expect(book.find('[data-testid="chat.bookProblem"]').exists()).toBe(false)
  })

  it('the note is the Feed\'s unless the parent says another, or none', () => {
    const feed = mount(BookFields, { props: { draft: withBook() }, global: { stubs } })
    expect(feed.find('[data-testid="feed.bookNote"]').text()).toContain('nach dem Teilen nicht mehr ändern')
    const own = mount(BookFields, { props: { draft: withBook(), note: 'Eine Notiz.' }, global: { stubs } })
    expect(own.find('[data-testid="feed.bookNote"]').text()).toBe('Eine Notiz.')
    const none = mount(BookFields, { props: { draft: withBook(), note: '' }, global: { stubs } })
    expect(none.find('[data-testid="feed.bookNote"]').exists()).toBe(false)
  })

  it('the field ids carry the prefix, so two composers never share one', () => {
    const w = mount(BookFields, { props: { draft: withBook(), testid: 'chat' }, global: { stubs } })
    expect(w.find('#chat-book-heading').exists()).toBe(true)
    expect(w.find('#feed-book-heading').exists()).toBe(false)
  })
})
