<script setup lang="ts">
import { wizardCopy } from '~/copy/wizard'
import { BOOK_SEARCH_DEBOUNCE_MS, bookQuery, isAbort } from '~/data/bookSearch'
import { SCREEN_TITLE_MAX } from '~/data/more'
import { screenSuggestionKey, type ScreenSuggestion } from '~/data/screenSearch'
import { useWizardStore } from '~/stores/wizard'
import type { ChosenHow } from './chosen'

/**
 * The series and film search of one place in the Lieblings-Serien & Filme (the book search's palette,
 * BookSearchPalette.vue, with TMDB behind it): over the page, which stays put behind it, blurred and veiled, a
 * raised card right above the keyboard. The query row is at its bottom (the search glyph in the lamp colour, the
 * field, clear, Abbrechen); the answers stack above it, the one closest to the query first: „… so eintragen“ (what
 * she typed, as it is), then TMDB's best match, then the rest, and at the far end the hint that she may simply
 * type a title.
 *
 * After two characters and a moment of quiet the phone asks our function `screens` (data/screenSearch.ts, which asks
 * TMDB from our server); a newer query aborts the one under way. Each answer is Libellus' search row: the poster,
 * the serif title, Film or Serie and the year in mono, a round +. A tap (or the Arrow keys and Return) takes it:
 * title, kind, year and poster go to the row (`pick`). Return without a chosen answer, or „… so eintragen“, takes
 * the title as typed (`typed`): the search only helps. Closed by Abbrechen, a tap on the page behind, a swipe down,
 * Escape or the system Back, without changing anything.
 *
 * The query is a WAI-ARIA combobox with its listbox. The frame (veil, card, query row, keyboard, drag, the modal layer
 * and the motion) is the UI layer's UiSearchPalette: the rest of the app is inert and focus comes back to the place's box. TMDB's attribution stands in „Über die App“ (Einstellungen)
 * and the privacy policy, as its terms ask.
 */
const props = defineProps<{
  /** Where the search starts: the title already in the box. */
  initial: string
  /** 1-based place in the list, for its name. */
  index: number
  /** `data-testid` prefix (`<screen>.title`): `Query`, `Suggestion`, `Typed`, `Cancel`, … */
  testid: string
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ pick: [screen: ScreenSuggestion, how: ChosenHow]; typed: [title: string, how: ChosenHow] }>()

const wizard = useWizardStore()
const copy = wizardCopy.screens
const id = useId()
const listId = `${id}-suggestions`
const optionId = (n: number) => `${id}-option-${n}`

const query = ref('')
const results = ref<ScreenSuggestion[]>([])
const searching = ref(false)
/** The query the results belong to; null before the first answer. */
const answered = ref<string | null>(null)
/** The chosen option: -1 none, 0 „so eintragen“, 1… the results. */
const active = ref(-1)
const posters = ref<Record<string, string | null>>({})
let timer: ReturnType<typeof setTimeout> | undefined
let controller: AbortController | null = null

const typedTitle = computed(() => query.value.replace(/\s+/g, ' ').trim().slice(0, SCREEN_TITLE_MAX))
const asked = computed(() => bookQuery(query.value))
/** The options in order from the query up: what she typed, then the answers. */
const optionCount = computed(() => (typedTitle.value ? 1 + results.value.length : 0))
const stale = computed(() => searching.value && results.value.length > 0)
const announcement = computed(() => {
  if (!asked.value || searching.value || answered.value === null) return ''
  return results.value.length ? copy.search.found(results.value.length) : copy.search.none
})

function close() {
  open.value = false
}

function stop() {
  clearTimeout(timer)
  controller?.abort()
  controller = null
}

function ask() {
  active.value = -1
  stop()
  const q = asked.value
  if (!q) {
    searching.value = false
    results.value = []
    answered.value = null
    return
  }
  searching.value = true
  timer = setTimeout(() => void search(q), BOOK_SEARCH_DEBOUNCE_MS)
}

