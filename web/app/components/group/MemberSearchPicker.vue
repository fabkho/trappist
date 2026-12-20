<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from 'vue'
import SearchPill from '~/components/inbox/SearchPill.vue'
import { foldText } from '~/data/chatListPure'
import type { Pickable } from '~/data/groupManage'

// The member picker of the two creation sheets (docs/plans/chat-list-and-communities.md,
// idea B · Aufklappbare Personensuche): a collapsible card whose header unfolds the Friends
// search pill and the suggestions, while the selected tray stays visible below it. Suggestions
// direct-add (no invitation flow); the `×` chips take a choice back. `v-model` is the ids
// chosen, in the order they were picked; `max` disables the rest at the cap.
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
  empty: string
  count: (count: number) => string
  directNote: string
  loading: string
  retry: string
  none: string
  minMissing?: string
}

const props = withDefaults(
  defineProps<{
    /** Who she may add (`addable_members()` rows already mapped). */
    options: readonly Pickable[]
    /** The heading in the collapsible header. */
    heading: string
    /** A quiet tag at the right of the heading („Optional“ in the community sheet). */
    tag?: string
    /** The test id's start: `<testid>.picker`, `<testid>.heading`, `<testid>.search`… */
    testid: string
    /** The most that can be chosen: 29 for a new group, 199 for a new community. */
    max?: number
    /** The least that is needed: the count line and a quiet validation line say so while there are fewer. */
    min?: number
    loading?: boolean
    error?: string | null
    labels: MemberSearchLabels
  }>(),
  { tag: undefined, max: undefined, min: 0, loading: false, error: null },
)
const picked = defineModel<string[]>({ required: true })
const emit = defineEmits<{ retry: [] }>()

const root = useTemplateRef<HTMLElement>('root')
const results = useTemplateRef<HTMLElement>('results')
const toggle = useTemplateRef<HTMLButtonElement>('toggle')
const search = useTemplateRef<{ focus: () => void }>('search')
const expanded = ref(true)
const query = ref('')

const regionId = computed(() => `${props.testid}-members`)
const headingId = computed(() => `${props.testid}-members-heading`)

const byId = computed(() => new Map(props.options.map((option) => [option.id, option])))
const chosenOptions = computed(() =>
  picked.value.map((id) => byId.value.get(id)).filter((option): option is Pickable => !!option),
)
const full = computed(() => props.max !== undefined && picked.value.length >= props.max)

/** Suggestions leave out whoever is already picked, and the query folds accents and case. */
const shown = computed(() => {
  const needle = foldText(query.value)
  return props.options.filter((option) => !picked.value.includes(option.id) && (!needle || foldText(option.name).includes(needle)))
})

/** The tray chip shows her first name, as the mock does; the button's name has the full one. */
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
    class="overflow-hidden rounded-lg border border-hairline"
    :aria-labelledby="headingId"
    :data-testid="`${props.testid}.picker`"
  >
    <h2 class="m-0">
      <button
        ref="toggle"
        :id="headingId"
        type="button"
        class="flex min-h-(--size-touch) w-full items-center justify-between gap-sm bg-fill px-ms text-left"
        :class="expanded && 'border-b border-hairline'"
        :aria-expanded="expanded"
        :aria-controls="regionId"
        :data-testid="`${props.testid}.heading`"
        @click="toggleExpanded"
      >
        <span class="text-subhead font-semibold text-ink">{{ heading }}</span>
        <span class="flex shrink-0 items-center gap-sm text-ink-muted">
          <span v-if="tag" class="eyebrow">{{ tag }}</span>
          <UiIcon
            name="down"
            :size="17"
            class="transition-transform duration-(--duration-quick) ease-standard"
            :class="expanded && 'rotate-180'"
            aria-hidden="true"
          />
          <span class="sr-only">{{ expanded ? labels.collapse : labels.expand }}</span>
        </span>
      </button>
    </h2>

    <div :id="regionId" :data-testid="`${props.testid}.region`">
      <div v-if="expanded" class="flex flex-col gap-sm px-ms pb-sm pt-sm">
      <template v-if="loading">
        <p role="status" class="text-subhead text-ink-muted" :data-testid="`${props.testid}.loading`">{{ labels.loading }}</p>
      </template>
      <template v-else-if="error">
        <div class="flex flex-col gap-sm" :data-testid="`${props.testid}.optionsError`">
          <ErrorBanner>{{ error }}</ErrorBanner>
          <UiButton tone="secondary" size="md" :data-testid="`${props.testid}.retry`" @click="emit('retry')">
            {{ labels.retry }}
          </UiButton>
        </div>
      </template>
      <template v-else-if="!options.length">
        <p class="text-subhead text-ink-muted" :data-testid="`${props.testid}.none`">{{ labels.none }}</p>
      </template>
      <template v-else>
        <SearchPill
          ref="search"
          v-model="query"
          :testid="`${props.testid}.search`"
          :placeholder="labels.search"
          :clear-label="labels.searchClear"
        />
        <div>
          <span class="eyebrow block" :data-testid="`${props.testid}.resultsLabel`">
            {{ query.trim() ? labels.searchResults : labels.suggestions }}
          </span>
          <div ref="results" class="flex flex-col" :data-testid="`${props.testid}.results`">
            <button
              v-for="option in shown"
              :key="option.id"
              type="button"
              class="flex min-h-(--size-touch) w-full items-center gap-ms px-xs text-left disabled:opacity-50"
              :disabled="full"
              :aria-label="labels.add(option.name)"
              :data-testid="`${props.testid}.picker.option.${option.id}`"
              @click="add(option.id)"
            >
              <MemberAvatar :member-id="option.id" :name="option.name" :photo="option.avatarUrl" size="sm" />
              <span class="min-w-0 flex-1 truncate text-subhead font-medium text-ink">{{ option.name }}</span>
              <span
                class="flex size-7 shrink-0 items-center justify-center rounded-pill border border-hairline-strong text-accent-ink"
                aria-hidden="true"
              >
                <UiIcon name="plus" :size="15" aria-hidden="true" />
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
      class="bg-accent-soft px-ms py-sm"
      :class="expanded && 'border-t border-hairline'"
      :data-testid="`${props.testid}.tray`"
    >
      <span class="eyebrow" role="status" :data-testid="`${props.testid}.picker.count`">{{ labels.count(picked.length) }}</span>
      <div
        class="mt-xxs flex flex-wrap gap-xs"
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
        <p v-if="!picked.length" class="py-sm text-footnote text-ink-muted" :data-testid="`${props.testid}.empty`">
          {{ labels.empty }}
        </p>
      </div>
      <p class="mt-xs text-footnote text-ink-muted" :data-testid="`${props.testid}.directNote`">{{ labels.directNote }}</p>
      <p
        v-if="props.min > 0 && picked.length < props.min && labels.minMissing"
        class="mt-xs text-footnote text-error"
        role="status"
        :data-testid="`${props.testid}.validation`"
      >
        {{ labels.minMissing }}
      </p>
    </div>
  </section>
</template>
