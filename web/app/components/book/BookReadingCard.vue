<script setup lang="ts">
import { feedBook as copy } from '~/copy/feedBook'
import { bookProgress, starsText, type BookMoment } from '~/data/bookMoment'

// A book at the moment „Lese gerade“, „Gerade beendet“ or „Lese ich als Nächstes“ (r10-feed-book, idea 1 of the
// prototypes the owner chose; made props-only for the chat's book card, G7). Libellus' reading card, drawn quieter for a
// feed (its ReadingCard: the cover large at the left, the title in the serif, the author, the hairline bar of
// `UiProgress`): the status as the accent chip, then what the status adds — how far she is („Seite 120 / 380“ with the
// bar when she gave the total, else „Seite 120“), or her stars as text („★★★★☆“, in the accent) — and her one line of
// verdict under the block. Her words are the post's or the message's body, which the parent draws after this. A tap on
// the cover and the title says `open-book` (the Feed and the chat open the profile's book sheet: cover, Klappentext,
// „In <App> öffnen“). Libellus has no star token: UiStars is not taken, the stars are text (the owner asked for that).
// The button is named by its content (status, title, author, page) and a hidden „Buch öffnen“, not by an `aria-label` that
// leaves the visible words out (axe `label-content-name-mismatch`). The card has no book-and-Trappist word in it, but it is domain (a book's status, the Feed's copy): it stays in the app.
const props = withDefaults(
  defineProps<{
    book: BookMoment
    /** The prefix of the test ids: `feed` → `feed.bookPost`, `feed.book`, … */
    testid?: string
    /** The cover's size; the bubble's card takes a smaller one. */
    coverSize?: 'md' | 'lg'
    /** No space above (the card of a bubble sits at the top of its own box, the Feed's below its words). */
    flush?: boolean
  }>(),
  { testid: 'feed', coverSize: 'lg', flush: false },
)
const emit = defineEmits<{ openBook: [] }>()

const fraction = computed(() => bookProgress(props.book))
const percent = computed(() => Math.round((fraction.value ?? 0) * 100))
const pageText = computed(() => {
  const b = props.book
  if (!b.progressPage) return ''
  return b.pageCount ? copy.card.pageOf(b.progressPage, b.pageCount) : copy.card.page(b.progressPage)
})
</script>

<template>
  <div :data-testid="`${testid}.bookPost`" :data-status="book.status">
    <button
      type="button"
      class="relative flex w-full gap-md text-left"
      :class="flush ? '' : 'mt-md'"
      :data-testid="`${testid}.book`"
      @click="emit('openBook')"
    >
      <UiCover :title="book.title" :authors="book.author ? [book.author] : []" :src="book.cover" :size="coverSize" decorative />
      <span class="flex min-w-0 flex-1 flex-col pt-xxs">
        <span class="eyebrow inline-flex items-center gap-xs self-start rounded-pill bg-accent-soft px-sm py-xxs text-accent-ink" :data-testid="`${testid}.bookStatus`">
          <UiIcon :name="book.status === 'finished' ? 'check' : 'book'" :size="12" />
          {{ copy.status[book.status] }}
        </span>
        <span class="book-title mt-sm line-clamp-2 text-book-title" :data-testid="`${testid}.bookTitle`">{{ book.title }}</span>
        <span v-if="book.author" class="truncate text-body text-ink-muted">{{ book.author }}</span>

        <span v-if="book.status === 'reading' && pageText" class="mt-auto flex flex-col gap-xs pt-md" :data-testid="`${testid}.bookProgress`">
          <UiProgress v-if="fraction !== null" :fraction="fraction" :label="copy.card.progressLabel" :value-text="pageText" />
          <span class="figures flex justify-between text-meta text-ink-faint">
            <span>{{ pageText }}</span>
            <span v-if="fraction !== null">{{ copy.card.percent(percent) }}</span>
          </span>
        </span>
        <span v-else-if="book.status === 'finished' && book.rating" class="mt-auto pt-md">
          <span class="text-body-large tracking-wider text-accent" role="img" :aria-label="copy.card.stars(book.rating)" :data-testid="`${testid}.bookStars`">{{ starsText(book.rating) }}</span>
        </span>
      </span>
      <!-- The button is named by what it shows (WCAG 2.5.3, label in name), then what a tap does. -->
      <span class="sr-only">, {{ copy.card.openHint }}</span>
    </button>

    <p
      v-if="book.status === 'finished' && book.verdict"
      class="mt-md border-l-(length:--stroke-rule) border-accent pl-md font-serif text-callout break-words italic text-ink"
      :data-testid="`${testid}.bookVerdict`"
    >
      {{ book.verdict }}
    </p>
  </div>
</template>
