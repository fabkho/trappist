<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import type { BookSuggestion } from '~/data/bookSearch'
import type { BookRow } from '~/data/draft'
import { BOOK_AUTHOR_MAX, BOOK_TITLE_MAX, BOOKS_MAX } from '~/data/profile'
import BookSearchPalette from './BookSearchPalette.vue'
import type { ChosenHow } from './chosen'

/**
 * One list of books, up to ten (`max`): every book list of the profile (Lieblingsbücher, Nicht meins,
 * SuB-Leichen) is filled in here, and the component stands on its own so a page can embed it. A book is a
 * quiet box: its cover (the picked one, the one the profile keeps, or the generated cloth), the title in
 * the serif and, under it, the author. Nothing is typed in the box: a tap opens the book search as
 * Libellus' palette (BookSearchPalette.vue). Picking a suggestion fills title, author and cover;
 * „… so eintragen“ keeps the title she typed, alone (there is no author field: the owner's test round).
 * A ✕ takes a book out and the ones after it move up.
 *
 * `min` places stay open as numbered dashed outlines (the Lieblingsbücher keep three: „Noch 2
 * Lieblingsbücher“ says how many of them are still empty); beyond them „Buch hinzufügen“ opens one more
 * place and its search, until `max` books stand there, and then says that the list is full. Places
 * without a title are left out when the list is saved. The order is the order she entered them (there is
 * no reordering). The places are an offer, never a rule: a list may be saved with fewer, or none.
 */
const props = withDefaults(
  defineProps<{
    /** The `data-testid` prefix: `<screen>.title`, `.author`, `.remove`, `.add`, `.full`, `.count`, `.need`, `.booksError`. */
    screen: string
    labelledby: string
    error?: string
    errorId: string
    /** Places that stay open (and books a complete profile needs): 3 for the Lieblingsbücher, else none. */
    min?: number
    max?: number
  }>(),
  { error: undefined, min: 0, max: BOOKS_MAX },
)
const emit = defineEmits<{ input: [] }>()
const rows = defineModel<BookRow[]>({ required: true })

const { coverOf } = useBookCovers()

const empty = (row: BookRow) => row.title.trim() === ''
const filled = computed(() => rows.value.filter((row) => !empty(row)).length)
/** How many of the `min` are still missing. */
const missing = computed(() => Math.max(0, props.min - filled.value))
/** All places are taken by books: nothing to add. */
const full = computed(() => filled.value >= props.max)
/** An open place exists already (a numbered dashed outline): „Buch hinzufügen“ would be a second one. */
const hasOpenPlace = computed(() => rows.value.some(empty))

/** The place the palette searches for, while it is open. */
const searchingAt = ref<number | null>(null)
const paletteOpen = computed({
  get: () => searchingAt.value !== null,
  set: (open: boolean) => {
    if (open) return
    // A place added with „Buch hinzufügen“ whose search she closed again is no place at all.
    const at = searchingAt.value
    const row = at === null ? null : rows.value[at]
    if (at !== null && row && empty(row) && at >= props.min) rows.value.splice(at, 1)
    searchingAt.value = null
  },
})
const searchingRow = computed(() => (searchingAt.value === null ? null : (rows.value[searchingAt.value] ?? null)))

/**
 * The place whose title just got focus back from the palette after a tap: no focus ring there (the
 * ring is for the keyboard; after a tap it would stay on the box as if it still had the keyboard).
 * The next key or leaving it gives the ring back.
 */
const quietAt = ref<number | null>(null)

function chosen(how: ChosenHow) {
  quietAt.value = how.keyboard ? null : searchingAt.value
}

/**
 * A picked suggestion fills the author too and brings its cover, which the list keeps with the
 * book when it is saved (`BookInput.coverSource`).
 */
function picked(book: BookSuggestion, how: ChosenHow) {
  const row = searchingRow.value
  if (!row) return
  row.title = book.title.slice(0, BOOK_TITLE_MAX)
  row.author = book.author.slice(0, BOOK_AUTHOR_MAX)
  row.coverSource = book.cover
  row.isbn = book.isbn
  row.blurb = book.blurb
  chosen(how)
  emit('input')
}

/** What she typed, as it is: the title alone, no suggestion's author or cover goes with it. */
function typed(title: string, how: ChosenHow) {
  const row = searchingRow.value
  if (!row) return
  row.title = title
  row.author = ''
  row.coverSource = null
  row.isbn = null
  row.blurb = null
  chosen(how)
  emit('input')
}

/** The place's name: its number, and the book in it with its author. */
function placeLabel(row: BookRow, index: number) {
  const title = row.title.trim()
  if (!title) return copy.books.titleLabel(index + 1)
  const author = row.author.trim()
  return `${copy.books.titleLabel(index + 1)}: ${title}${author ? `, ${copy.books.by(author)}` : ''}`
}

/** A book out of the list: the ones after it move up, and the open places stay `min`. */
function remove(index: number) {
  rows.value.splice(index, 1)
  while (rows.value.length < props.min) rows.value.push({ title: '', author: '' })
  emit('input')
}

/** One more place after the last book, and the search for it. */
function add() {
  if (rows.value.length >= props.max) return
  rows.value.push({ title: '', author: '' })
  searchingAt.value = rows.value.length - 1
}

