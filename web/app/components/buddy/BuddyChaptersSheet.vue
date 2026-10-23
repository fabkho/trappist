<script setup lang="ts">
import type { ChapterPlan } from '#layers/chat/app/types/adapter'
import {
  DEFAULT_PAGES_PER_PART,
  GROUPING_ABOVE,
  groupingsFor,
  planByCount,
  planByPages,
  planProblem,
} from '#layers/chat/app/utils/chapters'
import BookSearchPalette from '~/components/wizard/BookSearchPalette.vue'
import { buddyRead as copy } from '~/copy/buddyRead'
import type { BookSuggestion } from '~/data/bookSearch'
import type { BookDraftBook } from '~/data/bookMoment'

// „Kapitel einteilen“ (docs/plans/groups.md, mock g14) and „Neuer Buddy-Read“, which is the same sheet with the book first: a
// `UiSegmented` „Nach Kapiteln“ / „Nach Seiten“, „Wie viele Kapitel hat das Buch?“ (digits, 1–100) or „Seitenzahl“ with „Seiten je Teil“
// (50), the preview rows („Kapitel 1“ … and „Das ganze Buch“ last), above 30 chapters „je 2 zusammen“ / „je 3 zusammen“, and the action.
// Props only: the arithmetic is the layer's (`chapters.ts`), the call the screen's. Admins only (the screens that open it say so).
const props = withDefaults(
  defineProps<{
    /** `new`: the book is picked in the sheet (`book`), `divide`: a read that has its book. */
    mode: 'divide' | 'new'
    busy?: boolean
    error?: string | null
    /** The words on a book that is already there (the divide sheet's subtitle). */
    bookTitle?: string | null
  }>(),
  { busy: false, error: null, bookTitle: null },
)
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ submit: [plan: ChapterPlan | null, book: BookDraftBook | null] }>()

const from = ref<'count' | 'pages'>('count')
const count = ref('')
const per = ref(1)
const pageCount = ref('')
const pagesPer = ref(String(DEFAULT_PAGES_PER_PART))
const book = ref<BookDraftBook | null>(null)
const searching = ref(false)

watch(open, (isOpen) => {
  if (!isOpen) return
  from.value = 'count'
  count.value = ''
  per.value = 1
  pageCount.value = ''
  pagesPer.value = String(DEFAULT_PAGES_PER_PART)
  book.value = null
})

const digits = (value: string) => value.replace(/\D/g, '').slice(0, 5)
const num = (value: string): number | null => (/^[0-9]{1,5}$/.test(value) ? Number(value) : null)

const countN = computed(() => num(count.value))
const groupings = computed(() => (from.value === 'count' && countN.value !== null ? groupingsFor(countN.value) : [1]))
watch(groupings, (list) => {
  if (!list.includes(per.value)) per.value = 1
})

const plan = computed<ChapterPlan | null>(() => {
  if (from.value === 'count') {
    if (planProblem({ from: 'count', count: countN.value, per: per.value }) !== null) return null
    return { from: 'count', count: countN.value!, per: per.value }
  }
  const per_ = num(pagesPer.value)
  if (planProblem({ from: 'pages', pageCount: num(pageCount.value), per: per_ }) !== null) return null
  return { from: 'pages', pageCount: num(pageCount.value)!, per: per_! }
})
const ranges = computed(() => {
  if (!plan.value) return []
  return plan.value.from === 'count' ? planByCount(plan.value.count!, plan.value.per ?? 1) : planByPages(plan.value.pageCount!, plan.value.per ?? DEFAULT_PAGES_PER_PART)
})
const typedSomething = computed(() => (from.value === 'count' ? count.value !== '' : pageCount.value !== ''))
const problem = computed(() => (typedSomething.value && !plan.value ? from.value : null))
const needsBook = computed(() => props.mode === 'new')
const ready = computed(() => !props.busy && (needsBook.value ? book.value !== null : true) && (plan.value !== null || (needsBook.value && !typedSomething.value)))

function pick(suggestion: BookSuggestion) {
  book.value = { title: suggestion.title, author: suggestion.author, source: suggestion.cover, isbn: suggestion.isbn, blurb: suggestion.blurb }
}
function typed(title: string) {
  book.value = { title, author: '', source: null, isbn: null, blurb: null }
}
function submit() {
  if (!ready.value) return
  emit('submit', plan.value, book.value)
}

const modes = [
  { value: 'count', label: copy.setup.byCount },
  { value: 'pages', label: copy.setup.byPages },
] as const
const id = useId()
</script>

