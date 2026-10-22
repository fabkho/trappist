<script setup lang="ts">
import BookSearchPalette from '~/components/wizard/BookSearchPalette.vue'
import { feedBook as copy } from '~/copy/feedBook'
import type { BookSuggestion } from '~/data/bookSearch'
import {
  BOOK_QUOTE_MAX,
  BOOK_STARS_MAX,
  BOOK_STATUSES,
  BOOK_VERDICT_MAX,
  type BookDraft,
  type BookDraftProblem,
  type BookStatus,
} from '~/data/bookMoment'
import { dayOf, endsAtOf } from '~/data/feed'

// The fields of a book at a moment in a composer (r10-feed-book, generalised for the chat's „Lesestand teilen“, G7): the
// book as one row from the book search (the profile's palette: Open Library, ISBN and Klappentext through our function
// `books`; „Ändern“ opens it again), the choice of what she shares, and only that choice's fields — the page she is on
// (and, if she likes, of how many), her stars and one line, the day a call starts, or the passage and its page. Props only:
// the draft is the parent's (the Feed's store, the chat's sheet) and this edits its fields in place; the parent says which
// statuses may be chosen (`statuses`: the Feed all five, a chat message three), what is wrong (`problem`, from
// `bookDraftProblem`) and under which test ids it stands (`testid`: `feed` keeps the Feed's own). Her words and „Wer
// sieht das?“ are the parent's, under this. `edit` says she changed the book or the status (the parent drops an old error).
const props = withDefaults(
  defineProps<{
    draft: BookDraft
    /** Which part of the draft is wrong (`bookDraftProblem`), or null. */
    problem?: BookDraftProblem | null
    /** What she may choose to share. Default: every status the Feed has. */
    statuses?: readonly BookStatus[]
    /** The prefix of the test ids and of the field ids: `feed` → `feed.bookPage`, `feed-book-page`. */
    testid?: string
    /** Sending is under way: the book cannot be changed. */
    busy?: boolean
    /** The note under the fields; default: the Feed's („… lassen sich nach dem Teilen nicht mehr ändern“); '' leaves it out. */
    note?: string | null
    /** The line under „Buch suchen“; default: the Feed's („… mit Cover und Klappentext“). */
    searchHint?: string | null
  }>(),
  { problem: null, statuses: () => BOOK_STATUSES, testid: 'feed', busy: false, note: null, searchHint: null },
)
const emit = defineEmits<{ edit: [] }>()

const STATUS_ICONS = { reading: 'book', finished: 'check', next: 'clock', buddy: 'people', quote: 'quote' } as const satisfies Record<BookStatus, 'book' | 'check' | 'clock' | 'people' | 'quote'>

// ------------------------------------------------------------------ the search

const searching = ref(false)
function pick(book: BookSuggestion) {
  props.draft.book = { title: book.title, author: book.author, source: book.cover, isbn: book.isbn, blurb: book.blurb }
  emit('edit')
}
/** What she typed in the search, as it is: a book with only its title. */
function typed(title: string) {
  props.draft.book = { title, author: '', source: null, isbn: null, blurb: null }
  emit('edit')
}

function setStatus(status: BookStatus) {
  props.draft.status = status
  emit('edit')
}
function digits(value: string): string {
  return value.replace(/\D/g, '').slice(0, 5)
}

// -------------------------------------------------------------------- the day

const today = dayOf(new Date())
const dayFormat = new Intl.DateTimeFormat('de-DE', { weekday: 'short', day: 'numeric', month: 'long' })
const dayText = computed(() => {
  const at = props.draft.startsOn ? endsAtOf(props.draft.startsOn, '12:00') : null
  return at ? dayFormat.format(at) : undefined
})

const problemText = computed(() => {
  const p = props.problem
  // Nothing is said about the book before she has picked one: the row asks for it.
  return p && p !== 'book' ? copy.composer.problems[p] : null
})
</script>

