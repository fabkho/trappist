<script setup lang="ts">
import { wizardCopy } from '~/copy/wizard'
import type { ScreenRow } from '~/data/draft'
import { SCREEN_TITLE_MAX, SCREENS_MAX, SCREENS_MIN } from '~/data/more'
import type { ScreenSuggestion } from '~/data/screenSearch'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'
import ScreenSearchPalette from './ScreenSearchPalette.vue'
import type { ChosenHow } from './chosen'

/**
 * Her Lieblings-Serien & Filme, none or three to ten: the book lists' editor (BookRowsInput.vue) for series and
 * films, with TMDB behind the search. An entry is a quiet box: its poster (the picked one, the one the profile
 * keeps, or the generated cloth), the title in the serif and, under it, Film or Serie and the year. Nothing is typed
 * in the box: a tap opens the search as Libellus' palette (ScreenSearchPalette.vue). Picking a suggestion fills the
 * entry, „… so eintragen“ keeps the title she typed, alone. A ✕ takes an entry out and the ones after it move up.
 *
 * The section is optional: it starts with no place at all, only „Serie oder Film hinzufügen“, which opens one place
 * and its search (a place whose search she closes again is no place), until ten stand there. One or two are not
 * enough: „Noch 2 Titel bis drei“ says how many are missing, and saving refuses (checkScreens) unless she empties
 * the list. Places without a title are left out when the list is saved. The order is the order she entered them.
 */
const props = defineProps<{
  /** The `data-testid` prefix: `<screen>.title`, `.remove`, `.add`, `.full`, `.count`, `.need`, `.screensError`. */
  screen: string
  labelledby: string
  error?: string
  errorId: string
}>()
const emit = defineEmits<{ input: [] }>()
const rows = defineModel<ScreenRow[]>({ required: true })

const copy = wizardCopy.screens
const wizard = useWizardStore()
const profileStore = useProfileStore()

const empty = (row: ScreenRow) => row.title.trim() === ''
const filled = computed(() => rows.value.filter((row) => !empty(row)).length)
/** How many are still missing of the three, while one or two stand. */
const missing = computed(() => (filled.value > 0 && filled.value < SCREENS_MIN ? SCREENS_MIN - filled.value : 0))
const full = computed(() => filled.value >= SCREENS_MAX)
/** An open place exists already: „Serie oder Film hinzufügen“ would be a second one. */
const hasOpenPlace = computed(() => rows.value.some(empty))

/** The place the palette searches for, while it is open. */
const searchingAt = ref<number | null>(null)
const paletteOpen = computed({
  get: () => searchingAt.value !== null,
  set: (open: boolean) => {
    if (open) return
    // A place added with „hinzufügen“ whose search she closed again is no place at all.
    const at = searchingAt.value
    const row = at === null ? null : rows.value[at]
    if (at !== null && row && empty(row)) rows.value.splice(at, 1)
    searchingAt.value = null
  },
})
const searchingRow = computed(() => (searchingAt.value === null ? null : (rows.value[searchingAt.value] ?? null)))

/** The place whose title just got focus back from the palette after a tap: no focus ring (BookRowsInput.vue). */
const quietAt = ref<number | null>(null)
const chosen = (how: ChosenHow) => (quietAt.value = how.keyboard ? null : searchingAt.value)

/** A picked suggestion fills the entry and brings its poster, which the list keeps with it when it is saved. */
function picked(screen: ScreenSuggestion, how: ChosenHow) {
  const row = searchingRow.value
  if (!row) return
  Object.assign(row, {
    title: screen.title.slice(0, SCREEN_TITLE_MAX),
    kind: screen.kind,
    tmdbId: screen.tmdbId,
    year: screen.year,
    cover: null,
    posterSource: screen.poster,
  })
  chosen(how)
  emit('input')
}

/** What she typed, as it is: the title alone, no TMDB entry or poster goes with it. */
function typed(title: string, how: ChosenHow) {
  const row = searchingRow.value
  if (!row) return
  Object.assign(row, { title, kind: null, tmdbId: null, year: null, cover: null, posterSource: null })
  chosen(how)
  emit('input')
}

function remove(index: number) {
  rows.value.splice(index, 1)
  emit('input')
}

function add() {
  if (rows.value.length >= SCREENS_MAX) return
  rows.value.push({ title: '', kind: null, tmdbId: null, year: null, cover: null })
  searchingAt.value = rows.value.length - 1
}

// The poster a row shows: the stored one, else the picked suggestion's (loaded through our function), else none.
const loaded = ref<Record<string, string | null>>({})
function posterOf(row: ScreenRow): string | null {
  if (row.cover) return row.cover
  const source = row.posterSource
  if (!source) return null
  if (!(source in loaded.value)) {
    queueMicrotask(() => {
      if (source in loaded.value) return
      loaded.value = { ...loaded.value, [source]: null }
      void wizard.screenPoster(source).then((url) => (loaded.value = { ...loaded.value, [source]: url }))
    })
  }
  return loaded.value[source] ?? null
}
// A typed title keeps the poster the profile already has for it (a list kept from before had them by title).
const keptPoster = (row: ScreenRow) =>
  profileStore.profile?.more.screens.find((s) => s.title === row.title.trim())?.cover ?? null

