<script setup lang="ts">
import { profileEditCopy as copy } from '~/copy/profileEdit'
import { wizardCopy } from '~/copy/wizard'
import type { BookSuggestion } from '~/data/bookSearch'
import { checkMore } from '~/data/checks'
import type { RecommendRow } from '~/data/draft'
import { RECOMMEND_NOTE_MAX } from '~/data/more'
import { BOOK_AUTHOR_MAX, BOOK_TITLE_MAX } from '~/data/profile'
import { useWizardStore } from '~/stores/wizard'
import BookSearchPalette from '../wizard/BookSearchPalette.vue'

/**
 * „Buchempfehlung“: the one book she would recommend to everyone, and a sentence why. The book is picked in the
 * wizard's book search (Open Library: cover, title, author, Klappentext; or the title as typed), shown as one of the
 * quiet boxes of the book lists; the sentence is a UiTextArea with its counter, as „Über mich“. Nothing is written
 * here: „Sichern“ puts the step „Mehr über dich“ on the save queue as it stands, with this book in it.
 */
const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'more', 'edit', errors)
const { coverOf } = useBookCovers()

const more = wizard.formValues('more', 'edit')
const book = ref<RecommendRow | null>(more.recommend ? { ...more.recommend } : null)
const note = ref(more.recommend?.note ?? '')
const searching = ref(false)
const used = computed(() => note.value.length)
watch(note, () => delete errors.recommend)

const cover = computed(() => (book.value ? (coverOf({ title: book.value.title, author: book.value.author, coverSource: book.value.coverSource }) ?? book.value.cover ?? null) : null))

function picked(suggestion: BookSuggestion) {
  book.value = {
    title: suggestion.title.slice(0, BOOK_TITLE_MAX),
    author: suggestion.author.slice(0, BOOK_AUTHOR_MAX),
    coverSource: suggestion.cover,
    isbn: suggestion.isbn,
    blurb: suggestion.blurb,
    note: note.value,
    cover: null,
  }
  delete errors.recommend
}

/** What she typed, as it is: the title alone, no suggestion's author or cover goes with it. */
function typed(title: string) {
  book.value = { title, author: '', coverSource: null, isbn: null, blurb: null, note: note.value, cover: null }
  delete errors.recommend
}

function remove() {
  book.value = null
  note.value = ''
}

function save(): boolean {
  clear()
  const next = { ...more, recommend: book.value ? { ...book.value, note: note.value } : null }
  add(checkMore(next))
  if (any()) return false
  return take(wizard.submitEdit('more', next))
}

defineExpose({ save })
</script>

<template>
  <div class="flex flex-col gap-md pt-xs pb-lg">
    <ErrorBanner v-if="errors.form">{{ errors.form }}</ErrorBanner>
    <p class="text-footnote text-ink-faint">{{ copy.sheets.recommend.hint }}</p>

    <!-- The book: one quiet box (its cover, the serif title, the author); a tap searches again. -->
    <div v-if="book" class="flex gap-ms rounded-md bg-fill pl-inset edge-faint" data-testid="profileEdit.sheet.recommend.book">
      <span class="shrink-0 self-center py-sm" aria-hidden="true">
        <UiCover :title="book.title" :authors="book.author ? [book.author] : []" :src="cover" size="xs" decorative />
      </span>
      <div class="flex min-h-(--size-row) min-w-0 flex-1 items-center">
        <button
          type="button"
          class="flex min-h-(--size-row) min-w-0 flex-1 flex-col items-start justify-center gap-xxs py-sm pr-sm text-left"
          :aria-label="`${copy.sheets.recommend.change}: ${book.title}`"
          data-testid="profileEdit.sheet.recommend.change"
          @click="searching = true"
        >
          <span class="book-title line-clamp-2 text-callout text-ink">{{ book.title }}</span>
          <span v-if="book.author" class="truncate text-subhead text-ink-muted">{{ book.author }}</span>
        </button>
        <button
          type="button"
          class="flex size-(--size-touch) shrink-0 items-center justify-center text-ink-faint"
          :aria-label="copy.sheets.recommend.remove"
          data-testid="profileEdit.sheet.recommend.remove"
          @click="remove"
        >
          <UiIcon name="close" :size="16" />
        </button>
      </div>
    </div>
    <button
      v-else
      type="button"
      class="add-book flex min-h-(--size-row) items-center justify-center gap-sm rounded-md border border-dashed border-hairline-strong text-callout text-ink-muted"
      data-testid="profileEdit.sheet.recommend.choose"
      @click="searching = true"
    >
      <UiIcon name="search" :size="16" />
      {{ copy.sheets.recommend.choose }}
    </button>

    <template v-if="book">
      <div class="flex flex-col gap-xs">
        <UiTextArea
          id="profile-edit-recommend-note"
          v-model="note"
          :label="copy.sheets.recommend.noteLabel"
          :hint="copy.sheets.recommend.noteHint"
          :maxlength="RECOMMEND_NOTE_MAX"
          :placeholder="copy.sheets.recommend.notePlaceholder"
          :aria-invalid="errors.recommend ? true : undefined"
          :aria-describedby="errors.recommend ? 'profile-edit-recommend-counter profile-edit-recommend-error' : 'profile-edit-recommend-counter'"
          autocapitalize="sentences"
          data-testid="profileEdit.sheet.recommend.note"
        />
        <div class="flex items-start justify-between gap-md">
          <p v-if="errors.recommend" id="profile-edit-recommend-error" class="text-footnote text-error" data-testid="profileEdit.sheet.recommendError">
            {{ errors.recommend }}
          </p>
          <span v-else />
          <p
            id="profile-edit-recommend-counter"
            class="shrink-0 figures text-footnote"
            :class="used >= RECOMMEND_NOTE_MAX ? 'text-ink' : 'text-ink-faint'"
            data-testid="profileEdit.sheet.recommend.counter"
          >
            {{ wizardCopy.bio.counter(used, RECOMMEND_NOTE_MAX) }}
          </p>
        </div>
      </div>
    </template>
    <p v-else-if="errors.recommend" class="text-footnote text-error" data-testid="profileEdit.sheet.recommendError">{{ errors.recommend }}</p>

    <BookSearchPalette
      v-model:open="searching"
      :initial="book?.title ?? ''"
      :index="1"
      testid="profileEdit.sheet.recommend.title"
      @pick="picked"
      @typed="typed"
    />
  </div>
</template>

<style scoped>
/* „Buch suchen“ gives a little when pressed (Libellus' press). */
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
