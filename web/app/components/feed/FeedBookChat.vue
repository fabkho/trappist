<script setup lang="ts">
import type { InviteState } from '~/components/feed/inviteState'
import { feedBook as copy } from '~/copy/feedBook'

// A call's group chat under the card and in the sheet „Wer liest mit?“ (docs/plans/groups.md, § UI's table; D15, D16, D17,
// D24): props in, emits out. `state` is `inviteState` (components/feed/inviteState.ts); this draws what each state says and
// nothing else decides. The chat button is a second button beside „Ich bin dabei“, never a change of its own (that one keeps its
// `aria-pressed`), so VoiceOver reads two controls with two names. In the sheet a member who has not joined, or joined while no
// group exists, reads one quiet line about what comes.
const props = withDefaults(
  defineProps<{
    state: InviteState
    variant?: 'card' | 'sheet'
    /** The button's answer is on its way. */
    busy?: boolean
    /** Whom the creation invites, as the sentence under „Gruppenchat erstellen“. */
    invites?: string
    /** The call's author's first name, for the sheet's line to a member who waits. */
    authorName?: string
    /** She said „Ich bin dabei“ (the sheet's line for somebody who has not). */
    joined?: boolean
    /** The call has a group. */
    groupExists?: boolean
  }>(),
  { variant: 'card', busy: false, invites: '', authorName: '', joined: false, groupExists: false },
)
const emit = defineEmits<{ create: []; join: []; open: [] }>()

const sheetLine = computed(() => {
  if (props.variant !== 'sheet' || props.state !== 'none') return ''
  if (!props.joined) return props.groupExists ? copy.chat.willInvite : ''
  return props.groupExists ? '' : copy.chat.notYet(props.authorName)
})
</script>

<template>
  <div v-if="state !== 'none' && state !== 'removed' || sheetLine" class="flex flex-col gap-xs" data-testid="feed.bookChat" :data-state="state">
    <!-- The author before anybody is dabei: a sentence, no button (a disabled button cannot say why). -->
    <p v-if="state === 'authorWaiting'" class="flex items-start gap-xs text-caption text-ink-faint" data-testid="feed.bookChatNone">
      <UiIcon name="chat" :size="15" class="mt-xxs shrink-0" />
      <span class="flex flex-col">
        <span class="font-medium">{{ copy.chat.none }}</span>
        <span>{{ copy.chat.waiting }}</span>
      </span>
    </p>

    <template v-else-if="state === 'authorCanCreate'">
      <p class="text-caption font-medium text-ink-muted">{{ copy.chat.none }}</p>
      <UiButton tone="secondary" size="md" block :disabled="busy" data-testid="feed.bookChatCreate" @click="emit('create')">
        <UiIcon name="chat" :size="16" />
        {{ busy ? copy.chat.joinBusy : copy.chat.create }}
      </UiButton>
      <p v-if="invites" class="text-caption text-ink-muted" data-testid="feed.bookChatInvites">{{ invites }}</p>
    </template>

    <UiButton v-else-if="state === 'authorOpen'" tone="secondary" size="md" block data-testid="feed.bookChatOpen" @click="emit('open')">
      <UiIcon name="chat" :size="16" />
      {{ copy.chat.open }}
    </UiButton>

    <UiButton v-else-if="state === 'invited'" tone="secondary" size="md" block :disabled="busy" data-testid="feed.bookChatJoin" @click="emit('join')">
      <UiIcon name="chat" :size="16" />
      {{ busy ? copy.chat.joinBusy : copy.chat.join }}
    </UiButton>

    <UiButton v-else-if="state === 'in'" tone="secondary" size="md" block data-testid="feed.bookChatEnter" @click="emit('open')">
      <UiIcon name="chat" :size="16" />
      {{ copy.chat.enter }}
    </UiButton>

    <p v-else-if="state === 'closed'" class="text-caption text-ink-muted" data-testid="feed.bookChatClosed">{{ copy.chat.closed }}</p>

    <p v-else-if="sheetLine" class="rounded-md bg-fill px-md py-sm text-caption text-ink-muted" data-testid="feed.bookChatNote">{{ sheetLine }}</p>
  </div>
</template>
