<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'

/**
 * `/profil/assistent` alone: where she left off. The gate sends here, so this
 * is the one address for "finish your profile"; the step is the wizard's
 * `reached`: the database's record of the furthest step (app/data/README.md,
 * "Resuming the wizard") with her draft on this device laid over it.
 */
definePageMeta({
  layout: false,
  middleware: [
    async () => {
      const wizard = useWizardStore()
      if (!(await wizard.ensureReady())) return
      return navigateTo(`/profil/assistent/${wizard.reached}`, { replace: true })
    },
  ],
})

const profileStore = useProfileStore()
</script>

<template>
  <!-- Only reached when the profile could not be loaded. -->
  <main class="screen-inset flex min-h-dvh flex-col justify-center gap-md bg-surface">
    <ErrorBanner data-testid="wizard.loadError">{{
      profileStore.error ?? copy.loadFailed
    }}</ErrorBanner>
    <AppButton tone="secondary" data-testid="wizard.retry" @click="reloadNuxtApp()">{{
      copy.retry
    }}</AppButton>
  </main>
</template>
