<script setup lang="ts">
import { matching, reasonSentence } from '~/copy/matching'
import { reasonBook, type Reason } from '~/data/matching'
import type { Book } from '~/data/profile'

// „Was euch verbindet“ (layout C, the member sheet): what the database says the two share
// (`sharedWith()`, data/matching.ts) as sentences (copy/matching.ts), on the one raised card
// of the profile. The strongest reason leads in the serif, the next two follow quietly, and
// the cover of the first book among them stands beside them. Gesprächsstoff, if there is
// one, comes last under its own label. Nothing in common yet: the quiet sentence instead.
const props = withDefaults(
  defineProps<{
    reasons: readonly Reason[]
    /** Her books (Lieblingsbücher, SuB, Nicht meins): a book they share shows her stored cover where the title matches. */
    books?: readonly Book[]
  }>(),
  { books: () => [] },
)

const MAX = 3

const lines = computed(() => props.reasons.filter((reason) => reason.kind !== 'spark').slice(0, MAX))
const spark = computed(() => props.reasons.find((reason) => reason.kind === 'spark') ?? null)
/** The first book any reason is about (the spark's too), with her cover where she has one. */
const book = computed(() => {
  for (const reason of [...lines.value, ...(spark.value ? [spark.value] : [])]) {
    const found = reasonBook(reason)
    if (!found) continue
    const key = found.title.trim().toLocaleLowerCase('de-DE')
    const hers = props.books.find((b) => b.title.trim().toLocaleLowerCase('de-DE') === key)
    return { title: found.title, author: found.author ?? hers?.author ?? null, cover: hers?.cover ?? null }
  }
  return null
})
</script>

<template>
  <article class="flex flex-col rounded-lg bg-surface-raised p-inset shadow-raised edge-faint" data-testid="profile.shared">
    <p class="eyebrow">{{ matching.title }}</p>
    <div v-if="lines.length || spark" class="mt-ms flex items-start gap-ms">
      <UiCover v-if="book" :title="book.title" :authors="book.author ? [book.author] : []" :src="book.cover" size="sm" decorative />
      <div class="flex min-w-0 flex-col gap-sm">
        <ul v-if="lines.length" class="flex flex-col gap-xs">
          <li
            v-for="(reason, index) in lines"
            :key="index"
            :class="index === 0 ? 'book-title text-callout text-ink' : 'text-subhead text-ink-muted'"
            data-testid="profile.sharedReason"
          >
            {{ reasonSentence(reason) }}
          </li>
        </ul>
        <p v-if="spark" class="flex flex-col gap-xxs" data-testid="profile.sharedSpark">
          <span class="eyebrow text-ink-faint">{{ matching.spark }}</span>
          <span class="text-subhead text-ink-muted">{{ reasonSentence(spark) }}</span>
        </p>
      </div>
    </div>
    <p v-else class="mt-xs text-subhead text-ink-muted" data-testid="profile.sharedNothing">{{ matching.nothingYet }}</p>
  </article>
</template>
