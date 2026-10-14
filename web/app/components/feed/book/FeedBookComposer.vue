<script setup lang="ts">
import { feed as copy } from '~/copy/feed'
import { feedBook } from '~/copy/feedBook'
import type { MockBook } from './mock'

// How a book post is made (prototype): in the composer's sheet the kind pills get a third one, „Buch“. Then one
// search for the book (the existing `BookSearchPalette`: Open Library, ISBN, Klappentext; the chosen book shows as
// a row with „Ändern“), one choice of what she shares (Lese gerade · Gerade beendet · Wer liest mit? · Stelle) and
// only the fields of that choice: the page she is on, her stars and one line, the day a buddy read starts, or the
// passage and its page. Her words are optional, then the visibility, always in view, as for every post.
// The search palette itself is not redrawn here: it is the profile's, unchanged.
type Status = 'reading' | 'finished' | 'buddy' | 'quote'
const props = defineProps<{ book: MockBook; status: Status }>()
const open = defineModel<boolean>('open', { required: true })

const status = ref<Status>(props.status)
const visibility = ref<'all' | 'friends'>('all')
const page = ref('120')
const stars = ref(4)
const verdict = ref('Hat mich bis zur letzten Seite nicht losgelassen.')
const from = ref('2026-11-01')
const quote = ref('Ach, Luise, lass … das ist ein zu weites Feld.')
const quotePage = ref('299')
const words = ref(
  props.status === 'buddy'
    ? 'Hat jemand Lust, das zusammen zu lesen? Ein Kapitel pro Woche, sonntags tauschen wir uns aus.'
    : props.status === 'reading'
      ? 'Ich bin begeistert, so viel Sprache auf so wenigen Seiten.'
      : '',
)

const STATUSES: { value: Status; icon: 'book' | 'check' | 'people' | 'quote' }[] = [
  { value: 'reading', icon: 'book' },
  { value: 'finished', icon: 'check' },
  { value: 'buddy', icon: 'people' },
  { value: 'quote', icon: 'quote' },
]
const KINDS = [
  { key: 'text', icon: 'quote', label: copy.composer.kinds.text },
  { key: 'image', icon: 'camera', label: copy.composer.kinds.image },
  { key: 'book', icon: 'book', label: feedBook.composer.kindBook },
] as const
const day = computed(() => {
  const d = new Date(`${from.value}T12:00:00`)
  return d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })
})
</script>

