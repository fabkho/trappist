<script setup lang="ts">
import { wizardCopy } from '~/copy/wizard'
import type { AuthorRow } from '~/data/draft'
import { AUTOBUY_MAX, AUTOBUY_NAME_MAX, AUTOBUY_TOP_WORK_MAX, retypedAuthor } from '~/data/more'
import type { AuthorSuggestion } from '~/data/authorSearch'
import { authorPhotoUrl } from '~/data/authorPhoto'
import { initialsAvatar } from '~/data/initialsAvatar'
import AuthorSearchPalette from './AuthorSearchPalette.vue'
import type { ChosenHow } from './chosen'

/**
 * Her Auto-Buy-Autor:innen, none to ten: the book lists' editor (BookRowsInput.vue) for names. An entry is a
 * quiet box: her initials in the hairline disc (an author has no cover), the name in the serif and, under it,
 * her best-known work (so two same-named authors are told apart) or „von dir eingetragen“. Nothing is typed in
 * the box: a tap opens the search as Libellus' palette (AuthorSearchPalette.vue). Picking a suggestion fills
 * the entry with the name as Open Library has her, her key and the top work; „… so eintragen“ keeps the name
 * she typed, alone. A ✕ takes an entry out and the ones after it move up.
 *
 * The section is optional: it starts with no place at all, only „Autor:in hinzufügen“, which opens one place
 * and its search (a place whose search she closes again is no place), until ten stand there. Places without a
 * name are left out when the list is saved. The order is the order she entered them.
 */
const props = defineProps<{
  /** The `data-testid` prefix: `<author>.name`, `.remove`, `.add`, `.full`, `.count`, `.authorsError`. */
  author: string
  labelledby: string
  error?: string
  errorId: string
}>()
const emit = defineEmits<{ input: [] }>()
const rows = defineModel<AuthorRow[]>({ required: true })

const copy = wizardCopy.authors

const empty = (row: AuthorRow) => row.name.trim() === ''
const filled = computed(() => rows.value.filter((row) => !empty(row)).length)
const full = computed(() => filled.value >= AUTOBUY_MAX)
/** An open place exists already: „Autor:in hinzufügen“ would be a second one. */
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

/** The place whose name just got focus back from the palette after a tap: no focus ring (BookRowsInput.vue). */
const quietAt = ref<number | null>(null)
const chosen = (how: ChosenHow) => (quietAt.value = how.keyboard ? null : searchingAt.value)

/** A picked suggestion fills the entry as Open Library has her: name, key and best-known work. */
function picked(author: AuthorSuggestion, how: ChosenHow) {
  const row = searchingRow.value
  if (!row) return
  Object.assign(row, {
    name: author.name.slice(0, AUTOBUY_NAME_MAX),
    olKey: author.key,
    topWork: author.topWork ? author.topWork.slice(0, AUTOBUY_TOP_WORK_MAX) : null,
  })
  chosen(how)
  emit('input')
}

/** What she typed, as it is: the name alone, no Open Library entry goes with it (unless it is the author the place already holds). */
function typed(name: string, how: ChosenHow) {
  const row = searchingRow.value
  if (!row) return
  Object.assign(row, retypedAuthor(row, name))
  chosen(how)
  emit('input')
}

function remove(index: number) {
  rows.value.splice(index, 1)
  emit('input')
}

function add() {
  if (rows.value.length >= AUTOBUY_MAX) return
  rows.value.push({ name: '', olKey: null, topWork: null })
  searchingAt.value = rows.value.length - 1
}

/** Under the name: her best-known work, or that the name was typed as it is. */
const caption = (row: AuthorRow) => row.topWork || (!row.olKey ? copy.typedNote : '')

const placeLabel = (row: AuthorRow, index: number) =>
  empty(row) ? copy.nameLabel(index + 1) : `${copy.nameLabel(index + 1)}: ${row.name.trim()}`

/** The box the error points at: the first open place, else the first entry. */
const invalid = (row: AuthorRow, index: number) => !!props.error && (empty(row) ? index === rows.value.findIndex(empty) : index === 0)
</script>

