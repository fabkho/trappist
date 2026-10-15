<script setup lang="ts">
import { shell } from '~/copy/shell'
import type { RecommendedBook } from '~/data/more'

/**
 * „Empfiehlt jedem“: the one book she would recommend to everyone, as a card under its own heading. Modelled on
 * Libellus' review row (reading/FinishedList.vue and book/History.vue, read-only): the cover at the left, the serif
 * title and the author under it, her sentence as a quote in the serif italic (History's `.note`, here up to
 * four lines), a fill under the finger. Another member's card is a button: a tap opens the book (`open`: the
 * member sheet's book sheet, which leads to the viewer's reading app). On her own profile it is a plain card, and
 * while she has none a dashed place leads to Profil bearbeiten (`own`, the same „+“ the shelves have).
 */
const props = defineProps<{
  book: RecommendedBook | null
  /** Her own profile: no tap on the card, and the dashed place while it is empty. */
  own?: boolean
  /** Another member's card: a tap emits `open`. */
  openable?: boolean
}>()
const emit = defineEmits<{ open: [book: RecommendedBook] }>()

const copy = shell.profile.recommend
const quote = computed(() => props.book?.note?.trim() || null)
</script>

<template>
  <section aria-labelledby="profile-recommend" data-testid="profile.recommend">
    <div class="flex min-h-(--size-touch) items-center">
      <h2 id="profile-recommend" class="eyebrow">{{ copy.heading }}</h2>
    </div>
    <component
      :is="openable ? 'button' : 'div'"
      v-if="book"
      class="card flex w-full items-start gap-inset rounded-md bg-fill p-inset text-left edge-faint"
      :class="openable && 'card-press'"
      :type="openable ? 'button' : undefined"
      :aria-label="openable ? copy.open(book.title) : undefined"
      data-testid="profile.recommendCard"
      @click="openable ? emit('open', book) : undefined"
    >
      <UiCover :title="book.title" :authors="book.author ? [book.author] : []" :src="book.cover" size="md" decorative />
      <span class="flex min-w-0 flex-1 flex-col gap-xxs">
        <span class="book-title title-wrap text-callout text-ink" data-testid="profile.recommendTitle">{{ book.title }}</span>
        <span v-if="book.author" class="truncate text-caption text-ink-muted" data-testid="profile.recommendAuthor">{{ book.author }}</span>
        <span v-if="quote" class="quote mt-xs text-callout text-ink-muted" data-testid="profile.recommendNote">{{ quote }}</span>
      </span>
    </component>
    <NuxtLink
      v-else-if="own"
      to="/profil/bearbeiten?feld=recommend"
      class="add-place flex min-h-(--size-row) items-center justify-center gap-sm rounded-md border border-dashed border-hairline-strong text-callout text-ink-muted"
      data-testid="profile.addRecommend"
    >
      <UiIcon name="plus" :size="16" />
      {{ copy.add }}
    </NuxtLink>
  </section>
</template>

<style scoped>
/* Her sentence as a quote, as Libellus' History shows a review: the serif italic, four lines at most. */
.quote {
  display: -webkit-box;
  overflow: hidden;
  font-family: var(--font-serif);
  font-style: italic;
  white-space: pre-line;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
}
/* Another member's card is a button: pressed, it gives a little (Libellus' press). */
.card-press,
.add-place {
  transition:
    transform var(--duration-instant) var(--ease-standard),
    background-color var(--duration-quick) var(--ease-standard);
}
.card-press:active,
.add-place:active {
  transform: scale(0.98);
}
@media (hover: hover) {
  .card-press:hover {
    background-color: var(--color-fill-strong);
  }
  .add-place:hover {
    background-color: var(--color-fill);
  }
}
</style>
