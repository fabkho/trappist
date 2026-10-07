<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import type { BookSuggestion } from '~/data/bookSearch'
import type { BookRow } from '~/data/draft'
import { BOOK_AUTHOR_MAX, BOOK_TITLE_MAX } from '~/data/profile'
import BookSearchPalette from './BookSearchPalette.vue'

/**
 * Three places for a book with an optional author: every book list of the profile (Top 3, Nicht
 * meins, SuB-Leichen) is filled in here. A place is a quiet box: its cover (the picked one, the one
 * the profile keeps, or the generated cloth; a numbered dashed outline while empty), the title in
 * the serif, a hairline, the author. The title is not typed in the box: a tap opens the book search
 * as Libellus' palette (BookSearchPalette.vue). Picking a suggestion fills title, author and cover;
 * „… so eintragen“ keeps what she typed. A ✕ empties a place. Places without a title are left out
 * when the list is saved.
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
 * A picked suggestion fills the author too (an unknown author leaves hers as it was) and brings its
 * cover, which the list keeps with the book when it is saved (`BookInput.coverSource`).
 */
function picked(book: BookSuggestion) {
  const row = searchingRow.value
  if (!row) return
  row.title = book.title.slice(0, BOOK_TITLE_MAX)
  if (book.author) row.author = book.author.slice(0, BOOK_AUTHOR_MAX)
  row.coverSource = book.cover
  emit('input')
}

/** What she typed, as it is: no suggestion's cover goes with it. */
function typed(title: string) {
  const row = searchingRow.value
  if (!row) return
  row.title = title
  row.coverSource = null
  emit('input')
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
         title in the serif, a hairline, the author. -->
    <template v-for="(row, index) in rows" :key="index">
      <div class="book-box flex gap-ms rounded-md bg-fill pl-inset" :class="error && index === 0 ? 'invalid' : 'edge-faint'">
        <span class="shrink-0 pt-ms" aria-hidden="true">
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
        <div class="flex min-w-0 flex-1 flex-col">
          <!-- The title: a tap opens the search palette for this place. -->
          <div class="flex min-h-(--size-row) items-center">
            <button
              type="button"
              class="flex min-h-(--size-row) min-w-0 flex-1 items-center pr-sm text-left"
              :aria-label="row.title.trim() ? `${copy.books.titleLabel(index + 1)}: ${row.title.trim()}` : copy.books.titleLabel(index + 1)"
              :aria-invalid="error && index === 0 ? true : undefined"
              :data-testid="`${screen}.title`"
              @click="searchingAt = index"
            >
              <span v-if="row.title.trim()" class="book-title line-clamp-2 text-callout text-ink">{{ row.title }}</span>
              <span v-else class="text-callout text-ink-faint">{{ copy.books.title }}</span>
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
          <input
            v-model="row.author"
            type="text"
            :placeholder="copy.books.author"
            :aria-label="copy.books.authorLabel(index + 1)"
            :maxlength="BOOK_AUTHOR_MAX"
            autocapitalize="words"
            enterkeyhint="next"
            class="h-(--size-touch) w-full border-t-(length:--stroke-hairline) border-hairline bg-transparent pr-inset text-subhead text-ink-muted caret-accent outline-none placeholder:text-ink-faint"
            :data-testid="`${screen}.author`"
          />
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
/* The box takes the lamp ring while one of its fields has the keyboard (UiTextArea's), the
   error colour while the first book is missing. */
.book-box {
  transition: box-shadow var(--duration-quick) var(--ease-standard);
}
.book-box:focus-within {
  box-shadow: inset 0 0 0 var(--stroke-rule) var(--color-accent);
}
.book-box.invalid {
  box-shadow: inset 0 0 0 var(--stroke-rule) var(--color-error);
}
</style>
