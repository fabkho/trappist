<script setup lang="ts">
/** What a shelf lists: a book (with its author) or a series or film (a poster, no author). */
type Item = { title: string; author?: string | null; cover?: string | null; isbn?: string | null; blurb?: string | null }

/**
 * One pile of her books as one horizontal row of covers, the title under each: Lieblingsbücher,
 * SuB-Leichen and Nicht meins all look like this (the owner's test round 4), a row that scrolls
 * sideways when ten books do not fit (Libellus' shelf). Her Lieblings-Serien & Filme are the same row
 * with posters (`kind="screen"`). The default slot is what follows the last
 * book on her own profile: a „+“ place. `data-shelf` names each place so a book added on the spot can
 * move the rest aside (shelfFlight.ts).
 */
withDefaults(
  defineProps<{
    /** The heading's id, for the section's name. */
    id: string
    heading: string
    /** A line under the heading (what a SuB is). */
    hint?: string
    books: readonly Item[]
    /** The kind in the places' names (`<kind>-<title>`). */
    kind: 'top' | 'sub' | 'hate' | 'screen'
    /** The covers' light: the favourites. */
    glow?: boolean
    /** Another member's books: a tap opens the book (`open`), so each place is a button. */
    openable?: boolean
    /** `data-testid`s: the section, the row, one book, the hint. */
    testids: { section: string; shelf: string; book: string; hint?: string }
  }>(),
  { hint: undefined, glow: false, openable: false },
)
const emit = defineEmits<{ open: [book: Item] }>()
</script>

<template>
  <section :aria-labelledby="id" :data-testid="testids.section">
    <div class="flex min-h-(--size-touch) flex-col justify-center">
      <h2 :id="id" class="eyebrow">{{ heading }}</h2>
    </div>
    <p v-if="hint" class="text-caption text-ink-faint" :data-testid="testids.hint">{{ hint }}</p>
    <div class="scrollbar-none -mx-screen flex gap-ms overflow-x-auto px-screen pb-xs" :class="hint ? 'pt-ms' : 'pt-sm'" :data-testid="testids.shelf">
      <component
        :is="openable ? 'button' : 'div'"
        v-for="book in books"
        :key="`${kind}-${book.title}`"
        class="flex w-(--size-cover-lg) shrink-0 flex-col gap-sm"
        :data-shelf="`${kind}-${book.title}`"
        :type="openable ? 'button' : undefined"
        :class="openable ? 'text-left' : undefined"
        :data-testid="testids.book"
        @click="openable ? emit('open', book) : undefined"
      >
        <UiCover
          :title="book.title"
          :authors="book.author ? [book.author] : []"
          :src="book.cover ?? null"
          :kind="kind === 'screen' ? 'screen' : 'book'"
          size="lg"
          :glow="glow"
          decorative
        />
        <span class="book-title line-clamp-2 text-caption text-ink wrap-anywhere">{{ book.title }}</span>
      </component>
      <slot />
    </div>
  </section>
</template>