async function search(q: string) {
  controller = new AbortController()
  const own = controller
  try {
    const found = await wizard.findScreens(q, own.signal)
    if (own.signal.aborted) return
    results.value = found
    answered.value = q
    for (const screen of found) void loadPoster(screen.poster)
  } catch (error) {
    if (isAbort(error)) return
    results.value = []
    answered.value = q
  }
  searching.value = false
}

async function loadPoster(path: string | null) {
  if (!path || path in posters.value) return
  posters.value = { ...posters.value, [path]: null }
  const got = await wizard.screenPoster(path)
  if (got) posters.value = { ...posters.value, [path]: got }
}

function pick(n: number, keyboard = false) {
  const screen = results.value[n - 1]
  if (!screen) return
  const cover = document.getElementById(optionId(n))?.querySelector<HTMLElement>('[data-cover]') ?? null
  emit('pick', screen, { keyboard, cover })
  close()
}

function takeTyped(keyboard = false) {
  if (!typedTitle.value) return
  emit('typed', typedTitle.value, { keyboard, cover: null })
  close()
}

function choose(n: number) {
  if (n === 0) takeTyped(true)
  else pick(n, true)
}

// The options stand above the query, the nearest first: up goes to the next one, down back.
function onKeydown(event: KeyboardEvent) {
  const count = optionCount.value
  if (event.key === 'ArrowUp') {
    if (!count) return
    event.preventDefault()
    active.value = Math.min(active.value + 1, count - 1)
    scrollActive()
  } else if (event.key === 'ArrowDown') {
    if (active.value < 0) return
    event.preventDefault()
    active.value -= 1
    scrollActive()
  } else if (event.key === 'Enter') {
    event.preventDefault()
    if (active.value >= 0) choose(active.value)
    else takeTyped(true)
  }
}

function scrollActive() {
  void nextTick(() => document.getElementById(optionId(active.value))?.scrollIntoView({ block: 'nearest' }))
}

// ------------------------------------------------------------- opening and closing

