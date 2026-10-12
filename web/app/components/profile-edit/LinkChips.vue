<script setup lang="ts">
import { profileEditCopy as copy } from '~/copy/profileEdit'
import type { Platform } from '~/data/more'
import { nameChips } from '~/data/profileEdit'

/**
 * Under an empty platform's field: „@name übernehmen“ for a name she already gave on another platform (at most
 * two, `nameChips`). A tap hands the name to the field (`pick`); she still presses Sichern or Weiter, nothing is
 * filled in by itself. The profile's sheet and the wizard's „Mehr über dich“ share it. `names` are the fields'
 * values, stored or as typed; `value` is this field's own (the chips go as soon as it holds anything).
 */
const props = defineProps<{
  platform: Platform
  names: Partial<Record<Platform, string | null | undefined>>
  value: string
  testid: string
}>()
const emit = defineEmits<{ pick: [name: string] }>()

const chips = computed(() => (props.value.trim() === '' ? nameChips(props.platform, props.names) : []))
</script>

<template>
  <div v-if="chips.length" class="flex flex-wrap gap-sm" role="group" :aria-label="copy.chipsLabel">
    <button
      v-for="name in chips"
      :key="name"
      type="button"
      class="chip inline-flex h-(--size-button-sm) items-center gap-xs rounded-pill bg-fill px-ms text-caption text-ink"
      :data-testid="testid"
      @pointerdown.prevent
      @click="emit('pick', name)"
    >
      <UiIcon name="copy" :size="15" class="text-ink-faint" />{{ copy.chip(name) }}
    </button>
  </div>
</template>

<style scoped>
/* The chip gives a little when pressed, as the layer's pill does. */
.chip {
  transition: transform var(--duration-instant) var(--ease-standard);
}
.chip:active {
  transform: scale(0.97);
}
</style>
