<script setup lang="ts">
import { profileEditCopy as copy } from '~/copy/profileEdit'
import { checkAuthors, checkMore } from '~/data/checks'
import type { AuthorRow } from '~/data/draft'
import { useWizardStore } from '~/stores/wizard'
import AuthorRowsInput from '../wizard/AuthorRowsInput.vue'

/**
 * Auto-Buy-Autor:innen (none to ten): one list in the author editor (AuthorRowsInput: its rules, its Open
 * Library search), nothing re-implemented here. The list is part of „Mehr über dich“ and goes out with the
 * rest of it as it stands.
 */
const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'more', 'edit', errors)

const more = wizard.formValues('more', 'edit')
const rows = ref<AuthorRow[]>(more.autobuyAuthors.map((a) => ({ ...a })))

function save(): boolean {
  clear()
  const next = { ...more, autobuyAuthors: rows.value }
  add(checkAuthors(rows.value))
  add(checkMore(next))
  if (any()) return false
  return take(wizard.submitEdit('more', next))
}

defineExpose({ save })
</script>

<template>
  <div class="flex flex-col gap-sm pt-xs pb-lg">
    <ErrorBanner v-if="errors.form">{{ errors.form }}</ErrorBanner>
    <p class="text-footnote text-ink-faint">{{ copy.sheets.autobuy.hint }}</p>
    <AuthorRowsInput
      v-model="rows"
      author="profileEdit.sheet.autobuy"
      labelledby="profile-edit-autobuy-label"
      :error="errors.autobuyAuthors"
      error-id="profile-edit-autobuy-error"
      @input="delete errors.autobuyAuthors"
    />
    <h2 id="profile-edit-autobuy-label" class="sr-only">{{ copy.rows.autobuy }}</h2>
  </div>
</template>
