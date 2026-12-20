<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import SearchPill from '~/components/inbox/SearchPill.vue'
import { foldText } from '~/data/chatListPure'
import { suggestionOptions, type Pickable } from '~/data/groupManage'

// The member picker of the two creation sheets (docs/plans/chat-list-and-communities.md, idea B · Suche zuerst): a flat
// section with a header and a disclosure chevron, no card around it. Collapsed, the search and results stay hidden; the
// selected chips (with their `AUSGEWÄHLT` label) stay visible below the header, and the whole block is gone when nobody
// is picked. Expanded, the Friends search pill sits at the top: with an empty query it offers three suggestions (recent
// 1:1 connections first, filled by name), while typing switches to folded matches across the addable options. Every
// row direct-adds (no invitation flow); the `×` chips take a choice back. `v-model` is the ids chosen, in the order they
// were picked; `max` disables the rest at the cap.
type MemberSearchLabels = {
  collapse: string
  expand: string
  search: string
  searchClear: string
  suggestions: string
  searchResults: string
  noneFound: string
  add: (name: string) => string
  remove: (name: string) => string
  chosen: string
  loading: string
  retry: string
  none: string
  minMissing?: string
}

const props = withDefaults(
  defineProps<{
    /** Who she may add (`addable_members()` rows already mapped). */
    options: readonly Pickable[]
    /** Recent 1:1 connection ids, most recent first; the empty-query suggestions draw from these, then the rest by name. */
    suggestionIds?: readonly string[]
    /** The heading in the flat section header. */
    heading: string
    /** A quiet tag at the right of the heading („Optional“ in the community sheet). */
    tag?: string
    /** The test id's start: `<testid>.picker`, `<testid>.heading`, `<testid>.search`… */
    testid: string
    /** The most that can be chosen: 29 for a new group, 199 for a new community. */
    max?: number
    /** The least that is needed: a quiet validation line says so while one is picked and more are needed. */
    min?: number
    /** Whether the search starts expanded: the group sheet starts expanded, the community sheet collapsed. */
    defaultExpanded?: boolean
    loading?: boolean
    error?: string | null
    labels: MemberSearchLabels
  }>(),
  { suggestionIds: () => [], tag: undefined, max: undefined, min: 0, defaultExpanded: false, loading: false, error: null },
)
const picked = defineModel<string[]>({ required: true })
const emit = defineEmits<{ retry: [] }>()

const root = useTemplateRef<HTMLElement>('root')
const results = useTemplateRef<HTMLElement>('results')
const toggle = useTemplateRef<HTMLButtonElement>('toggle')
const search = useTemplateRef<{ focus: () => void }>('search')
const expanded = ref(props.defaultExpanded)
const query = ref('')

const regionId = computed(() => `${props.testid}-members`)
const headingId = computed(() => `${props.testid}-members-heading`)

const byId = computed(() => new Map(props.options.map((option) => [option.id, option])))
const chosenOptions = computed(() =>
  picked.value.map((id) => byId.value.get(id)).filter((option): option is Pickable => !!option),
)
const full = computed(() => props.max !== undefined && picked.value.length >= props.max)

/** Under an empty search: up to three suggestions (recent connections, then by name), never anyone already picked. */
const suggested = computed(() => suggestionOptions(props.suggestionIds, props.options, picked.value))
const needle = computed(() => foldText(query.value))
/** Typed queries search every addable option; an empty one shows the suggestions. */
const shown = computed(() => {
  if (!needle.value) return suggested.value
  return props.options.filter((option) => !picked.value.includes(option.id) && foldText(option.name).includes(needle.value))
})
/** With an empty query and no suggestions left, the results block (label included) stays hidden. */
const hasResults = computed(() => !!needle.value || suggested.value.length > 0)

/** The chip shows her first name, as the mock does; the button's name has the full one. */
function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}

function toggleExpanded() {
  expanded.value = !expanded.value
}

async function add(id: string) {
  if (full.value || picked.value.includes(id)) return
  picked.value = [...picked.value, id]
  await nextTick()
  const next = results.value?.querySelector<HTMLButtonElement>('button:not([disabled])')
  if (next) next.focus({ preventScroll: true })
  else search.value?.focus()
}

async function remove(id: string) {
  picked.value = picked.value.filter((one) => one !== id)
  await nextTick()
  const next = root.value?.querySelector<HTMLButtonElement>('[data-chip]:not([disabled])')
  if (next) next.focus({ preventScroll: true })
  else toggle.value?.focus({ preventScroll: true })
}

function focusHeading() {
  toggle.value?.focus({ preventScroll: true })
}

defineExpose({ focusHeading })
</script>

