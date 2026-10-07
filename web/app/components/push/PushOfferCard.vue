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
  <section
    v-if="visible"
    class="flex items-start gap-ms rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
    :data-testid="id.card"
  >
    <UiIcon name="bell" :size="20" class="mt-xxs shrink-0 text-accent" />
    <div class="flex min-w-0 flex-1 flex-col gap-xxs">
      <p class="text-body font-medium text-ink">{{ title }}</p>
      <p class="text-caption text-ink-muted">{{ text }}</p>
      <div class="mt-sm flex flex-wrap gap-sm">
        <UiButton tone="quiet" size="sm" :disabled="store.busy" :aria-busy="store.busy || undefined" :data-testid="id.enable" @click="store.enable()">
          {{ enable }}
        </UiButton>
        <UiButton tone="plain" size="sm" :data-testid="id.dismiss" @click="store.dismissPrompt()">{{ dismiss }}</UiButton>
      </div>
      <p v-if="store.error" class="mt-xs text-caption text-error" role="alert" :data-testid="id.error">{{ store.error }}</p>
    </div>
  </section>
  <p
    v-else-if="isDone && store.offerInstall"
    class="flex items-start gap-ms text-caption text-ink-muted"
    data-testid="wizardDone.pushInstall"
  >
    <UiIcon name="bell" :size="18" class="shrink-0 text-ink-faint" />
    <span class="min-w-0 flex-1">{{ copy.device.install }}</span>
  </p>
</template>
