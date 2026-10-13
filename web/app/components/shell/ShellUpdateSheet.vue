<script setup lang="ts">
import { update } from '~/copy/update'
import { useAppUpdateStore } from '~/stores/appUpdate'

// „Neue Version verfügbar“ (stores/appUpdate.ts, plugins/app-update.client.ts): a calm bottom sheet with one
// line, „Jetzt aktualisieren“ (the new worker takes over, the page reloads) and „Später“ (until the app is
// opened the next time). Any other way out of a sheet — a tap on the scrim, Escape, a swipe down, the
// system Back — is „Später“ too. One for the whole app (app.vue).
const store = useAppUpdateStore()

const open = computed({
  get: () => store.sheetOpen,
  set: (next: boolean) => {
    if (!next && !store.applying) store.dismiss()
  },
})
</script>

<template>
  <UiSheet v-model:open="open" :title="update.sheet.title" :cancel="false" testid="update">
    <div class="flex flex-col gap-lg pb-xs">
      <p class="px-xs text-subhead text-ink-muted" data-testid="update.text">{{ update.sheet.text }}</p>
      <div class="flex flex-col gap-sm">
        <UiButton block :disabled="store.applying" :aria-busy="store.applying || undefined" data-testid="update.apply" @click="store.apply()">
          {{ store.applying ? update.sheet.busy : update.sheet.action }}
        </UiButton>
        <UiButton block tone="plain" :disabled="store.applying" data-testid="update.later" @click="store.dismiss()">
          {{ update.sheet.later }}
        </UiButton>
      </div>
    </div>
  </UiSheet>
</template>
