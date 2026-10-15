<script setup lang="ts">
import BookSearchPalette from '~/components/wizard/BookSearchPalette.vue'
import { feedBook as copy } from '~/copy/feedBook'
import type { BookSuggestion } from '~/data/bookSearch'
import {
  FEED_BOOK_QUOTE_MAX,
  FEED_BOOK_STARS_MAX,
  FEED_BOOK_STATUSES,
  FEED_BOOK_VERDICT_MAX,
  dayOf,
  endsAtOf,
  type FeedBookStatus,
} from '~/data/feed'
import { useFeedStore } from '~/stores/feed'

// The fields of a new book post in the composer's sheet (r10-feed-book): the book as one row from the book search (the
// profile's palette: Open Library, ISBN and Klappentext through our function `books`; „Ändern“ opens it again), the
// choice of what she shares, and only that choice's fields — the page she is on (and, if she likes, of how many), her
// stars and one line, the day a call starts, or the passage and its page. Her words and „Wer sieht das?“ are the
// composer's own, under this. The state is the store's (`composer.book`); the checks are `bookDraftProblem`.
const store = useFeedStore()
const draft = computed(() => store.composer.book)
const STATUS_ICONS = { reading: 'book', finished: 'check', next: 'clock', buddy: 'people', quote: 'quote' } as const satisfies Record<FeedBookStatus, 'book' | 'check' | 'clock' | 'people' | 'quote'>

// ------------------------------------------------------------------ the search

const searching = ref(false)
function pick(book: BookSuggestion) {
  draft.value.book = { title: book.title, author: book.author, source: book.cover, isbn: book.isbn, blurb: book.blurb }
  store.composer.error = null
}
/** What she typed in the search, as it is: a book with only its title. */
function typed(title: string) {
  draft.value.book = { title, author: '', source: null, isbn: null, blurb: null }
  store.composer.error = null
}

function setStatus(status: FeedBookStatus) {
  draft.value.status = status
  store.composer.error = null
}
function digits(value: string): string {
  return value.replace(/\D/g, '').slice(0, 5)
}

// -------------------------------------------------------------------- the day

const today = dayOf(new Date())
const dayFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'long' })
const dayText = computed(() => {
  const at = draft.value.startsOn ? endsAtOf(draft.value.startsOn, '12:00') : null
  return at ? dayFormat.format(at) : undefined
})

const problem = computed(() => {
  const p = store.bookProblem
  // Nothing is said about the book before she has picked one: the row asks for it.
  return p && p !== 'book' ? copy.composer.problems[p] : null
})
</script>

