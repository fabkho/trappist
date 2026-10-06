<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { BOOK_SEARCH_DEBOUNCE_MS, bookQuery, isAbort, type BookSuggestion } from '~/data/bookSearch'
import { BOOK_TITLE_MAX } from '~/data/profile'
import { useWizardStore } from '~/stores/wizard'

/**
 * The title field of one book row, with the book search as a combo box (WAI-ARIA
 * combobox with a listbox popup, like the city search in StepAbout.vue): after
 * 300 ms of quiet and two characters, suggestions open under the field (cover,
 * title, author, year); a tap, or Arrow keys and Return, fills title and author
 * (the row does the author: `pick`). Anything typed stays as typed when she
 * picks nothing: the search only helps, it never decides.
 *
 * The phone only asks our function `books` (data/bookSearch.ts); a newer query
 * aborts the one under way. On a phone the keyboard covers the lower half: the
 * list is as tall as the room above the keyboard (visual viewport) allows, and
 * the field moves up when the list would reach under it.
 */
const props = defineProps<{
  /** `data-testid` of the field (`<screen>.title`); the list's ids hang off it. */
  testid: string
  placeholder: string
  label: string
  invalid?: boolean
}>()
const emit = defineEmits<{ input: []; pick: [book: BookSuggestion] }>()
const title = defineModel<string>({ required: true })

const wizard = useWizardStore()
const id = useId()
const listId = `${id}-suggestions`
const optionId = (index: number) => `${id}-option-${index}`

const field = useTemplateRef<HTMLInputElement>('field')
const list = useTemplateRef<HTMLElement>('list')

const results = ref<BookSuggestion[]>([])
const searching = ref(false)
const open = ref(false)
const active = ref(-1)
/** The query the results belong to: focusing the field again shows them only while it still stands. */
const answered = ref<string | null>(null)
const covers = ref<Record<string, string | null>>({})
const listMax = ref<number | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
let controller: AbortController | null = null

const expanded = computed(() => open.value && (searching.value || answered.value !== null))
const announcement = computed(() => {
  if (!expanded.value || searching.value) return ''
  return results.value.length ? copy.books.search.found(results.value.length) : copy.books.search.none
})

function stop() {
  clearTimeout(timer)
  controller?.abort()
  controller = null
}

function onInput() {
  emit('input')
  active.value = -1
  stop()
  const q = bookQuery(title.value)
  if (!q) {
    open.value = false
    searching.value = false
    results.value = []
    answered.value = null
    return
  }
  searching.value = true
  open.value = true
  void nextTick(fit)
  timer = setTimeout(() => void search(q), BOOK_SEARCH_DEBOUNCE_MS)
}

async function search(q: string) {
  controller = new AbortController()
  const own = controller
  try {
    const found = await wizard.findBooks(q, own.signal)
    if (own.signal.aborted) return
    results.value = found
    answered.value = q
    for (const book of found) void loadCover(book.cover)
  } catch (error) {
    if (isAbort(error)) return
    results.value = []
    answered.value = q
  }
  searching.value = false
  void nextTick(fit)
}

async function loadCover(url: string | null) {
  if (!url || url in covers.value) return
  covers.value = { ...covers.value, [url]: null }
  const got = await wizard.bookCover(url)
  if (got) covers.value = { ...covers.value, [url]: got }
}

function pick(book: BookSuggestion) {
  stop()
  searching.value = false
  open.value = false
  active.value = -1
  title.value = book.title.slice(0, BOOK_TITLE_MAX)
  answered.value = null
  results.value = []
  emit('pick', book)
  emit('input')
}

function onKeydown(event: KeyboardEvent) {
  const count = results.value.length
  if (event.key === 'ArrowDown') {
    if (!count) return
    event.preventDefault()
    open.value = true
    active.value = (active.value + 1) % count
    scrollActive()
  } else if (event.key === 'ArrowUp') {
    if (!count || !open.value) return
    event.preventDefault()
    active.value = active.value <= 0 ? count - 1 : active.value - 1
    scrollActive()
  } else if (event.key === 'Enter') {
    if (open.value && active.value >= 0 && results.value[active.value]) {
      event.preventDefault()
      pick(results.value[active.value]!)
    }
  } else if (event.key === 'Escape') {
    if (expanded.value) {
      event.preventDefault()
      open.value = false
      active.value = -1
    }
  }
}

function scrollActive() {
  void nextTick(() => document.getElementById(optionId(active.value))?.scrollIntoView({ block: 'nearest' }))
}

// Options are picked with mousedown prevented, so a blur means she left the field.
function onBlur() {
  open.value = false
  active.value = -1
}

function onFocus() {
  if (answered.value !== null && answered.value === bookQuery(title.value)) {
    open.value = true
    void nextTick(fit)
  }
}

// ------------------------------------------------- room above the keyboard

