<script setup lang="ts">
import { buddyRead as copy } from '~/copy/buddyRead'

// The head of a chapter's thread (docs/plans/groups.md, mock g12): the thread begins with its chapter: „Kapitel 7“ in the serif, the
// chapter's title, and on the mono line the book (small) and „12 Kommentare“. Props only. A title that
// is only the chapter's own number is not said twice.
const props = defineProps<{
  /** „Kapitel 7“ (or „Das ganze Buch“). */
  label: string
  title: string
  book: { title: string }
  count: number
}>()
const subtitle = computed(() => (props.title && props.title !== props.label ? props.title : null))
</script>

<template>
  <div class="flex flex-col items-center gap-sm pt-lg text-center" data-testid="buddy.threadHead">
    <h2 class="book-title text-title" data-testid="buddy.threadLabel">{{ label }}</h2>
    <p v-if="subtitle" class="text-subhead text-ink-muted" data-testid="buddy.threadTitle">{{ subtitle }}</p>
    <p class="figures text-meta text-ink-faint" data-testid="buddy.threadMeta">{{ book.title }} · {{ copy.thread.comments(count) }}</p>
  </div>
</template>
