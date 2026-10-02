<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { BIO_MAX } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Step 6, "Über mich" (SPEC.md §4.2, field 8, optional): a few sentences, at
 * most 300 characters, counted as she types. Leaving it is where the wizard
 * asks the database to complete the profile; the page shows what is missing
 * if it refuses.
 */
defineProps<{ mode: WizardMode }>()

const profileStore = useProfileStore()
const wizard = useWizardStore()
const { errors, clear, take } = useWizardErrors()

const bio = ref(profileStore.profile?.bio ?? '')
const used = computed(() => bio.value.length)

async function save(): Promise<boolean> {
  clear()
  return take(await wizard.saveBio(bio.value))
}

defineExpose<StepHandle>({ save })
</script>

<template>
  <div class="flex flex-col gap-xs">
    <ErrorBanner v-if="errors.form" class="mb-sm" data-testid="wizardBio.error">{{
      errors.form
    }}</ErrorBanner>

    <FieldLabel input-id="wizard-bio">{{ copy.bio.label }}</FieldLabel>
    <textarea
      id="wizard-bio"
      v-model="bio"
      rows="6"
      :maxlength="BIO_MAX"
      :placeholder="copy.bio.placeholder"
      :aria-invalid="errors.bio ? true : undefined"
      :aria-describedby="errors.bio ? 'wizard-bio-counter wizard-bio-error' : 'wizard-bio-counter'"
      autocapitalize="sentences"
      class="w-full resize-none rounded-md bg-surface-lowest px-input-h py-input-v text-body text-ink placeholder:text-ink-faint focus:border-(length:--stroke-focus) focus:border-accent focus:outline-none"
      :class="
        errors.bio
          ? 'border-(length:--stroke-focus) border-error'
          : 'border-(length:--stroke-hairline) border-outline'
      "
      data-testid="wizardBio.text"
    />
    <div class="flex items-start justify-between gap-md">
      <p
        v-if="errors.bio"
        id="wizard-bio-error"
        class="text-caption text-error"
        data-testid="wizardBio.bioError"
      >
        {{ errors.bio }}
      </p>
      <span v-else />
      <p
        id="wizard-bio-counter"
        class="shrink-0 text-caption tabular-nums"
        :class="used >= BIO_MAX ? 'text-ink' : 'text-ink-faint'"
        data-testid="wizardBio.counter"
      >
        {{ copy.bio.counter(used, BIO_MAX) }}
      </p>
    </div>
  </div>
</template>