<template>
  <UiSheet
    v-model:open="open"
    :title="mode === 'new' ? copy.setup.newTitle : copy.setup.divideTitle"
    :action="mode === 'new' ? copy.setup.start : copy.setup.divide"
    :action-disabled="!ready"
    testid="buddy.setup"
    @action="submit"
  >
    <div class="flex flex-col gap-lg pb-lg">
      <section v-if="mode === 'new'" class="flex flex-col gap-sm" :aria-labelledby="`${id}-book`">
        <h3 :id="`${id}-book`" class="eyebrow">{{ copy.setup.bookHeading }}</h3>
        <div v-if="book" class="edge flex min-h-(--size-row) items-center gap-ms rounded-md bg-fill px-md py-sm" data-testid="buddy.setupBook">
          <UiCover size="sm" :title="book.title" :authors="book.author ? [book.author] : []" decorative />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="book-title truncate text-callout">{{ book.title }}</span>
            <span v-if="book.author" class="truncate text-caption text-ink-muted">{{ book.author }}</span>
          </span>
          <UiButton tone="quiet" size="sm" :disabled="busy" data-testid="buddy.setupBookChange" @click="searching = true">{{ copy.setup.chooseBook }}</UiButton>
        </div>
        <UiButton v-else tone="secondary" size="md" block data-testid="buddy.setupBookSearch" @click="searching = true">
          <span class="inline-flex items-center gap-xs"><UiIcon name="search" :size="16" />{{ copy.setup.chooseBook }}</span>
        </UiButton>
      </section>
      <p v-else-if="bookTitle" class="book-title text-title" data-testid="buddy.setupTitle">{{ bookTitle }}</p>

      <UiSegmented v-model="from" :options="modes" :label="copy.setup.modeLabel" testid="buddy.setupMode" :disabled="busy" />

      <div v-if="from === 'count'" class="flex flex-col gap-md">
        <UiField
          :id="`${id}-count`"
          v-model="count"
          :label="copy.setup.countLabel"
          inputmode="numeric"
          autocomplete="off"
          :error="problem === 'count' ? copy.setup.countProblem : null"
          data-testid="buddy.setupCount"
          @update:model-value="(value: string) => (count = digits(value))"
        />
        <div v-if="groupings.length > 1" class="flex flex-col gap-xs" role="radiogroup" :aria-label="copy.setup.groupingLabel" data-testid="buddy.setupGrouping">
          <h3 class="eyebrow">{{ copy.setup.groupingHeading }}</h3>
          <div class="flex flex-wrap gap-sm">
            <UiPill v-for="n in groupings" :key="n" radio :pressed="per === n" :data-testid="`buddy.setupGrouping.${n}`" @click="per = n">
              {{ copy.setup.grouping(n) }}
            </UiPill>
          </div>
          <p class="text-caption text-ink-muted">{{ copy.setup.groupingNote(GROUPING_ABOVE) }}</p>
        </div>
      </div>
      <div v-else class="flex flex-col gap-md">
        <UiField
          :id="`${id}-pages`"
          v-model="pageCount"
          :label="copy.setup.pagesLabel"
          inputmode="numeric"
          autocomplete="off"
          :error="problem === 'pages' ? copy.setup.pagesProblem : null"
          data-testid="buddy.setupPages"
          @update:model-value="(value: string) => (pageCount = digits(value))"
        />
        <UiField
          :id="`${id}-per`"
          v-model="pagesPer"
          :label="copy.setup.perLabel"
          :hint="copy.setup.perHint(num(pagesPer) ?? DEFAULT_PAGES_PER_PART)"
          inputmode="numeric"
          autocomplete="off"
          data-testid="buddy.setupPer"
          @update:model-value="(value: string) => (pagesPer = digits(value))"
        />
      </div>

      <section v-if="ranges.length" class="flex flex-col gap-xs" :aria-labelledby="`${id}-preview`" data-testid="buddy.setupPreview">
        <h3 :id="`${id}-preview`" class="eyebrow">{{ copy.setup.previewHeading }}</h3>
        <UiRowGroup as="ul">
          <li v-for="range in ranges" :key="range.from" class="preview-row" data-testid="buddy.setupPreviewRow">
            <span class="figures">{{ copy.range(range) }}</span>
            <span v-if="range.startPage" class="figures text-caption text-ink-muted">{{ copy.pages(range.startPage, range.endPage!) }}</span>
          </li>
          <li class="preview-row" data-testid="buddy.setupPreviewEnd">
            <span>{{ copy.whole }}</span>
          </li>
        </UiRowGroup>
      </section>

      <p class="text-caption text-ink-muted">{{ mode === 'new' ? copy.setup.newNote : copy.setup.note }}</p>
      <ErrorBanner v-if="error" data-testid="buddy.setupError">{{ error }}</ErrorBanner>
    </div>
    <BookSearchPalette v-model:open="searching" :initial="book?.title ?? ''" :index="1" testid="buddy.setupSearch" @pick="pick" @typed="typed" />
  </UiSheet>
</template>

<style scoped>
.preview-row {
  display: flex;
  min-height: var(--size-row);
  align-items: center;
  justify-content: space-between;
  gap: var(--spacing-md);
  padding: 0 var(--spacing-md);
  font-size: var(--text-body);
}
</style>
