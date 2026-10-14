<script setup lang="ts">
import { feedBook } from '~/copy/feedBook'
import type { FeedPost } from '~/data/feed'
import type { MockBook } from './mock'

// Idea 1 · „Lese gerade“ / „Gerade beendet“ / „Lese ich als Nächstes“ (the plan's `book` post with a status). Libellus'
// reading card, drawn quieter for a feed: the cover large on the left, the status as the accent chip, the title in
// the serif, the author, then what the status adds: how far she is (the hairline bar of UiProgress with „Seite 120 /
// 380“), or her stars and one line of verdict, or nothing. Her words follow under the block. A tap on the cover and
// the title opens the book sheet (the same one the profile's books open: cover, Klappentext, „In <App> öffnen“).
const props = withDefaults(
  defineProps<{
    post: FeedPost
    book: MockBook
    status: 'reading' | 'finished' | 'next'
    page?: number
    stars?: number
    verdict?: string
    body?: string
    shelf?: 'sub' | 'top' | null
    sheet?: boolean
  }>(),
  { page: 0, stars: 0, verdict: '', body: '', shelf: null, sheet: false },
)
const open = ref(props.sheet)
const fraction = computed(() => (props.page > 0 ? props.page / props.book.pages : 0))
const percent = computed(() => Math.round(fraction.value * 100))
const starsText = computed(() => '★'.repeat(props.stars) + '☆'.repeat(5 - props.stars))
</script>

<template>
  <FeedBookFrame :post="post" :shelf="shelf">
    <button
      type="button"
      class="mt-md flex w-full gap-md text-left"
      :aria-label="`${feedBook.tap.book}: ${book.title}`"
      data-testid="feed.book"
      @click="open = true"
    >
      <UiCover :title="book.title" :authors="[book.author!]" :src="book.cover" size="lg" decorative />
      <span class="flex min-w-0 flex-1 flex-col pt-xxs">
        <span class="eyebrow inline-flex items-center gap-xs self-start rounded-pill bg-accent-soft px-sm py-xxs text-accent-ink">
          <UiIcon :name="status === 'finished' ? 'check' : 'book'" :size="12" />
          {{ feedBook.status[status] }}
        </span>
        <span class="book-title mt-sm line-clamp-2 text-book-title">{{ book.title }}</span>
        <span class="truncate text-body text-ink-muted">{{ book.author }}</span>

        <span v-if="status === 'reading' && page > 0" class="mt-auto flex flex-col gap-xs pt-md">
          <UiProgress :fraction="fraction" :label="feedBook.progress.label" :value-text="feedBook.progress.page(page, book.pages)" />
          <span class="figures flex justify-between text-meta text-ink-faint">
            <span>{{ feedBook.progress.page(page, book.pages) }}</span>
            <span>{{ feedBook.progress.percent(percent) }}</span>
          </span>
        </span>
        <span v-else-if="status === 'finished' && stars > 0" class="mt-auto pt-md">
          <span class="text-body-large tracking-wider text-accent" role="img" :aria-label="feedBook.rating.label(stars)" data-testid="feed.stars">{{ starsText }}</span>
        </span>
      </span>
    </button>

    <p v-if="verdict" class="mt-md border-l-(length:--stroke-rule) border-accent pl-md font-serif text-callout italic text-ink" data-testid="feed.verdict">
      {{ verdict }}
    </p>
    <p v-if="body" class="mt-md font-serif text-callout break-words whitespace-pre-line text-ink" data-testid="feed.body">{{ body }}</p>
    <ProfileBookSheet v-model:open="open" :book="book" />
  </FeedBookFrame>
</template>
