<script setup lang="ts">
import type { BuddyChapter } from '#layers/chat/app/types/adapter'
import { buddyRead as copy } from '~/copy/buddyRead'

// „Wie weit bist du?“ (docs/plans/groups.md, mock g13): a sheet with native radio rows (the APG radio group: one `fieldset`, a
// `legend`, a radio per chapter), „Noch nicht angefangen“ first, the chosen one checked, „Sichern“, and the footnote „Die anderen sehen
// nur das Kapitel, nie die Seite.“ Props only: the screen holds her marker and the call. The whole book is no choice (she has read
// it when she has read the last chapter); `chosen` is 0 … the last chapter.
const props = defineProps<{
  /** The read's chapters, without „Das ganze Buch“. */
  chapters: readonly BuddyChapter[]
  /** Her marker now: 0 is not started. */
  current: number
  busy?: boolean
  error?: string | null
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ save: [readThrough: number] }>()

const chosen = ref(props.current)
watch(open, (isOpen) => isOpen && (chosen.value = props.current))
const id = useId()
const regular = computed(() => props.chapters.filter((c) => c.kind === 'chapter'))
</script>

<template>
  <UiSheet
    v-model:open="open"
    :title="copy.marker.title"
    :action="copy.marker.save"
    :action-disabled="busy"
    testid="buddy.markerSheet"
    @action="emit('save', chosen)"
  >
    <fieldset class="flex flex-col gap-md" data-testid="buddy.markerGroup">
      <legend class="eyebrow pb-xs">{{ copy.marker.legend }}</legend>
      <UiRowGroup>
        <label class="radio" :for="`${id}-0`">
          <input :id="`${id}-0`" v-model="chosen" class="radio-input" type="radio" :name="`${id}-marker`" :value="0" data-testid="buddy.markerOption.0" />
          <span class="radio-label">{{ copy.marker.notStarted }}</span>
        </label>
        <label v-for="chapter in regular" :key="chapter.id" class="radio" :for="`${id}-${chapter.position}`">
          <input
            :id="`${id}-${chapter.position}`"
            v-model="chosen"
            class="radio-input"
            type="radio"
            :name="`${id}-marker`"
            :value="chapter.position"
            :data-testid="`buddy.markerOption.${chapter.position}`"
          />
          <span class="radio-label">{{ copy.marker.option(chapter.title, chapter.position) }}</span>
        </label>
      </UiRowGroup>
    </fieldset>
    <p class="pt-md text-caption text-ink-muted" data-testid="buddy.markerNote">{{ copy.marker.note }}</p>
    <ErrorBanner v-if="error" class="mt-md" data-testid="buddy.markerError">{{ error }}</ErrorBanner>
  </UiSheet>
</template>

<style scoped>
/* A native radio in a 48 px row (the row group draws the hairlines); the whole row is the target. */
.radio {
  display: flex;
  min-height: var(--size-row);
  cursor: pointer;
  align-items: center;
  gap: var(--spacing-md);
  padding: 0 var(--spacing-md);
}
.radio-input {
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  accent-color: var(--color-accent);
}
.radio-input:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 2px;
}
.radio-label {
  font-size: var(--text-body);
  color: var(--color-ink);
}
</style>
