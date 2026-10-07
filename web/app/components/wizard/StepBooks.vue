<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { checkBooks } from '~/data/checks'
import { useWizardStore } from '~/stores/wizard'
import BookRowsInput from './BookRowsInput.vue'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Steps 4 and 5, "Top 3" and "Nicht meins" (SPEC.md §4.2, fields 6 and 7):
 * three rows of a title and an optional author. The top list needs at least
 * one book, the other may stay empty. Rows without a title are the empty
 * fields of the form and are left out when the list is saved.
 */
const props = defineProps<{ mode: WizardMode; kind: 'top' | 'hate' }>()

const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => props.kind, props.mode, errors)

const rows = ref(wizard.formValues(props.kind, props.mode))
useLiveForm(props.kind, props.mode, () => rows.value)

if (props.mode === 'wizard') {
  watch(rows, () => wizard.edit(props.kind, rows.value), { deep: true })
}

const label = computed(() => (props.kind === 'top' ? copy.books.topLabel : copy.books.hateLabel))
const screen = computed(() => (props.kind === 'top' ? 'wizardTop' : 'wizardHate'))

function forgetError() {
  delete errors.books
}

function save(): boolean {
  clear()
  const filled = rows.value.filter((row) => row.title.trim() !== '')
  if (props.mode === 'wizard' && props.kind === 'top' && filled.length === 0) {
    errors.books = copy.books.topMissing
  }
  add(checkBooks(rows.value))
  if (any()) return false
  if (props.mode === 'wizard') {
    wizard.submit(props.kind, rows.value)
    return true
  }
  return take(wizard.submitEdit(props.kind, rows.value))
}

defineExpose<StepHandle>({ save })
</script>

<template>
  <div class="flex flex-col gap-sm">
    <ErrorBanner v-if="errors.form" :data-testid="`${screen}.error`">{{ errors.form }}</ErrorBanner>

    <!-- The title above says it already; the label is for the group's name. -->
    <h2 :id="`wizard-${kind}-label`" class="sr-only">{{ label }}</h2>

    <BookRowsInput
      v-model="rows"
      :screen="screen"
      :labelledby="`wizard-${kind}-label`"
      :error="errors.books"
      :error-id="`wizard-${kind}-error`"
      @input="forgetError"
    />
  </div>
</template>
