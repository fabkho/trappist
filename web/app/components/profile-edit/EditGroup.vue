<script setup lang="ts">
import { profileEditCopy as copy } from '~/copy/profileEdit'
import type { EditGroup, EditRow } from '~/data/profileEdit'

/**
 * One group of Profil bearbeiten (Libellus' Account): the eyebrow over an inset `UiRowGroup`, a footnote under it
 * and, when the database refused a write of one of its rows, the sentence with a link that reopens that row's
 * sheet (`refusals`; a row that changes in place has no sheet, its sentence only offers to close).
 */
defineProps<{
  group: EditGroup
  footnote?: string
  refusals: { row: string; label: string; error: string; sheet: EditRow | null; step: string }[]
}>()
const emit = defineEmits<{ open: [row: EditRow]; dismiss: [step: string] }>()
</script>

<template>
  <section class="flex flex-col gap-sm" :data-testid="`profileEdit.group.${group}`">
    <h2 class="eyebrow">{{ copy.groups[group] }}</h2>
    <UiRowGroup>
      <slot />
    </UiRowGroup>
    <p v-if="footnote" class="px-inset text-footnote text-ink-faint">{{ footnote }}</p>
    <div
      v-for="refusal in refusals"
      :key="refusal.row"
      class="flex flex-col gap-xs"
      :data-testid="`profileEdit.refusal.${refusal.row}`"
    >
      <ErrorBanner data-testid="profileEdit.refusalSentence">{{ refusal.error }}</ErrorBanner>
      <div class="flex items-center gap-md">
        <button
          v-if="refusal.sheet"
          type="button"
          class="inline-flex min-h-(--size-touch) items-center text-body text-accent-ink"
          data-testid="profileEdit.refusalGo"
          @click="emit('open', refusal.sheet)"
        >
          {{ copy.refusedGo(refusal.label) }}
        </button>
        <button
          type="button"
          class="inline-flex min-h-(--size-touch) items-center text-body text-ink-muted"
          data-testid="profileEdit.refusalDismiss"
          @click="emit('dismiss', refusal.step)"
        >
          {{ copy.refusedDismiss }}
        </button>
      </div>
    </div>
  </section>
</template>
