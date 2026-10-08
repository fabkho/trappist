<script setup lang="ts">
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'
import StepAbout from './StepAbout.vue'
import StepBio from './StepBio.vue'

/**
 * „Über dich“ in Profil bearbeiten (owner, test round 2): the wizard's two first-person steps in
 * one form — name, birthday and city (StepAbout), then her words (StepBio). The wizard keeps
 * them as two short steps: the first is required, the second may be skipped.
 *
 * "Speichern" checks both forms, so every sentence stands under its field at once, and queues
 * the two writes only when both pass: nothing half-saved.
 */
defineProps<{ mode: WizardMode }>()

const about = ref<(StepHandle & { check: () => boolean }) | null>(null)
const bio = ref<(StepHandle & { check: () => boolean }) | null>(null)

async function save(): Promise<boolean> {
  if (!about.value || !bio.value) return false
  const aboutOk = about.value.check()
  const bioOk = bio.value.check()
  if (!aboutOk || !bioOk) return false
  return (await about.value.save()) && (await bio.value.save())
}

defineExpose<StepHandle>({ save })
</script>

<template>
  <div class="flex flex-col gap-xl">
    <StepAbout ref="about" mode="edit" />
    <StepBio ref="bio" mode="edit" />
  </div>
</template>
