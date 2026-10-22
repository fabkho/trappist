<script setup lang="ts">
import { feedBook as copy } from '~/copy/feedBook'

// The author's „⋯“ entry on her call (mock g15, D17): close the door of her call's group to new readers, or open it again.
// Only for the author, and only once the group exists; nobody else's post offers it. Props in, an emit out.
defineProps<{ mine: boolean; hasGroup: boolean; open: boolean }>()
const emit = defineEmits<{ toggle: [open: boolean] }>()
</script>

<template>
  <div v-if="mine && hasGroup" class="flex flex-col gap-xs" data-testid="feed.chatMenu">
    <UiRowGroup>
      <UiRow v-if="open" as="button" icon="chat" :label="copy.chatMenu.close" data-testid="feed.chatClose" @click="emit('toggle', false)" />
      <UiRow v-else as="button" icon="chat" :label="copy.chatMenu.open" data-testid="feed.chatOpen" @click="emit('toggle', true)" />
    </UiRowGroup>
    <p v-if="open" class="px-md text-caption text-ink-muted">{{ copy.chatMenu.closeNote }}</p>
  </div>
</template>
