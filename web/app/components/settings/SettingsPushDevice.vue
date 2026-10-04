<script setup lang="ts">
import { push as copy } from '~/copy/push'
import { usePushStore } from '~/stores/push'

// Einstellungen → Benachrichtigungen, above the three switches: push on this
// device (#18; docs/parity.md, Einstellungen). One card, one row: the bell, "Auf
// diesem Gerät", a sentence for the state, and the one action the state has.
// Hidden altogether while the app has no VAPID key (`unconfigured`).
const store = usePushStore()

const line = computed(() => {
  switch (store.status) {
    case 'on':
      return copy.device.on
    case 'off':
      return copy.device.off
    case 'install':
      return copy.device.install
    case 'unsupported':
      return copy.device.unsupported
    case 'blocked':
      return copy.device.blocked
    default:
      return ''
  }
})

const how = computed(() => {
  if (store.status === 'install') return copy.device.installHow
  if (store.status === 'blocked') return store.ios ? copy.device.blockedHowIos : copy.device.blockedHowOther
  return null
})
</script>

<template>
  <AppCard
    v-if="store.configured && store.status !== 'unconfigured'"
    flush
    class="overflow-hidden"
    data-testid="settings.push"
    :data-state="store.status"
  >
    <div class="flex items-start gap-md px-card py-sm">
      <span class="flex min-h-(--size-touch) items-center text-ink-muted"><SettingsIcon name="bell" /></span>
      <div class="flex min-h-(--size-touch) min-w-0 flex-1 flex-col justify-center gap-xs py-xs">
        <span class="block text-body text-ink">{{ copy.device.title }}</span>
        <span
          v-if="store.status === 'loading'"
          class="block h-(--spacing-md) w-3/4 rounded-pill bg-surface-high"
          role="status"
          :aria-label="copy.device.loading"
        />
        <span v-else class="block text-caption text-ink-muted" data-testid="settings.pushLine">{{ line }}</span>
        <span v-if="how" class="block text-caption text-ink-muted" data-testid="settings.pushHow">{{ how }}</span>
      </div>
    </div>

    <div v-if="store.status === 'off'" class="px-card pb-card">
      <AppButton :busy="store.busy" data-testid="settings.pushEnable" @click="store.enable()">
        {{ copy.device.enable }}
      </AppButton>
    </div>
    <div v-else-if="store.status === 'on'" class="flex justify-center px-card pb-xs">
      <AppButton tone="tertiary" :block="false" :busy="store.busy" data-testid="settings.pushDisable" @click="store.disable()">
        {{ copy.device.disable }}
      </AppButton>
    </div>

    <p v-if="store.error" class="px-card pb-card text-caption text-error" role="alert" data-testid="settings.pushError">
      {{ store.error }}
    </p>
  </AppCard>
</template>
