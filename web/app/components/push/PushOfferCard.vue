<script setup lang="ts">
import { push as copy } from '~/copy/push'
import { usePushStore } from '~/stores/push'

// The one gentle question about push notifications (#18; docs/parity.md), in the
// two places it is asked. Never a dialog, always a card; the browser's own
// question follows only from a tap on "Benachrichtigungen aktivieren".
// - `done`: the end of sign-up (wizard's last screen), one tap. In Safari on an
//   iPhone, where push only works from the home screen, a line says so instead.
// - `inbox`: after her first request or message from this device.
// Both ends settle the same per-device memory, so she is asked once.
const props = defineProps<{ place: 'inbox' | 'done' }>()

const store = usePushStore()

const isDone = computed(() => props.place === 'done')
const visible = computed(() => (isDone.value ? store.offerVisible : store.promptVisible))
const title = computed(() => (isDone.value ? copy.offer.title : copy.prompt.title))
const text = computed(() => (isDone.value ? copy.offer.text : copy.prompt.text))
const enable = computed(() => (isDone.value ? copy.offer.enable : copy.prompt.enable))
const dismiss = computed(() => (isDone.value ? copy.offer.later : copy.prompt.dismiss))
const id = computed(() =>
  isDone.value
    ? { card: 'wizardDone.push', enable: 'wizardDone.pushEnable', dismiss: 'wizardDone.pushLater', error: 'wizardDone.pushError' }
    : { card: 'inbox.pushPrompt', enable: 'inbox.pushPromptEnable', dismiss: 'inbox.pushPromptDismiss', error: 'inbox.pushPromptError' },
)

// The device may have changed since the last look (a permission, an install).
onMounted(() => {
  if (isDone.value) void store.refresh()
})
</script>

<template>
  <AppTile v-if="visible" tone="accent" class="flex flex-col gap-sm" :data-testid="id.card">
    <div class="flex items-start gap-sm">
      <span class="pt-xs"><SettingsIcon name="bell" /></span>
      <div class="min-w-0 flex-1">
        <p class="text-body font-semibold">{{ title }}</p>
        <p class="text-caption">{{ text }}</p>
      </div>
    </div>
    <AppButton :busy="store.busy" :data-testid="id.enable" @click="store.enable()">{{ enable }}</AppButton>
    <AppButton tone="tertiary" :data-testid="id.dismiss" @click="store.dismissPrompt()">{{ dismiss }}</AppButton>
    <p v-if="store.error" class="text-caption text-error" role="alert" :data-testid="id.error">{{ store.error }}</p>
  </AppTile>
  <AppTile
    v-else-if="isDone && store.offerInstall"
    tone="quiet"
    class="flex items-start gap-sm"
    data-testid="wizardDone.pushInstall"
  >
    <span class="pt-xs"><SettingsIcon name="bell" /></span>
    <p class="min-w-0 flex-1 text-caption">{{ copy.device.install }}</p>
  </AppTile>
</template>