// The query as it was in the box, asked at once; the frame focuses it (UiSearchPalette).
watch(
  open,
  (isOpen) => {
    if (!import.meta.client) return
    if (isOpen) {
      query.value = props.initial.slice(0, SCREEN_TITLE_MAX)
      ask()
    } else {
      stop()
      searching.value = false
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  stop()
})
</script>

<template>
  <UiSearchPalette
    v-model:open="open"
    v-model:query="query"
    :label="copy.search.dialog(index)"
    :placeholder="copy.search.placeholder"
    :clear="copy.search.clear"
    :cancel="copy.search.cancel"
    :status="announcement"
    :testid="testid"
    :aria-expanded="optionCount > 0"
    :aria-controls="optionCount > 0 ? listId : undefined"
    :aria-activedescendant="active >= 0 ? optionId(active) : undefined"
    :maxlength="SCREEN_TITLE_MAX"
    name="screen-search"
    autocapitalize="sentences"
    @input="ask"
    @keydown="onKeydown"
    @cleared="ask"
  >
    <!-- The answers, nearest the query at the bottom (a reversed column). Every row keeps its
         own height (shrink-0): squeezed to its min-height by a short palette (the keyboard
         up), a long title's row would spill over the next. The list scrolls instead. -->
    <p v-if="!typedTitle" class="px-lg py-lg text-center text-caption text-ink-faint">{{ copy.search.empty }}</p>
    <ul
      v-else
      :id="listId"
      role="listbox"
      :aria-label="copy.search.label"
      class="flex min-h-0 touch-pan-y flex-col-reverse overflow-y-auto overscroll-contain py-xs"
      :data-testid="`${testid}Suggestions`"
    >
      <!-- What she typed, as it is: always there, next to the query. -->
      <li
        :id="optionId(0)"
        role="option"
        :aria-selected="active === 0"
        class="option flex min-h-(--size-row) shrink-0 cursor-pointer items-center gap-ms px-md text-subhead text-ink-muted"
        :class="active === 0 && 'bg-fill-strong'"
        :data-testid="`${testid}Typed`"
        @mousedown.prevent
        @click="takeTyped()"
      >
        <UiIcon name="pencil" :size="16" class="shrink-0 text-ink-faint" />
        <span class="min-w-0 truncate">{{ copy.search.typed(typedTitle) }}</span>
      </li>
      <template v-if="results.length">
        <li
          v-for="(screen, n) in results"
          :id="optionId(n + 1)"
          :key="screenSuggestionKey(screen)"
          role="option"
          :aria-selected="active === n + 1"
          :aria-label="copy.search.option(screen.title, screen.kind, screen.year)"
          class="option flex min-h-(--size-row) shrink-0 cursor-pointer items-center gap-ms py-xs pr-xs pl-md transition-opacity duration-(--duration-standard) ease-standard"
          :class="[active === n + 1 && 'bg-fill-strong', stale && 'opacity-60']"
          :data-testid="`${testid}Suggestion`"
          @mousedown.prevent
          @click="pick(n + 1)"
        >
          <UiCover
            :title="screen.title"
            :src="screen.poster ? (posters[screen.poster] ?? null) : null"
            kind="screen"
            size="sm"
            decorative
            :data-testid="screen.poster && posters[screen.poster] ? `${testid}SuggestionCover` : undefined"
          />
          <span class="flex min-w-0 flex-1 flex-col gap-xxs" aria-hidden="true">
            <span class="book-title line-clamp-2 text-body text-ink">{{ screen.title }}</span>
            <span class="figures truncate text-meta text-ink-faint">{{ [copy.kind[screen.kind], screen.year].filter(Boolean).join(' · ') }}</span>
          </span>
          <span class="flex size-(--size-touch) shrink-0 items-center justify-center text-ink" aria-hidden="true">
            <span class="flex size-(--size-button-sm) items-center justify-center rounded-pill edge">
              <UiIcon name="plus" :size="17" />
            </span>
          </span>
        </li>
        <li class="shrink-0 px-md pt-lg pb-xs text-center text-footnote text-ink-faint" role="presentation">
          {{ copy.search.hint }}
        </li>
      </template>
      <!-- Asking, before the first answer: Libellus' waiting rows, which say nothing for the typing pause and a
           `quick` more (an answer that comes straight back shows no skeleton, not a flash of it). -->
      <template v-else-if="searching">
        <li
          v-for="n in 3"
          :key="`wait-${n}`"
          class="waiting flex shrink-0 items-center gap-ms px-md py-xs"
          :style="{ '--wait': `${BOOK_SEARCH_DEBOUNCE_MS}ms` }"
          role="presentation"
          :data-testid="`${testid}Searching`"
        >
          <UiSkeleton class="aspect-2/3 w-(--size-cover-sm) rounded-cover" :wave="n - 1" />
          <span class="flex flex-1 flex-col gap-sm">
            <UiSkeleton class="h-ms w-3/5 rounded-pill" :wave="n - 1" />
            <UiSkeleton class="h-sm w-2/5 rounded-pill" :wave="n - 1" />
          </span>
        </li>
      </template>
      <li
        v-else-if="answered !== null"
        class="shrink-0 px-md pt-md pb-xs text-center text-footnote text-ink-faint"
        role="presentation"
        :data-testid="`${testid}None`"
      >
        {{ copy.search.none }}
      </li>
    </ul>
  </UiSearchPalette>
</template>

<style scoped>
.option {
  transition: background-color var(--duration-quick) var(--ease-standard);
}

/* Libellus' Loading.vue: nothing for the typing pause (--wait) and a `quick`, then the rows fade in over `standard`. */
.waiting {
  animation: waiting-in var(--duration-standard) var(--ease-standard) calc(var(--wait) + var(--duration-quick)) both;
}
@keyframes waiting-in {
  from {
    opacity: 0;
  }
}
</style>