<template>
  <section class="flex flex-col gap-md" data-testid="feed.composerBook">
    <section class="flex flex-col gap-sm" aria-labelledby="feed-book-heading">
      <h3 id="feed-book-heading" class="eyebrow">{{ copy.composer.bookHeading }}</h3>
      <div v-if="draft.book" class="edge flex min-h-(--size-row) items-center gap-ms rounded-md bg-fill px-md py-sm" data-testid="feed.composerBookRow">
        <UiCover size="sm" :title="draft.book.title" :authors="draft.book.author ? [draft.book.author] : []" decorative />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="book-title truncate text-callout">{{ draft.book.title }}</span>
          <span v-if="draft.book.author" class="truncate text-caption text-ink-muted">{{ draft.book.author }}</span>
        </span>
        <UiButton
          tone="quiet"
          size="sm"
          :aria-label="copy.composer.changeLabel(draft.book.title)"
          :disabled="store.composer.busy"
          data-testid="feed.composerBookChange"
          @click="searching = true"
        >
          {{ copy.composer.change }}
        </UiButton>
      </div>
      <template v-else>
        <UiButton tone="secondary" size="md" block data-testid="feed.composerBookSearch" @click="searching = true">
          <span class="inline-flex items-center gap-xs"><UiIcon name="search" :size="16" />{{ copy.composer.search }}</span>
        </UiButton>
        <p class="text-caption text-ink-muted">{{ copy.composer.searchHint }}</p>
      </template>
    </section>

    <section class="flex flex-col gap-sm" aria-labelledby="feed-book-status">
      <h3 id="feed-book-status" class="eyebrow">{{ copy.composer.statusHeading }}</h3>
      <div class="flex flex-wrap gap-sm" role="radiogroup" :aria-label="copy.composer.statusHeading">
        <UiPill
          v-for="status in FEED_BOOK_STATUSES"
          :key="status"
          radio
          :pressed="draft.status === status"
          :data-testid="`feed.bookStatus.${status}`"
          @click="setStatus(status)"
        >
          <span class="inline-flex items-center gap-xs"><UiIcon :name="STATUS_ICONS[status]" :size="15" />{{ copy.status[status] }}</span>
        </UiPill>
      </div>
    </section>

    <div v-if="draft.status === 'reading'" class="flex items-start gap-md" data-testid="feed.fieldsReading">
      <UiField
        id="feed-book-page"
        v-model="draft.page"
        class="min-w-0 flex-1"
        :label="copy.composer.pageLabel"
        inputmode="numeric"
        autocomplete="off"
        data-testid="feed.bookPage"
        @update:model-value="(value: string) => (draft.page = digits(value))"
      />
      <UiField
        id="feed-book-page-count"
        v-model="draft.pageCount"
        class="min-w-0 flex-1"
        :label="copy.composer.pageCountLabel"
        inputmode="numeric"
        autocomplete="off"
        data-testid="feed.bookPageCount"
        @update:model-value="(value: string) => (draft.pageCount = digits(value))"
      />
    </div>
    <p v-if="draft.status === 'reading'" class="-mt-sm text-caption text-ink-muted">{{ copy.composer.pageCountHint }}</p>

    <div v-else-if="draft.status === 'finished'" class="flex flex-col gap-md" data-testid="feed.fieldsFinished">
      <section class="flex flex-col gap-xs" aria-labelledby="feed-book-rating">
        <h3 id="feed-book-rating" class="eyebrow">{{ copy.composer.ratingHeading }}</h3>
        <div class="-ml-xs flex" role="radiogroup" :aria-label="copy.composer.ratingHeading">
          <button
            v-for="n in FEED_BOOK_STARS_MAX"
            :key="n"
            type="button"
            role="radio"
            :aria-checked="draft.rating === n"
            :aria-label="copy.composer.rating(n)"
            class="flex size-(--size-touch) items-center justify-center text-title text-accent"
            :data-testid="`feed.bookStar.${n}`"
            @click="draft.rating = draft.rating === n ? 0 : n"
          >
            {{ n <= draft.rating ? '★' : '☆' }}
          </button>
        </div>
        <p v-if="draft.rating === 0" class="text-caption text-ink-faint">{{ copy.composer.ratingNone }}</p>
      </section>
      <UiField
        id="feed-book-verdict"
        v-model="draft.verdict"
        :label="copy.composer.verdictLabel"
        :placeholder="copy.composer.verdictPlaceholder"
        :maxlength="FEED_BOOK_VERDICT_MAX"
        autocomplete="off"
        data-testid="feed.bookVerdictInput"
      />
    </div>

    <div v-else-if="draft.status === 'buddy'" class="flex flex-col gap-xs" data-testid="feed.fieldsBuddy">
      <UiRowGroup>
        <UiDateRow
          v-model="draft.startsOn"
          :label="copy.composer.startsLabel"
          :text="dayText"
          :placeholder="copy.composer.startsNone"
          :min="today"
          :invalid="store.bookProblem === 'date'"
          testid="feed.bookStartsOn"
        />
      </UiRowGroup>
      <div class="flex items-start justify-between gap-md">
        <p class="text-caption text-ink-muted">{{ copy.composer.startsHint }}</p>
        <UiButton v-if="draft.startsOn" tone="plain" size="sm" class="-mt-xs shrink-0" data-testid="feed.bookStartsClear" @click="draft.startsOn = ''">
          {{ copy.composer.startsNone }}
        </UiButton>
      </div>
    </div>

    <div v-else-if="draft.status === 'quote'" class="flex flex-col gap-md" data-testid="feed.fieldsQuote">
      <UiTextArea
        id="feed-book-quote"
        v-model="draft.quote"
        :label="copy.composer.quoteLabel"
        :placeholder="copy.composer.quotePlaceholder"
        :maxlength="FEED_BOOK_QUOTE_MAX"
        data-testid="feed.bookQuoteInput"
      />
      <p class="figures -mt-sm text-right text-footnote text-ink-faint" aria-live="off">
        {{ copy.composer.counter(draft.quote.length, FEED_BOOK_QUOTE_MAX) }}
      </p>
      <UiField
        id="feed-book-quote-page"
        v-model="draft.quotePage"
        :label="copy.composer.quotePageLabel"
        :hint="copy.composer.quoteNote"
        inputmode="numeric"
        autocomplete="off"
        data-testid="feed.bookQuotePage"
        @update:model-value="(value: string) => (draft.quotePage = digits(value))"
      />
    </div>

    <p v-if="problem" class="text-footnote text-error" role="alert" data-testid="feed.bookProblem">{{ problem }}</p>
    <p class="text-caption text-ink-muted" data-testid="feed.bookNote">{{ copy.composer.note }}</p>

    <BookSearchPalette v-model:open="searching" :initial="draft.book?.title ?? ''" :index="1" testid="feed.bookSearch" @pick="pick" @typed="typed" />
  </section>
</template>
