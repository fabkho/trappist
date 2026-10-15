<script setup lang="ts">
import { feedBook as copy } from '~/copy/feedBook'
import type { FeedPost } from '~/data/feed'
import { useFeedStore } from '~/stores/feed'

// A passage from a book (r10-feed-book, idea 3): the quote in the serif over the blurred cover of its own book. Libellus
// lights a book page with its cover's colours (UiCover's blurred halo, the blurred copy behind a cover shown whole); here
// the same blurred copy is the ground of the panel, and a veil of the card's own colour keeps the words readable in
// both themes (`--blur-halo`, no colour of ours). Under the quote the page in mono and the book (small cover, title,
// author). Her words, if any, are the card's body, drawn after this. A tap opens the passage large (`FeedBookHost`),
// which offers „Zum Buch“ (the book sheet).
const props = defineProps<{ post: FeedPost }>()
const store = useFeedStore()
const book = computed(() => props.post.book!)
</script>

<template>
  <div data-testid="feed.bookPost" data-status="quote">
    <button
      type="button"
      class="ground relative mt-md block w-full overflow-hidden rounded-md text-left"
      :aria-label="copy.quote.open"
      data-testid="feed.quote"
      @click="store.openQuote(post)"
    >
      <img v-if="book.cover" :src="book.cover" alt="" class="blurred absolute inset-0 size-full object-cover" draggable="false" />
      <span class="veil absolute inset-0" aria-hidden="true" />
      <span class="relative flex flex-col gap-md p-inset">
        <UiIcon name="quote" :size="22" class="text-accent" />
        <span class="font-serif text-book-title leading-snug break-words italic text-ink" data-testid="feed.quoteText">{{ book.quote }}</span>
        <span class="flex items-center gap-ms">
          <UiCover :title="book.title" :authors="book.author ? [book.author] : []" :src="book.cover" size="xs" decorative />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="book-title truncate text-callout">{{ book.title }}</span>
            <span v-if="book.author" class="truncate text-caption text-ink-muted">{{ book.author }}</span>
          </span>
          <span v-if="book.quotePage" class="figures shrink-0 self-end text-meta text-ink-muted">{{ copy.quote.page(book.quotePage) }}</span>
        </span>
      </span>
    </button>
  </div>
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
