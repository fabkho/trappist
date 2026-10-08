<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import type { BookSuggestion } from '~/data/bookSearch'
import type { BookRow } from '~/data/draft'
import { BOOK_AUTHOR_MAX, BOOK_TITLE_MAX } from '~/data/profile'
import BookSearchPalette from './BookSearchPalette.vue'
import type { ChosenHow } from './chosen'

/**
 * Three places for a book: every book list of the profile (Top 3, Nicht meins, SuB-Leichen) is
 * filled in here. A place is a quiet box: its cover (the picked one, the one the profile keeps, or
 * the generated cloth; a numbered dashed outline while empty), the title in the serif and, under
 * it, the author. Nothing is typed in the box: a tap opens the book search as Libellus' palette
 * (BookSearchPalette.vue). Picking a suggestion fills title, author and cover; „… so eintragen“
 * keeps the title she typed, alone (there is no author field: the owner's test round). A ✕ empties
 * a place. Places without a title are left out when the list is saved.
 */
defineProps<{
  /** The `data-testid` prefix: `<screen>.title`, `<screen>.author`, `<screen>.remove`, `<screen>.booksError`. */
  screen: string
  labelledby: string
  error?: string
  errorId: string
}>()
const emit = defineEmits<{ input: [] }>()
const rows = defineModel<BookRow[]>({ required: true })

const { coverOf } = useBookCovers()

/** The place the palette searches for, while it is open. */
const searchingAt = ref<number | null>(null)
const paletteOpen = computed({
  get: () => searchingAt.value !== null,
  set: (open: boolean) => {
    if (!open) searchingAt.value = null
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

function remove(row: BookRow) {
  row.title = ''
  row.author = ''
  row.coverSource = null
  emit('input')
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
    <template v-for="(row, index) in rows" :key="index">
      <div class="book-box flex gap-ms rounded-md bg-fill pl-inset" :class="error && index === 0 ? 'invalid' : 'edge-faint'">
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
            :aria-invalid="error && index === 0 ? true : undefined"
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
            @click="remove(row)"
          >
            <UiIcon name="close" :size="16" />
          </button>
        </div>
      </div>
      <!-- Under the first book: that is the one to fill in. -->
      <p v-if="error && index === 0" :id="errorId" class="text-footnote text-error" :data-testid="`${screen}.booksError`">
        {{ error }}
      </p>
    </template>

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
/* The box takes the error colour while the first book is missing. It has no field to type in, so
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
</style>
