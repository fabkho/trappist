<script setup lang="ts">
import { profileEditCopy as copy } from '~/copy/profileEdit'
import { checkMore, checkScreens } from '~/data/checks'
import { screenRowsFrom } from '~/data/draft'
import { useWizardStore } from '~/stores/wizard'
import ScreenRowsInput from '../wizard/ScreenRowsInput.vue'

/**
 * Lieblings-Serien & Filme (none, or three to ten): one list in the series and film editor (ScreenRowsInput: its
 * rules, its TMDB search, „Noch 2 Titel bis drei“), nothing re-implemented here. The list is part of „Mehr über dich“
 * and goes out with the rest of it as it stands.
 */
const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'more', 'edit', errors)

const more = wizard.formValues('more', 'edit')
// What is stored when the sheet opens: one or two titles that are exactly these stay allowed (a list kept from before).
const kept = screenRowsFrom(more.screens).map((row) => ({ title: row.title.trim() }))
const rows = ref(screenRowsFrom(more.screens))

function save(): boolean {
  clear()
  const next = { ...more, screens: rows.value }
  add(checkScreens(rows.value, kept))
  add(checkMore(next))
  if (any()) return false
  return take(wizard.submitEdit('more', next))
}

defineExpose({ save })
</script>

<template>
  <div class="flex flex-col gap-sm pt-xs pb-lg">
    <ErrorBanner v-if="errors.form">{{ errors.form }}</ErrorBanner>
    <p class="text-footnote text-ink-faint">{{ copy.sheets.screens.hint }}</p>
    <ScreenRowsInput
      v-model="rows"
      screen="profileEdit.sheet.screen"
      labelledby="profile-edit-screens-label"
      :error="errors.screens"
      error-id="profile-edit-screens-error"
      @input="delete errors.screens"
    />
    <h2 id="profile-edit-screens-label" class="sr-only">{{ copy.rows.screens }}</h2>
  </div>
</template>
