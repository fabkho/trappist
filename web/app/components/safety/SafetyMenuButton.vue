<script setup lang="ts">
import { safety as copy } from '~/copy/safety'
import { useChatStore } from '~/stores/chat'
import { useSafetyStore } from '~/stores/safety'

// The "⋯" of the profile sheet's head and of the chat's head (SPEC.md §4.4):
// opens the action sheet (`SafetyHost`) for this member. In the chat the
// conversation goes along, so a report carries it; the profile sheet opened over
// a chat does the same for that chat's member. The test id comes from the place
// that mounts it (`member.menu`, `chat.menu`).
const props = defineProps<{ memberId: string; name: string; conversationId?: string | null }>()

const store = useSafetyStore()
const chat = useChatStore()

function open() {
  store.start({
    memberId: props.memberId,
    name: props.name,
    conversationId: props.conversationId ?? (chat.info?.memberId === props.memberId ? chat.conversationId : null),
  })
}
</script>

<template>
  <button
    type="button"
    class="flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill text-ink-muted focus-visible:outline-2 focus-visible:outline-accent"
    :aria-label="copy.menuButton(name)"
    aria-haspopup="dialog"
    @click="open"
  >
    <svg viewBox="0 0 24 24" class="size-(--spacing-lg)" fill="currentColor" aria-hidden="true">
      <circle cx="5.5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="18.5" cy="12" r="1.7" />
    </svg>
  </button>
</template>
