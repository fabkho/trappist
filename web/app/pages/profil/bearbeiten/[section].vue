<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'
import type { DraftValues } from '~/data/draft'
import { isEditSection, LIVE_FORM, type StepHandle } from '~/composables/useWizardStep'

/**
 * One section of a complete profile, in the wizard's own frame and form (the owner's A of
 * docs/design-sketches/bearbeiten): her profile on top with the part this section changes,
 * following the form as she types (WizardPreview, fed through LIVE_FORM), the form as a sheet
 * under it, "Speichern" instead of "Weiter", no progress. Like the wizard it never waits
 * on the network: the form is checked on the device, its write joins the save
 * queue, the profile shows it at once and she is back on `/profil` right away.
 * The required minimums still hold: the database refuses emptying them, and its
 * sentence then stands in a banner on `/profil` that leads back to this section.
 * „Über dich“ holds the wizard's two first-person steps, about and bio, in one form
 * (`EditSection`); the old `/profil/bearbeiten/bio` leads there.
 */
definePageMeta({
  layout: false,
  middleware: [
    async (to) => {
      const profileStore = useProfileStore()
      if (!(await profileStore.ensureLoaded())) return
      if (!profileStore.isComplete) return navigateTo('/profil/assistent', { replace: true })
      if (to.params.section === 'bio') return navigateTo('/profil/bearbeiten/about', { replace: true })
      if (!isEditSection(to.params.section)) return navigateTo('/profil/bearbeiten', { replace: true })
    },
  ],
})

const route = useRoute()
const profileStore = useProfileStore()
const wizard = useWizardStore()

const section = computed(() => (isEditSection(route.params.section) ? route.params.section : null))
const lead = computed(() => (section.value === 'about' ? copy.edit.aboutLead : section.value ? copy.steps[section.value].lead : ''))

// What the section's form holds right now, for the preview above it (the step writes it).
const live = reactive<Partial<DraftValues>>({})
provide(LIVE_FORM, live)
watch(section, () => {
  for (const key of Object.keys(live)) delete live[key as keyof DraftValues]
})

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
    await navigateTo('/profil/bearbeiten', { replace: true })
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
    :lead="lead"
    :back-label="copy.edit.back"
    :primary-label="primaryLabel"
    :busy="busy"
    @back="navigateTo('/profil/bearbeiten')"
    @primary="save"
  >
    <template #preview>
      <WizardPreview :step="section" mode="edit" />
    </template>

    <WizardStepBody ref="handle" :step="section" mode="edit" />
  </WizardFrame>
</template>
