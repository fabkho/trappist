<script setup lang="ts">
import { feedBook } from '~/copy/feedBook'
import { settings } from '~/copy/settings'

// The drawing for `art: feed-books` (book posts in the Feed; the note item says „Neu im Feed: Teile, was du
// gerade liest …“). Two things from `components/feed/FeedBookReading.vue` and `FeedBookCall.vue`, one above the
// other, and in the turn of the loop what each one does:
//
//   1. a book post „Lese gerade“: the cover, the status chip, title and author, and the page bar — it fills
//      from 112 to 208 of 320 pages, the page and the share beside it change with it,
//   2. a „Wer liest mit?“ row: the faces of those who are in, and her tap on „Ich bin dabei“ — the button
//      turns into „Du bist dabei“, her face joins the others, and the line names her too.
//
// A drawing, not the screen: an invented book, invented members and pages (copy/settings.ts →
// `whatsNew.demo`), no post, no store, nothing to tap (the panel is `inert`). Where the app has the words the
// drawing uses them: the chip, „Seite 112 / 320“, „Ich bin dabei“, „Du bist dabei“ and the line over the faces are
// the Feed's own (`copy/feedBook.ts`).
const copy = settings.whatsNew.demo.feedBooks
const { book } = copy
const percent = (page: number) => Math.round((page / book.pageCount) * 100)
const before = { page: feedBook.card.pageOf(book.pageBefore, book.pageCount), percent: feedBook.card.percent(percent(book.pageBefore)) }
const after = { page: feedBook.card.pageOf(book.pageAfter, book.pageCount), percent: feedBook.card.percent(percent(book.pageAfter)) }
const names = copy.joiners.map((joiner) => joiner.name)
const lineBefore = feedBook.buddy.who(names, 0)
const lineAfter = feedBook.buddy.who([...names, feedBook.buddy.me], 0)
</script>

<template>
  <div class="flex flex-col gap-md" inert>
    <!-- 1. The book post: the cover, the chip, the page bar that fills. -->
    <div class="flex gap-md rounded-md bg-fill p-ms edge-faint">
      <UiCover :title="book.title" :authors="[book.author]" size="md" decorative />
      <span class="flex min-w-0 flex-1 flex-col gap-xs">
        <span class="eyebrow inline-flex items-center gap-xs self-start rounded-pill bg-accent-soft px-sm py-xxs text-accent-ink">
          <UiIcon name="book" :size="12" />
          {{ feedBook.status.reading }}
        </span>
        <span class="book-title line-clamp-2 text-callout">{{ book.title }}</span>
        <span class="truncate text-caption text-ink-muted">{{ book.author }}</span>

        <span class="mt-auto flex flex-col gap-xs">
          <!-- The bar is the app's (`UiProgress`): a hairline, the lamp colour for what is read; here its fill grows. -->
          <span class="relative block h-(--stroke-focus) w-full overflow-hidden rounded-pill bg-hairline-strong" aria-hidden="true">
            <span class="page absolute inset-0 rounded-pill bg-accent" :style="{ '--read-before': book.pageBefore / book.pageCount, '--read-after': book.pageAfter / book.pageCount }" />
          </span>
          <span class="figures grid text-meta text-ink-faint">
            <span class="read-old col-start-1 row-start-1 flex justify-between"><span>{{ before.page }}</span><span>{{ before.percent }}</span></span>
            <span class="read-new col-start-1 row-start-1 flex justify-between"><span>{{ after.page }}</span><span>{{ after.percent }}</span></span>
          </span>
        </span>
      </span>
    </div>

    <!-- 2. „Wer liest mit?“: the faces, who they are in one line, and the one button that joins. -->
    <div class="flex flex-col gap-md">
      <div class="flex min-w-0 items-center gap-sm">
        <span class="flex shrink-0 -space-x-xs">
          <UiAvatar
            v-for="joiner in copy.joiners"
            :key="joiner.initials"
            :initials="joiner.initials"
            size="xs"
            solid
            class="ring-(length:--stroke-focus) ring-surface"
          />
          <UiAvatar :initials="copy.me.initials" size="xs" solid class="face ring-(length:--stroke-focus) ring-surface" />
        </span>
        <span class="grid min-w-0 text-caption text-ink-muted">
          <span class="before col-start-1 row-start-1 line-clamp-2">{{ lineBefore }}</span>
          <span class="after col-start-1 row-start-1 line-clamp-2">{{ lineAfter }}</span>
        </span>
      </div>

      <!-- Two buttons in the same place: the one before her tap (it is pressed), and the one after it. -->
      <div class="grid">
        <UiButton class="before press col-start-1 row-start-1" tone="primary" size="md" block tabindex="-1">
          <UiIcon name="plus" :size="16" bold />
          {{ feedBook.buddy.join }}
        </UiButton>
        <UiButton class="after col-start-1 row-start-1" tone="quiet" size="md" block tabindex="-1">
          <UiIcon name="check" :size="16" bold />
          {{ feedBook.buddy.joined }}
        </UiButton>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* One turn of the loop is one reading and one tap: the pages go up, the tap lands, her face joins, it holds,
   and it lets go for the next turn. Three turns of the app's own loop token (`wave`) on its `wave` curve; it
   stops dead under Reduce Motion (ui.css), where the still below shows the end of it — the bar filled to
   208 pages, her face among the others, „Du bist dabei“. */
