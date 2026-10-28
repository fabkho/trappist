<script setup lang="ts">
import type { BuddyChapter } from '#layers/chat/app/types/adapter'
import { buddyRead as copy } from '~/copy/buddyRead'

// „Kapitel einfügen“ (admins, docs/plans/groups.md D26): a chapter of any name — „Prolog“, „Epilog“, „Zwischenspiel“ — in front of
// or behind the chapter the admin came from. A `UiSegmented` „Davor“ / „Danach“ (only „Davor“ at „Das ganze Buch“: nothing comes
// after it), three quick picks that fill the title (a `UiPill` each, one tap, no gesture), the free title field (1–120), and the
// action. The line under the choice says where it goes in words, so it is read and not only seen. The other chapters keep their names
// and every member's marker stays on her chapter: the database moves positions, never titles or progress. Props only: the screen
// makes the call and says what the database answered (`error`).
const props = withDefaults(
  defineProps<{
    /** The chapter the admin came from; null while the sheet is closed. */
    anchor: BuddyChapter | null
    /** The read's chapters (the sheet only needs to know that a chapter follows the anchor). */
    chapters: readonly BuddyChapter[]
    busy?: boolean
    error?: string | null
  }>(),
  { busy: false, error: null },
)
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ submit: [entry: { title: string; placement: 'before' | 'after' }] }>()

const placement = ref<'before' | 'after'>('after')
const title = ref('')
// The anchor stays while the sheet closes (it rides down on its own curve), then a fresh open starts empty.
const kept = ref<BuddyChapter | null>(props.anchor)
watch(
  () => props.anchor,
  (next) => next && (kept.value = next),
)
watch(open, (isOpen) => {
  if (!isOpen) return
  title.value = ''
  placement.value = kept.value?.kind === 'end' ? 'before' : 'after'
})

const atEnd = computed(() => kept.value?.kind === 'end')
const anchorName = computed(() => (kept.value ? copy.chapterName(kept.value) : ''))
const trimmed = computed(() => title.value.trim())
const ready = computed(() => !props.busy && kept.value !== null && trimmed.value.length >= 1 && trimmed.value.length <= 120)
const where = computed(() => (atEnd.value ? copy.screen.insertSheet.beforeEnd : copy.screen.insertSheet.where(placement.value, anchorName.value)))

const placements = [
  { value: 'before', label: copy.screen.insertSheet.before },
  { value: 'after', label: copy.screen.insertSheet.after },
] as const

function submit() {
  if (!ready.value) return
  emit('submit', { title: trimmed.value, placement: atEnd.value ? 'before' : placement.value })
}
const id = useId()
</script>

<template>
  <UiSheet
    v-model:open="open"
    :title="copy.screen.insertSheet.title"
    :action="copy.screen.insertSheet.action"
    :action-disabled="!ready"
    testid="buddy.insertSheet"
    @action="submit"
  >
    <div class="flex flex-col gap-lg pb-lg">
      <UiSegmented v-if="!atEnd" v-model="placement" :options="placements" :label="copy.screen.insertSheet.placementLabel" testid="buddy.insertPlacement" :disabled="busy" />
      <p class="text-callout text-ink-muted" aria-live="polite" data-testid="buddy.insertWhere">{{ where }}</p>

      <div class="flex flex-col gap-xs" role="group" :aria-label="copy.screen.insertSheet.picksLabel" data-testid="buddy.insertPicks">
        <h3 class="eyebrow">{{ copy.screen.insertSheet.picksLabel }}</h3>
        <div class="flex flex-wrap gap-sm">
          <UiPill v-for="pick in copy.screen.insertSheet.picks" :key="pick" :pressed="trimmed === pick" :data-testid="`buddy.insertPick.${pick}`" @click="title = pick">
            {{ pick }}
          </UiPill>
        </div>
      </div>

      <UiField
        :id="`${id}-title`"
        v-model="title"
        :label="copy.screen.insertSheet.titleLabel"
        :hint="copy.screen.insertSheet.titleHint"
        maxlength="120"
        autocomplete="off"
        data-autofocus
        data-testid="buddy.insertTitle"
        @keydown.enter.prevent="submit"
      />
      <ErrorBanner v-if="error" data-testid="buddy.insertError">{{ error }}</ErrorBanner>
    </div>
  </UiSheet>
</template>
