<script setup lang="ts">
import { wizardCopy } from '~/copy/wizard'
import type { Place } from '~/data/profile'
import { useWizardStore } from '~/stores/wizard'
import CityField from '../wizard/CityField.vue'

/**
 * The Wohnort sheet: the wizard's city search (CityField) on its own. Only a picked place counts; the pin stays
 * where the database put it unless she picks another city (that one is jittered afresh).
 */
const wizard = useWizardStore()
const { errors, clear, take } = useWizardErrors()
useStepRefusal(() => 'about', 'edit', errors)

const about = wizard.formValues('about', 'edit')
const picked = ref<Place | null>(about.city)

function save(): boolean {
  clear()
  if (!picked.value) {
    errors.city = wizardCopy.about.cityMissing
    return false
  }
  return take(wizard.submitEdit('about', { ...about, city: picked.value }))
}

defineExpose({ save })
</script>

<template>
  <div class="flex flex-col gap-md pt-xs pb-lg">
    <ErrorBanner v-if="errors.form">{{ errors.form }}</ErrorBanner>
    <CityField v-model="picked" :error="errors.city" @edit="delete errors.city" />
  </div>
</template>
