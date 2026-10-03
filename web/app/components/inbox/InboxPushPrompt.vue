<script setup lang="ts">
import { push as copy } from '~/copy/push'
import { usePushStore } from '~/stores/push'

// The one gentle question about push notifications (#18; docs/parity.md,
// Inbox): a card at the top of the Inbox, never a dialog, once per device and
// member, only after her first request or message from this device, and only
// while push is possible and off here. "Nicht jetzt" puts it away for good;
// Einstellungen still has the switch.
const store = usePushStore()
</script>

<template>
  <AppTile v-if="store.promptVisible" tone="accent" class="flex flex-col gap-sm" data-testid="inbox.pushPrompt">
    <div class="flex items-start gap-sm">
      <span class="pt-xs"><SettingsIcon name="bell" /></span>
      <div class="min-w-0 flex-1">
        <p class="text-body font-semibold">{{ copy.prompt.title }}</p>
        <p class="text-caption">{{ copy.prompt.text }}</p>
      </div>
    </div>
    <AppButton :busy="store.busy" data-testid="inbox.pushPromptEnable" @click="store.enable()">
      {{ copy.prompt.enable }}
    </AppButton>
    <AppButton tone="tertiary" data-testid="inbox.pushPromptDismiss" @click="store.dismissPrompt()">
      {{ copy.prompt.dismiss }}
    </AppButton>
    <p v-if="store.error" class="text-caption text-error" role="alert" data-testid="inbox.pushPromptError">{{ store.error }}</p>
  </AppTile>
</template>
