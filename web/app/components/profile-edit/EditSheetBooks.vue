<script setup lang="ts">
import { profileEditCopy as copy } from '~/copy/profileEdit'
import { wizardCopy } from '~/copy/wizard'
import { checkBooks } from '~/data/checks'
import { BOOKS_MAX, TOP_BOOKS_MIN } from '~/data/profile'
import { useWizardStore } from '~/stores/wizard'
import BookRowsInput from '../wizard/BookRowsInput.vue'

/**
 * Lieblingsbücher (three to ten), Nicht meins and SuB-Leichen (none to ten): one list in the wizard's list
 * editor (BookRowsInput: its rules, its book search, „Noch 2 Lieblingsbücher“), nothing re-implemented here.
 * Lieblingsbücher and Nicht meins are steps of their own; the SuB-Leichen are part of „Mehr über dich“ and go out
 * with the rest of it as it stands.
 */
const props = defineProps<{ list: 'top' | 'hate' | 'sub' }>()

const wizard = useWizardStore()
const step = props.list === 'sub' ? 'more' : props.list
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => step, 'edit', errors)

const more = wizard.formValues('more', 'edit')
const rows = ref(props.list === 'sub' ? more.subBooks : wizard.formValues(props.list, 'edit'))
const min = props.list === 'top' ? TOP_BOOKS_MIN : 0

function save(): boolean {
  clear()
  const filled = rows.value.filter((row) => row.title.trim() !== '')
  if (filled.length < min) errors.books = wizardCopy.books.topMissing(min - filled.length)
  add(checkBooks(rows.value))
  if (any()) return false
  return take(props.list === 'sub' ? wizard.submitEdit('more', { ...more, subBooks: rows.value }) : wizard.submitEdit(props.list, rows.value))
}

defineExpose({ save })
</script>

<template>
  <div class="flex flex-col gap-sm pt-xs pb-lg">
    <ErrorBanner v-if="errors.form">{{ errors.form }}</ErrorBanner>
    <p class="text-footnote text-ink-faint">{{ copy.sheets[list].hint }}</p>
    <BookRowsInput
      v-model="rows"
      :screen="`profileEdit.sheet.${list}`"
      :labelledby="`profile-edit-${list}-label`"
      :error="errors.books"
      :error-id="`profile-edit-${list}-error`"
      :min="min"
      :max="BOOKS_MAX"
      @input="delete errors.books"
    />
    <h2 :id="`profile-edit-${list}-label`" class="sr-only">{{ copy.rows[list] }}</h2>
  </div>
</template>
