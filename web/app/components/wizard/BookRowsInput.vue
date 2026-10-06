<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import type { BookSuggestion } from '~/data/bookSearch'
import type { BookRow } from '~/data/draft'
import { BOOK_AUTHOR_MAX } from '~/data/profile'
import BookTitleField from './BookTitleField.vue'

/**
 * Three rows of a title and an optional author: every book list of the
 * profile (Top 3, Nicht meins, SuB-Leichen) is typed in here. The title field
 * is the book search (BookTitleField.vue, a combo box): picking a suggestion
 * fills title and author, typing anything else keeps what she typed. The rows
 * are the form as is; rows without a title are left out when the list is saved.
 */
defineProps<{
  /** The `data-testid` prefix: `<screen>.title`, `<screen>.author`, `<screen>.booksError`. */
  screen: string
  labelledby: string
  error?: string
  errorId: string
}>()
const emit = defineEmits<{ input: [] }>()
const rows = defineModel<BookRow[]>({ required: true })

/** A picked suggestion fills the author too (an unknown author leaves hers as it was). */
function picked(row: BookRow, book: BookSuggestion) {
  if (book.author) row.author = book.author.slice(0, BOOK_AUTHOR_MAX)
}
</script>

<template>
  <div
    class="flex flex-col gap-sm"
    role="group"
    :aria-labelledby="labelledby"
    :aria-describedby="error ? errorId : undefined"
  >
    <!-- One book is one grouped field: the title, a hairline, the author. -->
    <template v-for="(row, index) in rows" :key="index">
      <div
        class="overflow-hidden rounded-md bg-surface-lowest focus-within:border-(length:--stroke-focus) focus-within:border-accent"
        :class="
          error && index === 0
            ? 'border-(length:--stroke-focus) border-error'
            : 'border-(length:--stroke-hairline) border-outline'
        "
      >
        <BookTitleField
          v-model="row.title"
          :placeholder="copy.books.title"
          :label="copy.books.titleLabel(index + 1)"
          :invalid="!!error && index === 0"
          :testid="`${screen}.title`"
          @input="emit('input')"
          @pick="picked(row, $event)"
        />
        <input
          v-model="row.author"
          type="text"
          :placeholder="copy.books.author"
          :aria-label="copy.books.authorLabel(index + 1)"
          :maxlength="BOOK_AUTHOR_MAX"
          autocapitalize="words"
          enterkeyhint="next"
          class="h-(--size-field) w-full border-t-(length:--stroke-hairline) border-outline/50 bg-transparent px-input-h text-label text-ink placeholder:text-ink-faint focus:outline-none"
          :data-testid="`${screen}.author`"
        />
      </div>
      <!-- Under the first book: that is the one to fill in. -->
      <p v-if="error && index === 0" :id="errorId" class="text-caption text-error" :data-testid="`${screen}.booksError`">
        {{ error }}
      </p>
    </template>
  </div>
</template>