<template>
  <UiSheet v-model:open="open" :title="copy.composer.title" :action="copy.composer.share" testid="feed.composer">
    <div class="flex flex-col gap-md">
      <div class="flex flex-wrap gap-sm" role="radiogroup" :aria-label="copy.composer.kindLabel">
        <UiPill v-for="kind in KINDS" :key="kind.key" radio :pressed="kind.key === 'book'">
          <span class="inline-flex items-center gap-xs"><UiIcon :name="kind.icon" :size="15" />{{ kind.label }}</span>
        </UiPill>
      </div>

      <!-- Das Buch: the search's answer as a row. -->
      <section class="flex flex-col gap-sm" aria-labelledby="fb-book">
        <h3 id="fb-book" class="eyebrow">{{ feedBook.composer.book }}</h3>
        <div class="flex items-center gap-ms rounded-md bg-fill p-ms edge-faint" data-testid="feed.composerBook">
          <UiCover :title="book.title" :authors="[book.author!]" :src="book.cover" size="sm" decorative />
          <div class="flex min-w-0 flex-1 flex-col">
            <span class="book-title truncate text-callout">{{ book.title }}</span>
            <span class="truncate text-caption text-ink-muted">{{ book.author }}</span>
          </div>
          <UiButton tone="quiet" size="sm">{{ feedBook.composer.change }}</UiButton>
        </div>
      </section>

      <!-- Was teilen: one of four. -->
      <section class="flex flex-col gap-sm" aria-labelledby="fb-status">
        <h3 id="fb-status" class="eyebrow">{{ feedBook.composer.statusLabel }}</h3>
        <div class="flex flex-wrap gap-sm" role="radiogroup" :aria-label="feedBook.composer.statusLabel">
          <UiPill v-for="s in STATUSES" :key="s.value" radio :pressed="status === s.value" :data-testid="`feed.status.${s.value}`" @click="status = s.value">
            <span class="inline-flex items-center gap-xs"><UiIcon :name="s.icon" :size="15" />{{ feedBook.status[s.value] }}</span>
          </UiPill>
        </div>
      </section>

      <!-- Only the fields of that choice. -->
      <div v-if="status === 'reading'" class="flex items-end gap-md" data-testid="feed.fieldsReading">
        <div class="w-(--size-touch) min-w-0 flex-1">
          <UiField id="fb-page" v-model="page" :label="feedBook.composer.page" inputmode="numeric" :hint="feedBook.composer.pageHint" />
        </div>
        <p class="figures pb-xl text-body text-ink-muted">{{ feedBook.composer.of }} {{ book.pages }}</p>
      </div>

      <div v-else-if="status === 'finished'" class="flex flex-col gap-md" data-testid="feed.fieldsFinished">
        <section class="flex flex-col gap-xs" aria-labelledby="fb-rating">
          <h3 id="fb-rating" class="eyebrow">{{ feedBook.composer.rating }}</h3>
          <div class="-ml-xs flex" role="radiogroup" :aria-label="feedBook.composer.rating">
            <button
              v-for="n in 5"
              :key="n"
              type="button"
              role="radio"
              :aria-checked="stars === n"
              :aria-label="feedBook.rating.label(n)"
              class="flex size-(--size-touch) items-center justify-center text-title text-accent"
              @click="stars = n"
            >
              {{ n <= stars ? '★' : '☆' }}
            </button>
          </div>
        </section>
        <UiField id="fb-verdict" v-model="verdict" :label="feedBook.composer.verdict" :placeholder="feedBook.composer.verdictPlaceholder" maxlength="140" />
      </div>

      <div v-else-if="status === 'buddy'" data-testid="feed.fieldsBuddy">
        <UiRowGroup>
          <UiDateRow v-model="from" :label="feedBook.composer.from" :text="day" testid="feed.buddyDate" />
        </UiRowGroup>
        <p class="mt-xs text-caption text-ink-muted">{{ feedBook.composer.fromHint }}</p>
      </div>

      <div v-else class="flex flex-col gap-md" data-testid="feed.fieldsQuote">
        <UiTextArea id="fb-quote" v-model="quote" :label="feedBook.composer.quote" :placeholder="feedBook.composer.quotePlaceholder" />
        <UiField id="fb-qpage" v-model="quotePage" :label="feedBook.composer.quotePage" inputmode="numeric" :hint="feedBook.composer.quoteNote" />
      </div>

      <UiTextArea id="fb-words" v-model="words" :label="feedBook.composer.words" :placeholder="feedBook.composer.wordsPlaceholder" />

      <section class="flex flex-col gap-sm" aria-labelledby="fb-who">
        <h3 id="fb-who" class="eyebrow">{{ copy.composer.who }}</h3>
        <div class="flex flex-wrap gap-sm" role="radiogroup" :aria-label="copy.composer.whoLabel">
          <UiPill radio :pressed="visibility === 'all'" @click="visibility = 'all'">
            <span class="inline-flex items-center gap-xs"><UiIcon name="globe" :size="15" />{{ copy.card.visibility.all }}</span>
          </UiPill>
          <UiPill radio :pressed="visibility === 'friends'" @click="visibility = 'friends'">
            <span class="inline-flex items-center gap-xs"><UiIcon name="people" :size="15" />{{ copy.card.visibility.friends }}</span>
          </UiPill>
        </div>
        <p class="text-caption text-ink-muted">{{ visibility === 'all' ? copy.composer.whyAll : copy.composer.whyFriends }}</p>
      </section>
    </div>
  </UiSheet>
</template>
