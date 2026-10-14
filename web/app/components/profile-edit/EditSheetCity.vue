<script setup lang="ts">
import { wizardCopy } from '~/copy/wizard'
import type { Place } from '~/data/profile'
import { useWizardStore } from '~/stores/wizard'
import { samePlace } from '~/utils/places'
import CityField from '../wizard/CityField.vue'

/**
 * The Wohnort sheet: the wizard's city search (CityField) on its own, and with it the optional second place
 * (Zweitwohnsitz, „zweite Heimat“). Only a picked place counts; a pin stays where the database put it unless
 * she picks another city (that one is jittered afresh). „Entfernen“ takes the second place away — the write
 * then clears what is stored.
 */
const wizard = useWizardStore()
const { errors, clear, take } = useWizardErrors()
useStepRefusal(() => 'about', 'edit', errors)

const about = wizard.formValues('about', 'edit')
const picked = ref<Place | null>(about.city)
const picked2 = ref<Place | null>(about.city2 ?? null)
const open2 = ref(about.city2 != null)

// A sentence under a field goes as soon as she changes what it was about.
watch(picked2, () => delete errors.city2)

function removeSecond() {
  picked2.value = null
  open2.value = false
  delete errors.city2
}

function addSecond() {
  open2.value = true
  delete errors.city2
}

function save(): boolean {
  clear()
  if (!picked.value) {
    errors.city = wizardCopy.about.cityMissing
    return false
  }
  // The second place is optional, but it must be another place.
  if (picked2.value && samePlace(picked.value, picked2.value)) {
    errors.city2 = wizardCopy.about.city2Same
    return false
  }
  return take(wizard.submitEdit('about', { ...about, city: picked.value, city2: picked2.value }))
}

defineExpose({ save })
</script>

<template>
  <div class="flex flex-col gap-md pt-xs pb-lg">
    <ErrorBanner v-if="errors.form">{{ errors.form }}</ErrorBanner>
    <CityField v-model="picked" :error="errors.city" @edit="delete errors.city" />

    <CityField
      v-if="open2"
      v-model="picked2"
      testid="wizardAbout"
      name="city2"
      removable
      :label="wizardCopy.about.city2Label"
      :placeholder="wizardCopy.about.city2Placeholder"
      :hint="wizardCopy.about.city2Hint"
      :error="errors.city2"
      @edit="delete errors.city2"
      @remove="removeSecond"
    />
    <button
      v-else
      type="button"
      class="flex min-h-(--size-row) items-center justify-center gap-sm rounded-md border border-dashed border-hairline-strong text-callout text-ink-muted"
      data-testid="wizardAbout.city2Add"
      @click="addSecond"
    >
      <UiIcon name="plus" :size="16" />
      {{ wizardCopy.about.city2Add }}
    </button>
  </div>
</template>
