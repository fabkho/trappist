<script setup lang="ts">
import { feedBook as copy } from '~/copy/feedBook'
import { bookProgress, starsText, type FeedPost } from '~/data/feed'
import { useFeedStore } from '~/stores/feed'

// A book post of status „Lese gerade“, „Gerade beendet“ or „Lese ich als Nächstes“ (r10-feed-book, idea 1 of the
// prototypes the owner chose). Libellus' reading card, drawn quieter for a feed (its ReadingCard: the cover large at
// the left, the title in the serif, the author, the hairline bar of `UiProgress`): the status as the accent chip, then
// what the status adds — how far she is („Seite 120 / 380“ with the bar when she gave the total, else „Seite 120“),
// or her stars as text („★★★★☆“, in the accent) — and her one line of verdict under the block. Her words are the
// card's body, which `FeedPostCard` draws after this. A tap on the cover and the title opens the book sheet (the
// profile's: cover, Klappentext, „In <App> öffnen“). Libellus has no post card and no star token: UiStars is not
// taken, the stars are text (the owner asked for that).
const props = defineProps<{ post: FeedPost }>()
const store = useFeedStore()
const book = computed(() => props.post.book!)
const fraction = computed(() => bookProgress(book.value))
const percent = computed(() => Math.round((fraction.value ?? 0) * 100))
const pageText = computed(() => {
  const b = book.value
  if (!b.progressPage) return ''
  return b.pageCount ? copy.card.pageOf(b.progressPage, b.pageCount) : copy.card.page(b.progressPage)
})
</script>

<template>
  <div data-testid="feed.bookPost" :data-status="book.status">
    <button
      type="button"
      class="mt-md flex w-full gap-md text-left"
      :aria-label="copy.card.openBook(book.title)"
      data-testid="feed.book"
      @click="store.openBook(post)"
    >
      <UiCover :title="book.title" :authors="book.author ? [book.author] : []" :src="book.cover" size="lg" decorative />
      <span class="flex min-w-0 flex-1 flex-col pt-xxs">
        <span class="eyebrow inline-flex items-center gap-xs self-start rounded-pill bg-accent-soft px-sm py-xxs text-accent-ink" data-testid="feed.bookStatus">
          <UiIcon :name="book.status === 'finished' ? 'check' : 'book'" :size="12" />
          {{ copy.status[book.status] }}
        </span>
        <span class="book-title mt-sm line-clamp-2 text-book-title" data-testid="feed.bookTitle">{{ book.title }}</span>
        <span v-if="book.author" class="truncate text-body text-ink-muted">{{ book.author }}</span>

        <span v-if="book.status === 'reading' && pageText" class="mt-auto flex flex-col gap-xs pt-md" data-testid="feed.bookProgress">
          <UiProgress v-if="fraction !== null" :fraction="fraction" :label="copy.card.progressLabel" :value-text="pageText" />
          <span class="figures flex justify-between text-meta text-ink-faint">
            <span>{{ pageText }}</span>
            <span v-if="fraction !== null">{{ copy.card.percent(percent) }}</span>
          </span>
        </span>
        <span v-else-if="book.status === 'finished' && book.rating" class="mt-auto pt-md">
          <span class="text-body-large tracking-wider text-accent" role="img" :aria-label="copy.card.stars(book.rating)" data-testid="feed.bookStars">{{ starsText(book.rating) }}</span>
        </span>
      </span>
    </button>

    <p
      v-if="book.status === 'finished' && book.verdict"
      class="mt-md border-l-(length:--stroke-rule) border-accent pl-md font-serif text-callout break-words italic text-ink"
      data-testid="feed.bookVerdict"
    >
      {{ book.verdict }}
    </p>
  </div>
</template>