.page {
  transform-origin: left;
  scale: var(--read-before) 1;
  animation: whats-new-books-page calc(var(--duration-wave) * 3) var(--ease-wave) infinite;
}
.read-old {
  animation: whats-new-books-read-old calc(var(--duration-wave) * 3) var(--ease-wave) infinite;
}
.read-new {
  opacity: 0;
  animation: whats-new-books-read-new calc(var(--duration-wave) * 3) var(--ease-wave) infinite;
}
.before {
  animation: whats-new-books-before calc(var(--duration-wave) * 3) var(--ease-wave) infinite;
}
.after {
  opacity: 0;
  animation: whats-new-books-after calc(var(--duration-wave) * 3) var(--ease-wave) infinite;
}
.press {
  animation:
    whats-new-books-before calc(var(--duration-wave) * 3) var(--ease-wave) infinite,
    whats-new-books-press calc(var(--duration-wave) * 3) var(--ease-wave) infinite;
}
.face {
  opacity: 0;
  animation: whats-new-books-face calc(var(--duration-wave) * 3) var(--ease-wave) infinite;
}

/* The pages: from where she was to where she is, and back (unseen, under the fade) for the next turn. */
@keyframes whats-new-books-page {
  0%,
  8% {
    scale: var(--read-before) 1;
  }
  26%,
  92% {
    scale: var(--read-after) 1;
  }
  100% {
    scale: var(--read-before) 1;
  }
}

/* The page text turns while the bar grows: the old words give way to the new ones. */
@keyframes whats-new-books-read-old {
  0%,
  14% {
    opacity: 1;
  }
  22%,
  92% {
    opacity: 0;
  }
  100% {
    opacity: 1;
  }
}
@keyframes whats-new-books-read-new {
  0%,
  14% {
    opacity: 0;
  }
  22%,
  92% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

/* What is said before: the old line and the button that asks — gone once she has tapped. */
@keyframes whats-new-books-before {
  0%,
  54% {
    opacity: 1;
  }
  62%,
  92% {
    opacity: 0;
  }
  100% {
    opacity: 1;
  }
}

/* What is said after the tap: the line that names her and the button that answers. */
@keyframes whats-new-books-after {
  0%,
  54% {
    opacity: 0;
  }
  62%,
  92% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

/* The tap: the button gives a little under the finger. */
@keyframes whats-new-books-press {
  0%,
  44% {
    scale: 1;
  }
  50% {
    scale: 0.96;
  }
  56%,
  100% {
    scale: 1;
  }
}

/* Her face arrives with the answer and stays. */
@keyframes whats-new-books-face {
  0%,
  56% {
    opacity: 0;
    translate: calc(-1 * var(--spacing-sm)) 0;
  }
  66%,
  92% {
    opacity: 1;
    translate: 0 0;
  }
  100% {
    opacity: 0;
    translate: calc(-1 * var(--spacing-sm)) 0;
  }
}

/* Reduce Motion: nothing travels, so the still is the end — pages read, her face in, the tap answered. */
@media (prefers-reduced-motion: reduce) {
  .page {
    scale: var(--read-after) 1;
  }
  .before,
  .read-old {
    opacity: 0;
  }
  .after,
  .read-new,
  .face {
    opacity: 1;
    translate: 0 0;
  }
}
</style>