<template>
  <div class="flex flex-col gap-sm" role="group" :aria-labelledby="labelledby" :aria-describedby="error ? errorId : undefined">
    <div
      v-for="(row, index) in rows"
      :key="index"
      class="author-box flex gap-ms rounded-md bg-fill pl-inset"
      :class="invalid(row, index) ? 'invalid' : 'edge-faint'"
    >
      <span class="shrink-0 self-center py-sm" aria-hidden="true">
        <UiAvatar v-if="row.name.trim()" :initials="initialsAvatar(row.name).initials" :photo="authorPhotoUrl(row.olKey, 'S')" lazy size="xs" />
        <span
          v-else
          class="flex size-(--size-cover-xs) items-center justify-center rounded-pill border border-dashed border-hairline-strong figures text-meta text-ink-faint"
        >{{ index + 1 }}</span>
      </span>
      <div class="flex min-h-(--size-row) min-w-0 flex-1 items-center">
        <button
          type="button"
          class="name-button flex min-h-(--size-row) min-w-0 flex-1 flex-col items-start justify-center gap-xxs py-sm pr-sm text-left"
          :class="quietAt === index && 'quiet-focus'"
          :aria-label="placeLabel(row, index)"
          :aria-invalid="invalid(row, index) ? true : undefined"
          :data-testid="`${author}.name`"
          @click="searchingAt = index"
          @keydown="quietAt = null"
          @blur="quietAt = null"
        >
          <span v-if="row.name.trim()" class="book-title line-clamp-2 text-callout text-ink">{{ row.name }}</span>
          <span v-else class="text-callout text-ink-faint">{{ copy.name }}</span>
          <span v-if="row.name.trim() && caption(row)" class="truncate text-subhead text-ink-muted">{{ caption(row) }}</span>
        </button>
        <button
          v-if="row.name.trim()"
          type="button"
          class="flex size-(--size-touch) shrink-0 items-center justify-center text-ink-faint"
          :aria-label="copy.remove(index + 1)"
          :data-testid="`${author}.remove`"
          @click="remove(index)"
        >
          <UiIcon name="close" :size="16" />
        </button>
      </div>
    </div>

    <!-- After the last entry: one more place while there is room, else the note that the list is full. -->
    <button
      v-if="!full && !hasOpenPlace && rows.length < AUTOBUY_MAX"
      type="button"
      class="add-author flex min-h-(--size-row) items-center justify-center gap-sm rounded-md border border-dashed border-hairline-strong text-callout text-ink-muted"
      :data-testid="`${author}.add`"
      @click="add"
    >
      <UiIcon name="plus" :size="16" />
      {{ copy.add }}
    </button>
    <p v-else-if="full" class="text-footnote text-ink-muted" :data-testid="`${author}.full`">{{ copy.full }}</p>

    <!-- The count. -->
    <div v-if="filled > 0" class="flex items-baseline justify-end gap-md text-footnote">
      <p class="figures text-ink-faint" :data-testid="`${author}.count`">{{ copy.count(filled, AUTOBUY_MAX) }}</p>
    </div>

    <p v-if="error" :id="errorId" class="text-footnote text-error" :data-testid="`${author}.authorsError`">{{ error }}</p>

    <AuthorSearchPalette
      v-model:open="paletteOpen"
      :initial="searchingRow?.name ?? ''"
      :index="(searchingAt ?? 0) + 1"
      :testid="`${author}.name`"
      @pick="picked"
      @typed="typed"
    />
  </div>
</template>

<style scoped>
/* The box takes the error colour while the list is refused. It has no field to type in, so no lamp ring: the
   name's own focus ring is for the keyboard (as BookRowsInput.vue). */
.author-box {
  transition: box-shadow var(--duration-quick) var(--ease-standard);
}
.author-box.invalid {
  box-shadow: inset 0 0 0 var(--stroke-rule) var(--color-error);
}
/* Focus came back from the palette after a tap: no ring until a key is pressed. */
.name-button.quiet-focus:focus-visible {
  outline: none;
}
.add-author {
  transition:
    transform var(--duration-instant) var(--ease-standard),
    background-color var(--duration-quick) var(--ease-standard);
}
.add-author:active {
  transform: scale(0.98);
}
@media (hover: hover) {
  .add-author:hover {
    background-color: var(--color-fill);
  }
}
</style>