/** The box the error points at: the first open place that is required, else the first book. */
function invalid(row: BookRow, index: number) {
  if (!props.error) return false
  return empty(row) ? index < props.min && index === rows.value.findIndex(empty) : index === 0 && props.min === 0
}
</script>

<template>
  <div
    class="flex flex-col gap-sm"
    role="group"
    :aria-labelledby="labelledby"
    :aria-describedby="error ? errorId : undefined"
  >
    <!-- One book is one quiet box: its cover (a numbered dashed place while it is empty), the
         title in the serif, the author under it. -->
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="book-box flex gap-ms rounded-md bg-fill pl-inset"
      :class="invalid(row, index) ? 'invalid' : 'edge-faint'"
    >
      <span class="shrink-0 self-center py-sm" aria-hidden="true">
        <UiCover
          v-if="row.title.trim()"
          :title="row.title.trim()"
          :authors="row.author.trim() ? [row.author.trim()] : []"
          :src="coverOf(row)"
          size="xs"
          decorative
        />
        <span
          v-else
          class="flex aspect-2/3 w-(--size-cover-xs) items-center justify-center rounded-cover border border-dashed border-hairline-strong figures text-meta text-ink-faint"
        >{{ index + 1 }}</span>
      </span>
      <!-- The title and its author: a tap opens the search palette for this place. -->
      <div class="flex min-h-(--size-row) min-w-0 flex-1 items-center">
        <button
          type="button"
          class="title-button flex min-h-(--size-row) min-w-0 flex-1 flex-col items-start justify-center gap-xxs py-sm pr-sm text-left"
          :class="quietAt === index && 'quiet-focus'"
          :aria-label="placeLabel(row, index)"
          :aria-invalid="invalid(row, index) ? true : undefined"
          :data-testid="`${screen}.title`"
          @click="searchingAt = index"
          @keydown="quietAt = null"
          @blur="quietAt = null"
        >
          <span v-if="row.title.trim()" class="book-title line-clamp-2 text-callout text-ink">{{ row.title }}</span>
          <span v-else class="text-callout text-ink-faint">{{ copy.books.title }}</span>
          <span v-if="row.title.trim() && row.author.trim()" class="truncate text-subhead text-ink-muted" :data-testid="`${screen}.author`">{{ row.author }}</span>
        </button>
        <button
          v-if="row.title.trim()"
          type="button"
          class="flex size-(--size-touch) shrink-0 items-center justify-center text-ink-faint"
          :aria-label="copy.books.remove(index + 1)"
          :data-testid="`${screen}.remove`"
          @click="remove(index)"
        >
          <UiIcon name="close" :size="16" />
        </button>
      </div>
    </div>

    <!-- After the last book: one more place while there is room, else the note that the list is full. -->
    <button
      v-if="!full && !hasOpenPlace && rows.length < max"
      type="button"
      class="add-book flex min-h-(--size-row) items-center justify-center gap-sm rounded-md border border-dashed border-hairline-strong text-callout text-ink-muted"
      :data-testid="`${screen}.add`"
      @click="add"
    >
      <UiIcon name="plus" :size="16" />
      {{ copy.books.add }}
    </button>
    <p v-else-if="full" class="text-footnote text-ink-muted" :data-testid="`${screen}.full`">{{ copy.books.full }}</p>

    <!-- The count, and what is still missing of the three. -->
    <div v-if="filled > 0 || min > 0" class="flex items-baseline justify-between gap-md text-footnote">
      <p v-if="missing > 0 && !error" class="text-ink-muted" role="status" :data-testid="`${screen}.need`">{{ copy.books.topNeed(missing) }}</p>
      <span v-else />
      <p class="figures text-ink-faint" :data-testid="`${screen}.count`">{{ copy.books.count(filled, max) }}</p>
    </div>

    <p v-if="error" :id="errorId" class="text-footnote text-error" :data-testid="`${screen}.booksError`">
      {{ error }}
    </p>

    <BookSearchPalette
      v-model:open="paletteOpen"
      :initial="searchingRow?.title ?? ''"
      :index="(searchingAt ?? 0) + 1"
      :testid="`${screen}.title`"
      @pick="picked"
      @typed="typed"
    />
  </div>
</template>

<style scoped>
/* The box takes the error colour while a required book is missing. It has no field to type in, so
   no lamp ring: the title's own focus ring is for the keyboard. */
.book-box {
  transition: box-shadow var(--duration-quick) var(--ease-standard);
}
.book-box.invalid {
  box-shadow: inset 0 0 0 var(--stroke-rule) var(--color-error);
}
/* Focus came back from the palette after a tap: no ring until a key is pressed. */
.title-button.quiet-focus:focus-visible {
  outline: none;
}
/* „Buch hinzufügen“ gives a little when pressed (Libellus' press). */
.add-book {
  transition:
    transform var(--duration-instant) var(--ease-standard),
    background-color var(--duration-quick) var(--ease-standard);
}
.add-book:active {
  transform: scale(0.98);
}
@media (hover: hover) {
  .add-book:hover {
    background-color: var(--color-fill);
  }
}
</style>
