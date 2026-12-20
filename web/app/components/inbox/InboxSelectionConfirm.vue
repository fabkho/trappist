<script setup lang="ts">
import { computed, ref } from 'vue'
import { inbox as copy } from '~/copy/inbox'
import type { InboxConversation } from '~/data/inbox'
import { useInboxStore } from '~/stores/inbox'

// The one confirm sheet behind the selection's trash (docs/plans/chat-list-and-communities.md, L4/L5, F6b, mocks
// m4/m4b): its wording adapts to what is selected — only 1:1 chats are hidden for her (still findable in search, back
// with a new message), groups and communities are left (the others see a system line), a mix says both. It is the
// screen-edge-attached bottom sheet (`UiSheet`): grabber, sans title, full-width outlined action and Abbrechen below,
// not the inset rounded confirm card. Confirm closes the sheet at once and calls `store.deleteChats(ids)` (per-row
// partial success: failed rows come back from the store and its sentence shows in Friends' action banner); Cancel
// only closes the sheet so the selection stays.
const props = defineProps<{ rows: InboxConversation[] }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ done: [] }>()
const store = useInboxStore()

const kind = computed<'direct' | 'group' | 'mixed'>(() => {
  const direct = props.rows.some((row) => row.kind === 'direct')
  const group = props.rows.some((row) => row.kind === 'group')
  if (direct && group) return 'mixed'
  return direct ? 'direct' : 'group'
})
const text = computed(() => copy.confirm[kind.value])
const busy = ref(false)

async function confirm() {
  if (busy.value) return
  busy.value = true
  const ids = props.rows.map((row) => row.conversationId).filter((id) => id !== '')
  open.value = false
  try {
    await store.deleteChats(ids)
  } finally {
    busy.value = false
    emit('done')
  }
}
</script>

<template>
  <UiSheet
    v-model:open="open"
    :title="text.title"
    :cancel="false"
    testid="inbox.confirm"
  >
    <div class="flex flex-col gap-lg pb-lg" data-testid="inbox.confirmBody">
      <p class="text-subhead text-ink-muted" data-testid="inbox.confirmText">{{ text.text }}</p>
      <UiButton
        tone="danger"
        size="lg"
        block
        :disabled="busy"
        data-testid="inbox.confirm.confirm"
        @click="confirm"
      >
        {{ text.action }}
      </UiButton>
      <button
        type="button"
        class="min-h-(--size-touch) w-full rounded-pill text-body text-ink-muted"
        :disabled="busy"
        data-testid="inbox.confirm.cancel"
        @click="open = false"
      >
        {{ copy.confirm.cancel }}
      </button>
    </div>
  </UiSheet>
</template>
