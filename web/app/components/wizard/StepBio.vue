<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { checkBio } from '~/data/checks'
import { BIO_MAX } from '~/data/profile'
import { useWizardStore } from '~/stores/wizard'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Step 6, "Über mich" (SPEC.md §4.2, field 8, optional): a few sentences, at
 * most 300 characters, counted as she types. "Mehr über dich" follows; leaving
 * that one completes the profile. In Profil bearbeiten it stands under
 * StepAbout in the one section „Über dich“ (StepAboutEdit).
 */
const props = defineProps<{ mode: WizardMode }>()

const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'bio', props.mode, errors)

const bio = ref(wizard.formValues('bio', props.mode))
const used = computed(() => bio.value.length)
useLiveForm('bio', props.mode, () => bio.value)

if (props.mode === 'wizard') watch(bio, () => wizard.edit('bio', bio.value))

/** Checks her words on the device; true when they may be sent. */
function check(): boolean {
  clear()
  add(checkBio(bio.value))
  return !any()
}

function save(): boolean {
  if (!check()) return false
  if (props.mode === 'wizard') {
    wizard.submit('bio', bio.value)
    return true
  }
  return take(wizard.submitEdit('bio', bio.value))
}

defineExpose<StepHandle & { check: () => boolean }>({ save, check })
</script>

<template>
  <div class="flex flex-col gap-xs">
    <ErrorBanner v-if="errors.form" class="mb-sm" data-testid="wizardBio.error">{{ errors.form }}</ErrorBanner>
    <!-- Her own words, in the serif italic the profile shows them in. -->
    <UiTextArea
      id="wizard-bio"
      v-model="bio"
      :label="copy.bio.label"
      :maxlength="BIO_MAX"
      :placeholder="copy.bio.placeholder"
      :aria-invalid="errors.bio ? true : undefined"
      :aria-describedby="errors.bio ? 'wizard-bio-counter wizard-bio-error' : 'wizard-bio-counter'"
      autocapitalize="sentences"
      data-testid="wizardBio.text"
    />
    <div class="flex items-start justify-between gap-md">
      <p v-if="errors.bio" id="wizard-bio-error" class="text-footnote text-error" data-testid="wizardBio.bioError">
        {{ errors.bio }}
      </p>
      <span v-else />
      <p
        id="wizard-bio-counter"
        class="shrink-0 figures text-footnote"
        :class="used >= BIO_MAX ? 'text-ink' : 'text-ink-faint'"
        data-testid="wizardBio.counter"
      >
        {{ copy.bio.counter(used, BIO_MAX) }}
      </p>
    </div>
  </div>
</template>