<template>
  <section class="flex flex-col gap-md" :data-testid="`${testid}.composerBook`">
    <section class="flex flex-col gap-sm" :aria-labelledby="`${testid}-book-heading`">
      <h3 :id="`${testid}-book-heading`" class="eyebrow">{{ copy.composer.bookHeading }}</h3>
      <div v-if="draft.book" class="edge flex min-h-(--size-row) items-center gap-ms rounded-md bg-fill px-md py-sm" :data-testid="`${testid}.composerBookRow`">
        <UiCover size="sm" :title="draft.book.title" :authors="draft.book.author ? [draft.book.author] : []" decorative />
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="book-title truncate text-callout">{{ draft.book.title }}</span>
          <span v-if="draft.book.author" class="truncate text-caption text-ink-muted">{{ draft.book.author }}</span>
        </span>
        <UiButton
          tone="quiet"
          size="sm"
          :aria-label="copy.composer.changeLabel(draft.book.title)"
          :disabled="busy"
          :data-testid="`${testid}.composerBookChange`"
          @click="searching = true"
        >
          {{ copy.composer.change }}
        </UiButton>
      </div>
      <template v-else>
        <UiButton tone="secondary" size="md" block :data-testid="`${testid}.composerBookSearch`" @click="searching = true">
          <span class="inline-flex items-center gap-xs"><UiIcon name="search" :size="16" />{{ copy.composer.search }}</span>
        </UiButton>
        <p class="text-caption text-ink-muted">{{ searchHint ?? copy.composer.searchHint }}</p>
      </template>
    </section>

    <section class="flex flex-col gap-sm" :aria-labelledby="`${testid}-book-status`">
      <h3 :id="`${testid}-book-status`" class="eyebrow">{{ copy.composer.statusHeading }}</h3>
      <div class="flex flex-wrap gap-sm" role="radiogroup" :aria-label="copy.composer.statusHeading">
        <UiPill
          v-for="status in statuses"
          :key="status"
          radio
          :pressed="draft.status === status"
          :data-testid="`${testid}.bookStatus.${status}`"
          @click="setStatus(status)"
        >
          <span class="inline-flex items-center gap-xs"><UiIcon :name="STATUS_ICONS[status]" :size="15" />{{ copy.status[status] }}</span>
        </UiPill>
      </div>
    </section>

    <div v-if="draft.status === 'reading'" class="flex items-start gap-md" :data-testid="`${testid}.fieldsReading`">
      <UiField
        :id="`${testid}-book-page`"
        v-model="draft.page"
        class="min-w-0 flex-1"
        :label="copy.composer.pageLabel"
        inputmode="numeric"
        autocomplete="off"
        :data-testid="`${testid}.bookPage`"
        @update:model-value="(value: string) => (draft.page = digits(value))"
      />
      <UiField
        :id="`${testid}-book-page-count`"
        v-model="draft.pageCount"
        class="min-w-0 flex-1"
        :label="copy.composer.pageCountLabel"
        inputmode="numeric"
        autocomplete="off"
        :data-testid="`${testid}.bookPageCount`"
        @update:model-value="(value: string) => (draft.pageCount = digits(value))"
      />
    </div>
    <p v-if="draft.status === 'reading'" class="-mt-sm text-caption text-ink-muted">{{ copy.composer.pageCountHint }}</p>

    <div v-else-if="draft.status === 'finished'" class="flex flex-col gap-md" :data-testid="`${testid}.fieldsFinished`">
      <section class="flex flex-col gap-xs" :aria-labelledby="`${testid}-book-rating`">
        <h3 :id="`${testid}-book-rating`" class="eyebrow">{{ copy.composer.ratingHeading }}</h3>
        <div class="-ml-xs flex" role="radiogroup" :aria-label="copy.composer.ratingHeading">
          <button
            v-for="n in BOOK_STARS_MAX"
            :key="n"
            type="button"
            role="radio"
            :aria-checked="draft.rating === n"
            :aria-label="copy.composer.rating(n)"
            class="flex size-(--size-touch) items-center justify-center text-title text-accent"
            :data-testid="`${testid}.bookStar.${n}`"
            @click="draft.rating = draft.rating === n ? 0 : n"
          >
            {{ n <= draft.rating ? '★' : '☆' }}
          </button>
        </div>
        <p v-if="draft.rating === 0" class="text-caption text-ink-faint">{{ copy.composer.ratingNone }}</p>
      </section>
      <UiField
        :id="`${testid}-book-verdict`"
        v-model="draft.verdict"
        :label="copy.composer.verdictLabel"
        :placeholder="copy.composer.verdictPlaceholder"
        :maxlength="BOOK_VERDICT_MAX"
        autocomplete="off"
        :data-testid="`${testid}.bookVerdictInput`"
      />
    </div>

    <div v-else-if="draft.status === 'buddy'" class="flex flex-col gap-xs" :data-testid="`${testid}.fieldsBuddy`">
      <UiRowGroup>
        <UiDateRow
          v-model="draft.startsOn"
          :label="copy.composer.startsLabel"
          :text="dayText"
          :placeholder="copy.composer.startsNone"
          :min="today"
          :invalid="problem === 'date'"
          :testid="`${testid}.bookStartsOn`"
        />
      </UiRowGroup>
      <div class="flex items-start justify-between gap-md">
        <p class="text-caption text-ink-muted">{{ copy.composer.startsHint }}</p>
        <UiButton v-if="draft.startsOn" tone="plain" size="sm" class="-mt-xs shrink-0" :data-testid="`${testid}.bookStartsClear`" @click="draft.startsOn = ''">
          {{ copy.composer.startsNone }}
        </UiButton>
      </div>
    </div>

    <div v-else-if="draft.status === 'quote'" class="flex flex-col gap-md" :data-testid="`${testid}.fieldsQuote`">
      <UiTextArea
        :id="`${testid}-book-quote`"
        v-model="draft.quote"
        :label="copy.composer.quoteLabel"
        :placeholder="copy.composer.quotePlaceholder"
        :maxlength="BOOK_QUOTE_MAX"
        :data-testid="`${testid}.bookQuoteInput`"
      />
      <p class="figures -mt-sm text-right text-footnote text-ink-faint" aria-live="off">
        {{ copy.composer.counter(draft.quote.length, BOOK_QUOTE_MAX) }}
      </p>
      <UiField
        :id="`${testid}-book-quote-page`"
        v-model="draft.quotePage"
        :label="copy.composer.quotePageLabel"
        :hint="copy.composer.quoteNote"
        inputmode="numeric"
        autocomplete="off"
        :data-testid="`${testid}.bookQuotePage`"
        @update:model-value="(value: string) => (draft.quotePage = digits(value))"
      />
    </div>

    <p v-if="problemText" class="text-footnote text-error" role="alert" :data-testid="`${testid}.bookProblem`">{{ problemText }}</p>
    <p v-if="note !== ''" class="text-caption text-ink-muted" :data-testid="`${testid}.bookNote`">{{ note ?? copy.composer.note }}</p>

    <BookSearchPalette v-model:open="searching" :initial="draft.book?.title ?? ''" :index="1" :testid="`${testid}.bookSearch`" @pick="pick" @typed="typed" />
  </section>
</template>
