<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'
import { isWizardFormStep, type StepHandle } from '~/composables/useWizardStep'

/**
 * One section of a complete profile, in the wizard's own form: the same step,
 * "Speichern" instead of "Weiter", no progress. Like the wizard it never waits
 * on the network: the form is checked on the device, its write joins the save
 * queue, the profile shows it at once and she is back on `/profil` right away.
 * The required minimums still hold: the database refuses emptying them, and its
 * sentence then stands in a banner on `/profil` that leads back to this section.
 */
definePageMeta({
  layout: false,
  middleware: [
    async (to) => {
      const profileStore = useProfileStore()
      if (!(await profileStore.ensureLoaded())) return
      if (!profileStore.isComplete) return navigateTo('/profil/assistent', { replace: true })
      if (!isWizardFormStep(to.params.section))
        return navigateTo('/profil/bearbeiten', { replace: true })
    },
  ],
})

const route = useRoute()
const profileStore = useProfileStore()
const wizard = useWizardStore()

const section = computed(() =>
  isWizardFormStep(route.params.section) ? route.params.section : null,
)

const handle = ref<StepHandle | null>(null)
const frame = ref<{ revealError: () => Promise<void> } | null>(null)
const busy = ref(false)
const primaryLabel = computed(() => handle.value?.primary?.label ?? copy.save)

async function save() {
  if (!handle.value || handle.value.step !== section.value) return
  const takeover = handle.value.primary
  if (takeover) return takeover.run()
  if (busy.value) return
  busy.value = true
  try {
    if (!(await handle.value?.save())) {
      frame.value?.revealError()
      return
    }
    await navigateTo('/profil')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main
    v-if="profileStore.status === 'error'"
    class="screen-inset flex min-h-dvh flex-col justify-center gap-md bg-surface"
  >
    <ErrorBanner data-testid="profileEdit.loadError">{{
      profileStore.error ?? copy.loadFailed
    }}</ErrorBanner>
  </main>

  <WizardFrame
    ref="frame"
    v-else-if="section"
    :content-key="section"
    :title="copy.steps[section].title"
    :lead="copy.steps[section].lead"
    :back-label="copy.edit.back"
    :primary-label="primaryLabel"
    :busy="busy"
    @back="navigateTo('/profil/bearbeiten')"
    @primary="save"
  >
    <WizardStepBody ref="handle" :step="section" mode="edit" />
  </WizardFrame>
</template>
