<script setup lang="ts">
import { computed, ref } from 'vue'
import { inbox as copy } from '~/copy/inbox'
import type { InboxConversation } from '~/data/inbox'
import { useInboxStore } from '~/stores/inbox'

// The one confirm sheet behind the selection's trash (docs/plans/chat-list-and-communities.md, L4/L5, F6b): its wording
// adapts to what is selected — only 1:1 chats are hidden for her (still findable in search, back with a new message),
// groups and communities are left (the others see a system line), a mix says both. Confirm closes the sheet at once and
// calls `store.deleteChats(ids)` (per-row partial success: failed rows come back from the store and its sentence shows in
// Friends' action banner); Cancel only closes the sheet so the selection stays. The base's `UiConfirm` owns the dialog
// focus, Escape and scrim.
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
  <UiConfirm
    v-model:open="open"
    :title="text.title"
    :text="text.text"
    :action="text.action"
    :cancel-label="copy.confirm.cancel"
    :busy="busy"
    testid="inbox.confirm"
    @confirm="confirm"
  />
</template>