const placeLabel = (row: ScreenRow, index: number) =>
  empty(row) ? copy.titleLabel(index + 1) : `${copy.titleLabel(index + 1)}: ${row.title.trim()}`
const kindLine = (row: ScreenRow) => [row.kind ? copy.kind[row.kind] : '', row.year].filter(Boolean).join(' · ')

/** The box the error points at: the first open place, else the first entry. */
const invalid = (row: ScreenRow, index: number) => !!props.error && (empty(row) ? index === rows.value.findIndex(empty) : index === 0)
</script>

<template>
  <div class="flex flex-col gap-sm" role="group" :aria-labelledby="labelledby" :aria-describedby="error ? errorId : undefined">
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="screen-box flex gap-ms rounded-md bg-fill pl-inset"
      :class="invalid(row, index) ? 'invalid' : 'edge-faint'"
    >
      <span class="shrink-0 self-center py-sm" aria-hidden="true">
        <UiCover
          v-if="row.title.trim()"
          :title="row.title.trim()"
          :src="posterOf(row) ?? keptPoster(row)"
          kind="screen"
          size="xs"
          decorative
        />
        <span
          v-else
          class="flex aspect-2/3 w-(--size-cover-xs) items-center justify-center rounded-cover border border-dashed border-hairline-strong figures text-meta text-ink-faint"
        >{{ index + 1 }}</span>
      </span>
      <div class="flex min-h-(--size-row) min-w-0 flex-1 items-center">
        <button
          type="button"
          class="title-button flex min-h-(--size-row) min-w-0 flex-1 flex-col items-start justify-center gap-xxs py-sm pr-sm text-left"
          :class="quietAt === index && 'quiet-focus'"
          :aria-label="placeLabel(row, index)"
          :aria-invalid="invalid(row, index) ? true : undefined"
          :data-testid="`${screen}.title`"
          @click="searchingAt = index"
          @keydown="quietAt = null"
          @blur="quietAt = null"
        >
          <span v-if="row.title.trim()" class="book-title line-clamp-2 text-callout text-ink">{{ row.title }}</span>
          <span v-else class="text-callout text-ink-faint">{{ copy.title }}</span>
          <span v-if="row.title.trim() && kindLine(row)" class="figures truncate text-subhead text-ink-muted" :data-testid="`${screen}.kind`">{{ kindLine(row) }}</span>
        </button>
        <button
          v-if="row.title.trim()"
          type="button"
          class="flex size-(--size-touch) shrink-0 items-center justify-center text-ink-faint"
          :aria-label="copy.remove(index + 1)"
          :data-testid="`${screen}.remove`"
          @click="remove(index)"
        >
          <UiIcon name="close" :size="16" />
        </button>
      </div>
    </div>

    <!-- After the last entry: one more place while there is room, else the note that the list is full. -->
    <button
      v-if="!full && !hasOpenPlace && rows.length < SCREENS_MAX"
      type="button"
      class="add-screen flex min-h-(--size-row) items-center justify-center gap-sm rounded-md border border-dashed border-hairline-strong text-callout text-ink-muted"
      :data-testid="`${screen}.add`"
      @click="add"
    >
      <UiIcon name="plus" :size="16" />
      {{ copy.add }}
    </button>
    <p v-else-if="full" class="text-footnote text-ink-muted" :data-testid="`${screen}.full`">{{ copy.full }}</p>

    <!-- The count, and what is still missing of the three. -->
    <div v-if="filled > 0" class="flex items-baseline justify-between gap-md text-footnote">
      <p v-if="missing > 0 && !error" class="text-ink-muted" role="status" :data-testid="`${screen}.need`">{{ copy.need(missing) }}</p>
      <span v-else />
      <p class="figures text-ink-faint" :data-testid="`${screen}.count`">{{ copy.count(filled, SCREENS_MAX) }}</p>
    </div>

    <p v-if="error" :id="errorId" class="text-footnote text-error" :data-testid="`${screen}.screensError`">{{ error }}</p>

    <ScreenSearchPalette
      v-model:open="paletteOpen"
      :initial="searchingRow?.title ?? ''"
      :index="(searchingAt ?? 0) + 1"
      :testid="`${screen}.title`"
      @pick="picked"
      @typed="typed"
    />
  </div>
</template>

<style scoped>
/* The box takes the error colour while the list is refused. It has no field to type in, so no lamp ring: the
   title's own focus ring is for the keyboard (as BookRowsInput.vue). */
.screen-box {
  transition: box-shadow var(--duration-quick) var(--ease-standard);
}
.screen-box.invalid {
  box-shadow: inset 0 0 0 var(--stroke-rule) var(--color-error);
}
/* Focus came back from the palette after a tap: no ring until a key is pressed. */
.title-button.quiet-focus:focus-visible {
  outline: none;
}
.add-screen {
  transition:
    transform var(--duration-instant) var(--ease-standard),
    background-color var(--duration-quick) var(--ease-standard);
}
.add-screen:active {
  transform: scale(0.98);
}
@media (hover: hover) {
  .add-screen:hover {
    background-color: var(--color-fill);
  }
}
</style>