<template>
  <section
    ref="root"
    class="min-w-0"
    :aria-labelledby="headingId"
    :data-testid="`${props.testid}.picker`"
  >
    <h2 class="m-0">
      <button
        ref="toggle"
        :id="headingId"
        type="button"
        class="flex min-h-(--size-touch) w-full items-center gap-sm text-left"
        :aria-expanded="expanded"
        :aria-controls="regionId"
        :data-testid="`${props.testid}.heading`"
        @click="toggleExpanded"
      >
        <span class="min-w-0 flex-1 text-subhead font-semibold text-ink">{{ heading }}</span>
        <span v-if="tag" class="eyebrow shrink-0">{{ tag }}</span>
        <UiIcon
          name="down"
          :size="21"
          class="shrink-0 text-ink transition-transform duration-(--duration-quick) ease-standard"
          :class="expanded && 'rotate-180'"
          aria-hidden="true"
        />
        <span class="sr-only">{{ expanded ? labels.collapse : labels.expand }}</span>
      </button>
    </h2>

    <div :id="regionId" :data-testid="`${props.testid}.region`">
      <div v-if="expanded" class="flex flex-col pt-xs">
        <SearchPill
          ref="search"
          v-model="query"
          :testid="`${props.testid}.search`"
          :placeholder="labels.search"
          :clear-label="labels.searchClear"
        />
        <template v-if="loading">
          <p role="status" class="py-sm text-subhead text-ink-muted" :data-testid="`${props.testid}.loading`">{{ labels.loading }}</p>
        </template>
        <template v-else-if="error">
          <div class="mt-sm flex flex-col gap-sm" :data-testid="`${props.testid}.optionsError`">
            <ErrorBanner>{{ error }}</ErrorBanner>
            <UiButton tone="secondary" size="md" :data-testid="`${props.testid}.retry`" @click="emit('retry')">
              {{ labels.retry }}
            </UiButton>
          </div>
        </template>
        <template v-else-if="!options.length">
          <p class="py-sm text-subhead text-ink-muted" :data-testid="`${props.testid}.none`">{{ labels.none }}</p>
        </template>
        <template v-else-if="hasResults">
          <div class="mt-sm">
            <span class="eyebrow block" :data-testid="`${props.testid}.resultsLabel`">
              {{ needle ? labels.searchResults : labels.suggestions }}
            </span>
            <div ref="results" class="member-list flex flex-col" :data-testid="`${props.testid}.results`">
              <button
                v-for="option in shown"
                :key="option.id"
                type="button"
                class="member-row relative flex min-h-(--size-touch) w-full items-center gap-ms text-left disabled:opacity-50"
                :disabled="full"
                :aria-label="labels.add(option.name)"
                :data-testid="`${props.testid}.picker.option.${option.id}`"
                @click="add(option.id)"
              >
                <MemberAvatar :member-id="option.id" :name="option.name" :photo="option.avatarUrl" size="sm" />
                <span class="min-w-0 flex-1 truncate text-body font-medium text-ink">{{ option.name }}</span>
                <span class="flex size-(--size-touch) shrink-0 items-center justify-center text-accent-ink" aria-hidden="true">
                  <UiIcon name="plus" :size="18" aria-hidden="true" />
                </span>
              </button>
              <p v-if="!shown.length" class="py-sm text-footnote text-ink-muted" :data-testid="`${props.testid}.noneFound`">
                {{ labels.noneFound }}
              </p>
            </div>
          </div>
        </template>
      </div>
    </div>

    <div
      v-if="picked.length"
      class="flex flex-col gap-xs"
      :class="expanded ? 'mt-ms' : 'mt-[6px]'"
      :data-testid="`${props.testid}.tray`"
    >
      <span class="eyebrow" :data-testid="`${props.testid}.chosenLabel`">{{ labels.chosen }}</span>
      <div
        class="flex flex-wrap gap-x-sm gap-y-xs"
        role="group"
        :aria-label="labels.chosen"
        :data-testid="`${props.testid}.chips`"
      >
        <button
          v-for="option in chosenOptions"
          :key="option.id"
          type="button"
          class="inline-flex min-h-(--size-touch) shrink-0 items-center"
          data-chip
          :aria-label="labels.remove(option.name)"
          :data-testid="`${props.testid}.remove.${option.id}`"
          @click="remove(option.id)"
        >
          <span
            class="inline-flex items-center gap-xs rounded-pill border border-hairline-strong bg-surface-sheet py-xxs pl-xxs pr-sm text-caption font-medium text-ink"
          >
            <MemberAvatar :member-id="option.id" :name="option.name" :photo="option.avatarUrl" size="xs" solid />
            <span>{{ firstName(option.name) }}</span>
            <UiIcon name="close" :size="12" class="text-accent-ink" aria-hidden="true" />
          </span>
        </button>
      </div>
    </div>

    <p
      v-if="props.min > 0 && picked.length > 0 && picked.length < props.min && labels.minMissing"
      class="mt-xs border-t border-hairline pt-xs text-footnote text-error"
      role="status"
      :data-testid="`${props.testid}.validation`"
    >
      {{ labels.minMissing }}
    </p>
  </section>
</template>

<style scoped>
/* Hairline between two suggestion/result rows, starting at the name as the mock draws it. */
.member-row + .member-row::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 42px;
  border-top: 0.5px solid var(--color-hairline);
}
</style>
