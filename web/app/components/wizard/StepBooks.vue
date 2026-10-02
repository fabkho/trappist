<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { checkBooks } from '~/data/checks'
import { BOOK_AUTHOR_MAX, BOOK_TITLE_MAX, type BookKind } from '~/data/profile'
import { useWizardStore } from '~/stores/wizard'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Steps 4 and 5, "Top 3" and "Nicht meins" (SPEC.md §4.2, fields 6 and 7):
 * three rows of a title and an optional author. The top list needs at least
 * one book, the other may stay empty. Rows without a title are the empty
 * fields of the form and are left out when the list is saved.
 */
const props = defineProps<{ mode: WizardMode; kind: BookKind }>()

const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => props.kind, props.mode, errors)

const rows = ref(wizard.formValues(props.kind, props.mode))

if (props.mode === 'wizard') {
  watch(rows, () => wizard.edit(props.kind, rows.value), { deep: true })
}

const label = computed(() => (props.kind === 'top' ? copy.books.topLabel : copy.books.hateLabel))
const screen = computed(() => (props.kind === 'top' ? 'wizardTop' : 'wizardHate'))

function forgetError() {
  delete errors.books
}

function save(): boolean | Promise<boolean> {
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
  return wizard.saveBooks(props.kind, rows.value).then(take)
}

defineExpose<StepHandle>({ save })
</script>

<template>
  <div class="flex flex-col gap-sm">
    <ErrorBanner v-if="errors.form" :data-testid="`${screen}.error`">{{ errors.form }}</ErrorBanner>

    <FieldLabel :id="`wizard-${kind}-label`">{{ label }}</FieldLabel>

    <div
      class="flex flex-col gap-sm"
      role="group"
      :aria-labelledby="`wizard-${kind}-label`"
      :aria-describedby="errors.books ? `wizard-${kind}-error` : undefined"
    >
      <!-- One book is one grouped field: the title, a hairline, the author. -->
      <template v-for="(row, index) in rows" :key="index">
        <div
          class="overflow-hidden rounded-md bg-surface-lowest focus-within:border-(length:--stroke-focus) focus-within:border-accent"
          :class="
            errors.books && index === 0
              ? 'border-(length:--stroke-focus) border-error'
              : 'border-(length:--stroke-hairline) border-outline'
          "
        >
          <input
            v-model="row.title"
            type="text"
            :placeholder="copy.books.title"
            :aria-label="copy.books.titleLabel(index + 1)"
            :aria-invalid="errors.books && index === 0 ? true : undefined"
            :maxlength="BOOK_TITLE_MAX"
            autocapitalize="sentences"
            enterkeyhint="next"
            class="h-(--size-field) w-full bg-transparent px-input-h text-body text-ink placeholder:text-ink-faint focus:outline-none"
            :data-testid="`${screen}.title`"
            @input="forgetError"
          />
          <input
            v-model="row.author"
            type="text"
            :placeholder="copy.books.author"
            :aria-label="copy.books.authorLabel(index + 1)"
            :maxlength="BOOK_AUTHOR_MAX"
            autocapitalize="words"
            enterkeyhint="next"
            class="h-(--size-field) w-full border-t-(length:--stroke-hairline) border-outline/50 bg-transparent px-input-h text-label text-ink placeholder:text-ink-faint focus:outline-none"
            :data-testid="`${screen}.author`"
          />
        </div>
        <!-- Under the first book: that is the one to fill in. -->
        <p
          v-if="errors.books && index === 0"
          :id="`wizard-${kind}-error`"
          class="text-caption text-error"
          :data-testid="`${screen}.booksError`"
        >
          {{ errors.books }}
        </p>
      </template>
    </div>
  </div>
</template>
