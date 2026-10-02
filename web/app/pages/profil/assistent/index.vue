<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { useProfileStore } from '~/stores/profile'

/**
 * `/profil/assistent` alone: where she left off. The gate sends here, so this
 * is the one address for "finish your profile"; the step is `nextStep`, which
 * the database's record of the furthest step decides (app/data/README.md,
 * "Resuming the wizard").
 */
definePageMeta({
  layout: false,
  middleware: [
    async () => {
      const profileStore = useProfileStore()
      if (!(await profileStore.ensureLoaded())) return
      return navigateTo(`/profil/assistent/${profileStore.nextStep}`, { replace: true })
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
