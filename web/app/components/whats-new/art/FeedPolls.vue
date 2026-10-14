<script setup lang="ts">
import { feed } from '~/copy/feed'
import { settings } from '~/copy/settings'

// The drawing for `art: feed-polls` (the Feed's polls, F4; the note item says „Neu im Feed: Umfragen“).
// A poll card as the app draws it (`components/feed/FeedPoll.vue`): the eyebrow, the question in the
// serif, three answers as rounded rows — two in words, one a book with its cover — and, in the turn of
// the loop, what happens to them:
//
//   1. nothing is known yet: each row has its ring, hers (the book) is ticked and drawn round in ink,
//      „Abstimmen“ is the one button,
//   2. the vote is counted: the rows fill with a bar each, from the left, the share beside it, hers in
//      the accent wash with a check — and the button gives way to the line that says how many voted.
//
// It is a drawing, not the screen: an invented question, invented shares (copy/settings.ts →
// `whatsNew.demo`), no poll, no store, nothing to tap (the panel is `inert`). Where the app has the
// words the drawing uses them — „Umfrage · eine Antwort“, „Abstimmen“, „Deine Stimme ist endgültig.“
// and „10 Stimmen“ are the Feed's own (`copy/feed.ts`).
const copy = settings.whatsNew.demo.feedPolls
const rows = [...copy.options.map((option) => ({ ...option, book: null, mine: false })), { text: copy.book.title, percent: copy.book.percent, book: copy.book, mine: true }]
</script>

<template>
  <div class="flex flex-col" inert>
    <p class="eyebrow flex items-center gap-xs">
      <UiIcon name="poll" :size="14" class="text-ink-faint" />
      <span>{{ feed.poll.eyebrow(false, false) }}</span>
    </p>
    <p class="book-title mt-xs text-callout text-ink">{{ copy.question }}</p>

    <ul class="mt-md flex flex-col gap-sm">
      <li v-for="row in rows" :key="row.text" class="flex">
        <div class="relative flex min-h-(--size-row) w-full items-center gap-ms overflow-hidden rounded-md px-md py-xs edge">
          <!-- The result: the ground, the bar (its width is the share) and, in the accent wash, hers. -->
          <span class="result absolute inset-0 bg-fill" aria-hidden="true" />
          <span
            class="bar absolute inset-y-0 left-0"
            :class="row.mine ? 'bg-accent-soft' : 'bg-fill-strong'"
            :style="{ width: `${row.percent}%` }"
            aria-hidden="true"
          />
          <!-- Hers, before the vote: the ink ring round the row she ticked. -->
          <span v-if="row.mine" class="chosen absolute inset-0 rounded-md ring-2 ring-ink ring-inset" aria-hidden="true" />

          <span class="tick relative flex size-(--spacing-lg) shrink-0 items-center justify-center rounded-pill edge" aria-hidden="true">
            <span v-if="row.mine" class="chosen absolute inset-0 flex items-center justify-center rounded-pill bg-ink text-on-ink">
              <UiIcon name="check" :size="14" />
            </span>
          </span>

          <UiCover v-if="row.book" class="relative shrink-0" size="xxs" :title="row.book.title" :authors="[row.book.author]" decorative />

          <span class="relative flex min-w-0 flex-1 flex-col">
            <span class="font-serif text-caption break-words text-ink">{{ row.text }}</span>
            <span v-if="row.book" class="text-footnote text-ink-faint">{{ row.book.author }}</span>
          </span>

          <span class="result figures relative text-caption" :class="row.mine ? 'text-accent-ink' : 'text-ink-muted'">{{ row.percent }} %</span>
          <span class="result relative flex size-(--spacing-md) shrink-0 items-center justify-center text-accent-ink" aria-hidden="true">
            <UiIcon v-if="row.mine" name="check" :size="16" />
          </span>
        </div>
      </li>
    </ul>

    <!-- One line under the rows, two states in the same place: the button before the vote, the count after. -->
    <div class="mt-md grid">
      <div class="vote col-start-1 row-start-1 flex items-center justify-between gap-md">
        <p class="min-w-0 text-footnote text-ink-muted">{{ feed.poll.hintFinal }}</p>
        <UiButton size="sm" tabindex="-1">{{ feed.poll.vote }}</UiButton>
      </div>
      <p class="result figures col-start-1 row-start-1 flex items-center self-center text-meta text-ink-faint">{{ feed.poll.total(copy.voters) }}</p>
    </div>
  </div>
</template>

<style scoped>
/* One turn of the loop is one vote: the tick lands, the vote is counted, the bars fill in, the result
   holds, and it all lets go for the next turn. Three turns of the app's own loop token (`wave`), so the
   poll has time to be read, on its `wave` curve; it stops dead under Reduce Motion (ui.css), where the
   still below shows the result — the bars filled and hers checked — because that is what a poll is for. */
.tick,
.vote {
  animation: whats-new-poll-before calc(var(--duration-wave) * 3) var(--ease-wave) infinite;
}
.chosen {
  opacity: 0;
  animation: whats-new-poll-chosen calc(var(--duration-wave) * 3) var(--ease-wave) infinite;
}
.result {
  opacity: 0;
  animation: whats-new-poll-after calc(var(--duration-wave) * 3) var(--ease-wave) infinite;
}
.bar {
  transform-origin: left;
  scale: 0 1;
  animation: whats-new-poll-bar calc(var(--duration-wave) * 3) var(--ease-wave) infinite;
}

/* What the member sees before the vote: the ring, the button — gone once it is counted. */
@keyframes whats-new-poll-before {
  0%,
  42% {
    opacity: 1;
  }
  52%,
  92% {
    opacity: 0;
  }
  100% {
    opacity: 1;
  }
}

/* Her tick: it lands by a quarter, is held, and is taken over by the result. */
@keyframes whats-new-poll-chosen {
  0%,
  14% {
    opacity: 0;
  }
  26%,
  42% {
    opacity: 1;
  }
  52%,
  100% {
    opacity: 0;
  }
}

/* What the member sees after: the share, the check, the count. */
@keyframes whats-new-poll-after {
  0%,
  48% {
    opacity: 0;
  }
  62%,
  90% {
    opacity: 1;
  }
  98%,
  100% {
    opacity: 0;
  }
}

/* The bar grows from the left over the same stretch, and is gone (unseen) before it starts over. */
@keyframes whats-new-poll-bar {
  0%,
  48% {
    scale: 0 1;
    opacity: 1;
  }
  68%,
  90% {
    scale: 1 1;
    opacity: 1;
  }
  98% {
    scale: 1 1;
    opacity: 0;
  }
  100% {
    scale: 0 1;
    opacity: 0;
  }
}

/* Reduce Motion: nothing travels, so the still is the whole story — the result, all of it at once. */
@media (prefers-reduced-motion: reduce) {
  .tick,
  .vote,
  .chosen {
    opacity: 0;
  }
  .result {
    opacity: 1;
  }
  .bar {
    scale: 1 1;
    opacity: 1;
  }
}
</style>
