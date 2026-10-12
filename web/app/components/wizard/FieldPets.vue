<script setup lang="ts">
import { moreCopy as copy, PET_LABELS } from '~/copy/more'
import { PET_NONE, PETS, type Pet } from '~/data/more'

/**
 * Haustiere: emoji chips (`UiPill` with the emoji in front, decoration for a screen reader) and „Keine“. „Keine“
 * is an answer of its own: choosing it lets the animals go, choosing an animal lets „Keine“ go. Shared by the
 * wizard's „Mehr über dich“ and the sheet of Profil bearbeiten. `testid` is the screen's prefix:
 * `<testid>.pet.<key>`.
 */
const props = withDefaults(defineProps<{ error?: string | null; testid?: string; heading?: boolean }>(), {
  error: null,
  testid: 'wizardMore',
  heading: true,
})
const model = defineModel<Pet[]>({ required: true })
const emit = defineEmits<{ change: [] }>()

const keys: Pet[] = [...PETS, PET_NONE]

function toggle(key: Pet) {
  if (key === PET_NONE) model.value = model.value.includes(PET_NONE) ? [] : [PET_NONE]
  else if (model.value.includes(key)) model.value = model.value.filter((other) => other !== key)
  else model.value = [...model.value.filter((other) => other !== PET_NONE), key]
  emit('change')
}
</script>

<template>
  <section class="flex flex-col gap-ms">
    <h2 v-if="heading" id="more-pets" class="eyebrow">{{ copy.pets }}</h2>
    <div
      class="flex flex-wrap gap-sm"
      role="group"
      :aria-labelledby="heading ? 'more-pets' : undefined"
      :aria-label="heading ? undefined : copy.pets"
      aria-describedby="more-pets-hint"
    >
      <UiPill v-for="key in keys" :key="key" :pressed="model.includes(key)" :data-testid="`${props.testid}.pet.${key}`" @click="toggle(key)">
        <span v-if="PET_LABELS[key].emoji" class="mr-xs" aria-hidden="true">{{ PET_LABELS[key].emoji }}</span>{{ PET_LABELS[key].name }}
      </UiPill>
    </div>
    <p v-if="error" id="more-pets-hint" class="text-footnote text-error" role="alert">{{ error }}</p>
    <p v-else id="more-pets-hint" class="text-footnote text-ink-faint" :data-testid="`${props.testid}.petsHint`">{{ copy.petsHint }}</p>
  </section>
</template>
