<script setup lang="ts">
import { moreCopy } from '~/copy/more'
import { profileEditCopy as copy } from '~/copy/profileEdit'
import { checkMore } from '~/data/checks'
import { SCREEN_TITLE_MAX } from '~/data/more'
import { useWizardStore } from '~/stores/wizard'

/**
 * Serien & Filme: up to three titles in one quiet box, in the serif like every title (a poster search comes
 * with a later package; today the titles are typed, as in the wizard's „Mehr über dich“).
 */
const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'more', 'edit', errors)

const more = wizard.formValues('more', 'edit')
const titles = ref([...more.screens])
watch(titles, () => delete errors.screens, { deep: true })

function save(): boolean {
  clear()
  const next = { ...more, screens: titles.value }
  add(checkMore(next))
  if (any()) return false
  return take(wizard.submitEdit('more', next))
}

defineExpose({ save })
</script>

<template>
  <div class="flex flex-col gap-sm pt-xs pb-lg">
    <ErrorBanner v-if="errors.form">{{ errors.form }}</ErrorBanner>
    <p id="profile-edit-screens-hint" class="text-footnote text-ink-faint">{{ copy.sheets.screens.hint }}</p>
    <div
      class="field-box flex flex-col rounded-md bg-fill px-inset"
      :class="errors.screens ? 'invalid' : 'edge-faint'"
      role="group"
      :aria-label="copy.rows.screens"
      aria-describedby="profile-edit-screens-hint"
    >
      <input
        v-for="(_, index) in titles"
        :key="index"
        v-model="titles[index]"
        type="text"
        class="h-(--size-row) w-full bg-transparent font-serif text-callout font-medium text-ink caret-accent outline-none placeholder:font-sans placeholder:font-normal placeholder:text-ink-faint"
        :class="index ? 'border-t-(length:--stroke-hairline) border-hairline' : ''"
        :placeholder="moreCopy.screensPlaceholder"
        :aria-label="moreCopy.screensTitle(index + 1)"
        :aria-invalid="errors.screens && index === 0 ? true : undefined"
        :maxlength="SCREEN_TITLE_MAX"
        autocapitalize="sentences"
        enterkeyhint="next"
        data-testid="profileEdit.sheet.screen"
      />
    </div>
    <p v-if="errors.screens" class="text-footnote text-error" data-testid="profileEdit.sheet.screensError">{{ errors.screens }}</p>
  </div>
</template>

<style scoped>
/* The titles' box takes the lamp ring while one has the keyboard (as the book rows do). */
.field-box {
  transition: box-shadow var(--duration-quick) var(--ease-standard);
}
.field-box:focus-within {
  box-shadow: inset 0 0 0 var(--stroke-rule) var(--color-accent);
}
.field-box.invalid {
  box-shadow: inset 0 0 0 var(--stroke-rule) var(--color-error);
}
</style>
