<script setup lang="ts">
import { feedBook } from '~/copy/feedBook'
import type { FeedPost } from '~/data/feed'
import type { MockBook } from './mock'

// Idea 3 · A passage from a book („Stelle“): the quote in the serif over the blurred cover of its own book, as
// Libellus lights a book page with the cover's colours (UiCover's `glow`, the blurred copy behind a whole cover),
// only here the copy is the card's ground and a veil of the card colour keeps the words readable in both themes.
// Under the quote the page in mono and the book (small cover, title, author). Her words, if any, come after.
// A tap on the quote opens the passage large (same ground) with „Zum Buch“, which opens the book sheet.
const props = withDefaults(
  defineProps<{
    post: FeedPost
    book: MockBook
    quote: string
    page: number
    body?: string
    shelf?: 'sub' | 'top' | null
    sheet?: 'quote' | 'book' | null
  }>(),
  { body: '', shelf: null, sheet: null },
)
const quoteOpen = ref(props.sheet === 'quote')
const bookOpen = ref(props.sheet === 'book')

function toBook() {
  quoteOpen.value = false
  bookOpen.value = true
}
</script>

<template>
  <FeedBookFrame :post="post" :shelf="shelf">
    <button
      type="button"
      class="ground relative mt-md block w-full overflow-hidden rounded-md text-left"
      :aria-label="feedBook.quote.sheetTitle"
      data-testid="feed.quote"
      @click="quoteOpen = true"
    >
      <img :src="book.cover!" alt="" class="blurred absolute inset-0 size-full object-cover" draggable="false" />
      <span class="veil absolute inset-0" aria-hidden="true" />
      <span class="relative flex flex-col gap-md p-inset">
        <UiIcon name="quote" :size="22" class="text-accent" />
        <span class="font-serif text-book-title leading-snug text-ink italic">{{ quote }}</span>
        <span class="flex items-center gap-ms">
          <UiCover :title="book.title" :authors="[book.author!]" :src="book.cover" size="xs" decorative />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="book-title truncate text-callout">{{ book.title }}</span>
            <span class="truncate text-caption text-ink-muted">{{ book.author }}</span>
          </span>
          <span class="figures shrink-0 self-end text-meta text-ink-muted">{{ feedBook.quote.page(page) }}</span>
        </span>
      </span>
    </button>
    <p v-if="body" class="mt-md font-serif text-callout break-words whitespace-pre-line text-ink" data-testid="feed.body">{{ body }}</p>

    <UiSheet v-model:open="quoteOpen" :title="feedBook.quote.sheetTitle" :action="'Fertig'" :cancel="false" testid="feed.quoteSheet" @action="quoteOpen = false">
      <div class="flex flex-col gap-lg">
        <div class="ground relative overflow-hidden rounded-lg">
          <img :src="book.cover!" alt="" class="blurred absolute inset-0 size-full object-cover" draggable="false" />
          <span class="veil absolute inset-0" aria-hidden="true" />
          <div class="relative flex flex-col gap-lg px-inset py-xl">
            <UiIcon name="quote" :size="28" class="text-accent" />
            <p class="font-serif text-title leading-snug text-ink italic">{{ quote }}</p>
            <p class="figures text-caption text-ink-muted">{{ book.author }}, {{ book.title }}, {{ feedBook.quote.page(page) }}</p>
          </div>
        </div>
        <UiButton block tone="secondary" data-testid="feed.quoteToBook" @click="toBook">{{ feedBook.quote.toBook }}</UiButton>
      </div>
    </UiSheet>
    <ProfileBookSheet v-model:open="bookOpen" :book="book" />
  </FeedBookFrame>
</template>

<style scoped>
/* The cover, blurred past recognition and a little more saturated, larger than the box so the blur's edge stays out. */
.blurred {
  transform: scale(1.4);
  filter: blur(var(--blur-halo)) saturate(1.5);
}

/* The card's own colour over it: the quote is ink on a quiet wash of the cover's colours in both themes. */
.veil {
  background: color-mix(in srgb, var(--color-surface-raised) 72%, transparent);
}

.ground {
  box-shadow: inset 0 0 0 var(--stroke-hairline) var(--color-hairline);
}
</style>