/** The nearest ancestor that scrolls (the wizard's body), else the page. */
function scroller(from: HTMLElement | null): HTMLElement | null {
  for (let el = from?.parentElement ?? null; el; el = el.parentElement) {
    const overflow = getComputedStyle(el).overflowY
    if (overflow === 'auto' || overflow === 'scroll') return el
  }
  return null
}

/**
 * The list's height: what is left of the visual viewport (the part the
 * keyboard does not cover) under the field once it sits at the top of the
 * scrolling body; at least three rows' worth. Then, if the list still reaches
 * under the keyboard, the field moves up.
 */
function fit() {
  const input = field.value
  if (!input || !open.value) return
  const view = window.visualViewport
  const viewTop = view?.offsetTop ?? 0
  const viewBottom = viewTop + (view?.height ?? window.innerHeight)
  const box = scroller(input)?.getBoundingClientRect()
  const top = Math.max(viewTop, box?.top ?? viewTop)
  const bottom = Math.min(viewBottom, box?.bottom ?? viewBottom)
  const room = bottom - top - input.offsetHeight - 16
  listMax.value = Math.max(176, Math.round(room))

  const listBox = list.value?.getBoundingClientRect()
  if (listBox && listBox.bottom > bottom + 1) {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    input.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' })
  }
}

function onViewport() {
  if (open.value) fit()
}

onMounted(() => window.visualViewport?.addEventListener('resize', onViewport))
onBeforeUnmount(() => {
  stop()
  window.visualViewport?.removeEventListener('resize', onViewport)
})

defineExpose({ focus: () => field.value?.focus() })
</script>

<template>
  <input
    ref="field"
    v-model="title"
    type="text"
    role="combobox"
    aria-autocomplete="list"
    :aria-expanded="expanded"
    :aria-controls="expanded ? listId : undefined"
    :aria-activedescendant="expanded && active >= 0 ? optionId(active) : undefined"
    :placeholder="placeholder"
    :aria-label="label"
    :aria-invalid="props.invalid ? true : undefined"
    :maxlength="BOOK_TITLE_MAX"
    autocomplete="off"
    autocapitalize="sentences"
    enterkeyhint="next"
    class="h-(--size-field) w-full scroll-mt-sm bg-transparent px-input-h text-body text-ink placeholder:text-ink-faint focus:outline-none"
    :data-testid="testid"
    @input="onInput"
    @keydown="onKeydown"
    @blur="onBlur"
    @focus="onFocus"
  />

  <!-- The suggestions, in the field's group, between title and author: in the
       page's flow, so the page can always scroll to them. -->
  <div
    v-if="expanded"
    ref="list"
    class="overflow-y-auto overscroll-contain border-t-(length:--stroke-hairline) border-outline/50 bg-surface-lowest"
    :style="listMax ? { maxHeight: `${listMax}px` } : undefined"
    :data-testid="`${testid}Suggestions`"
  >
    <p
      v-if="searching && results.length === 0"
      class="px-input-h py-md text-caption text-ink-faint"
      :data-testid="`${testid}Searching`"
    >
      {{ copy.books.search.searching }}
    </p>
    <p
      v-else-if="!searching && results.length === 0"
      class="px-input-h py-md text-caption text-ink-muted"
      :data-testid="`${testid}None`"
    >
      {{ copy.books.search.none }}
    </p>
    <ul
      :id="listId"
      role="listbox"
      :aria-label="copy.books.search.label"
      class="list-none p-0"
      :class="searching && results.length ? 'opacity-60' : ''"
    >
      <li
        v-for="(book, index) in results"
        :id="optionId(index)"
        :key="`${book.title}|${book.author}|${index}`"
        role="option"
        :aria-selected="index === active"
        :aria-label="copy.books.search.option(book.title, book.author, book.year)"
        class="flex min-h-(--size-row-min) cursor-pointer items-center gap-sm px-input-h py-sm"
        :class="[
          index ? 'border-t-(length:--stroke-hairline) border-outline/40' : '',
          index === active ? 'bg-surface-low' : '',
        ]"
        :data-testid="`${testid}Suggestion`"
        @mousedown.prevent
        @click="pick(book)"
      >
        <span
          class="flex h-[54px] w-[36px] shrink-0 items-center justify-center overflow-hidden rounded-sm bg-surface-high text-ink-faint"
          aria-hidden="true"
        >
          <img
            v-if="book.cover && covers[book.cover]"
            :src="covers[book.cover]!"
            alt=""
            class="size-full object-cover"
            draggable="false"
            :data-testid="`${testid}SuggestionCover`"
          />
          <WizardIcon v-else name="book" :size="18" />
        </span>
        <span class="flex min-w-0 flex-1 flex-col" aria-hidden="true">
          <span class="line-clamp-2 text-body text-ink">{{ book.title }}</span>
          <span v-if="book.author || book.year" class="truncate text-caption text-ink-muted">
            {{ [book.author, book.year].filter(Boolean).join(' · ') }}
          </span>
        </span>
      </li>
    </ul>
  </div>
  <p class="sr-only" role="status" aria-live="polite">{{ announcement }}</p>
</template>
