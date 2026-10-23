<script setup lang="ts">
import { feedBook as copy } from '~/copy/feedBook'
import type { ItemBook } from '~/stores/chat'

// A book card in the thread (G7, D10, docs/plans/groups.md „The book card“): the Feed's reading card, finished card or
// passage panel (`components/book`, props only), sized for the bubble, on a raised paper card like the phone card (hers
// and mine look the same), her words under it. A tap on the book says `open` (the profile's book sheet: cover, „In <App>
// öffnen“). The default slot takes the quote of the message it answers (r10), on top.
defineProps<{
  book: ItemBook
  words: string
  /** A card that points at a chapter of a buddy read (G11): its number, said by the app („Kapitel 7“), opens the thread. */
  chapter?: string | null
}>()
const emit = defineEmits<{ open: []; openChapter: [] }>()
</script>

<template>
  <div class="w-full edge rounded-lg bg-surface-raised p-md shadow-raised" :data-status="book.status" data-testid="chat.bookCard">
    <slot />
    <button v-if="chapter" type="button" class="mb-sm flex min-h-(--size-touch) items-center gap-xs text-callout text-accent" data-testid="chat.bookChapter" @click="emit('openChapter')">
      <UiIcon name="read" :size="16" />{{ chapter }}
    </button>
    <BookQuotePanel v-if="book.status === 'quote'" :book="book" testid="chat" flush :hint="copy.card.openHint" @open-quote="emit('open')" />
    <BookReadingCard v-else :book="book" testid="chat" cover-size="md" flush @open-book="emit('open')" />
    <p v-if="words" class="mt-md text-body break-words whitespace-pre-wrap text-ink" data-testid="chat.bookWords">{{ words }}</p>
  </div>
</template>
