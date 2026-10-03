<script setup lang="ts">
import { inbox } from '~/copy/inbox'
import { member as memberCopy } from '~/copy/member'
import type { ShownConversation } from '~/stores/inbox'
import { activityLabel } from './time'

// One conversation as a compact tile (docs/DESIGN.md §7): face, name, the last
// message (worded by the data layer, "Du: " prefixed when it is hers), when,
// and an accent count when there is something unread. The whole tile opens the
// chat; the face opens her sheet, so it sits above the link that stretches over
// the tile. A conversation the accept has only just opened has no id yet and
// cannot be opened for the moment it takes the database to answer.
// A conversation whose member deleted her account (`departed`, #21) still
// opens (read-only) under "Gelöschtes Mitglied", with a neutral face that
// opens nothing: there is no profile any more.
const props = defineProps<{ conversation: ShownConversation }>()
defineEmits<{ member: [] }>()

const preview = computed(() => {
  const last = props.conversation.lastMessage
  if (!last) return inbox.conversations.noMessages
  return last.mine && last.kind !== 'system' ? `${inbox.conversations.mine}${last.preview}` : last.preview
})
const time = computed(() => (props.conversation.lastMessage ? activityLabel(props.conversation.lastMessage.at) : ''))
const unread = computed(() => props.conversation.unread)
const departed = computed(() => props.conversation.departed)
const openable = computed(() => !props.conversation.pending && props.conversation.conversationId !== '')
const linkClass =
  'truncate font-serif text-body font-semibold text-ink italic after:absolute after:inset-0 after:rounded-xl focus-visible:outline-2 focus-visible:outline-accent'
</script>

<template>
  <AppTile
    flush
    class="relative flex items-center gap-sm py-sm pr-md pl-sm"
    data-testid="inbox.conversation"
    :data-conversation-id="conversation.conversationId"
    :data-member-id="conversation.memberId"
    :data-unread="unread"
    :data-departed="departed || undefined"
    :aria-busy="conversation.pending || undefined"
  >
    <span v-if="departed" class="flex size-(--size-touch) shrink-0 items-center justify-center" data-testid="inbox.conversationAvatar">
      <AppAvatar :member-id="null" :name="conversation.name" size="md" />
    </span>
    <button
      v-else
      type="button"
      class="relative z-10 flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill focus-visible:outline-2 focus-visible:outline-accent"
      :aria-label="inbox.requests.openSheet(conversation.name)"
      data-testid="inbox.conversationAvatar"
      @click="$emit('member')"
    >
      <AppAvatar :member-id="conversation.memberId" :name="conversation.name" :photo="conversation.avatarUrl ?? undefined" size="md" />
    </button>

    <div class="min-w-0 flex-1">
      <div class="flex items-baseline justify-between gap-sm">
        <NuxtLink
          v-if="openable"
          :to="`/inbox/${conversation.conversationId}`"
          :class="linkClass"
          :aria-label="`${inbox.conversations.open(conversation.isHost ? `${conversation.name}, ${memberCopy.host}` : conversation.name)}${unread ? `, ${inbox.conversations.unread(unread)}` : ''}`"
          data-testid="inbox.conversationLink"
        >
          {{ conversation.name }}
        </NuxtLink>
        <span v-else class="truncate font-serif text-body font-semibold text-ink italic" data-testid="inbox.conversationName">
          {{ conversation.name }}
        </span>
        <span class="shrink-0 text-caption text-ink-faint tabular-nums" data-testid="inbox.conversationTime">{{ time }}</span>
      </div>
      <!-- The host's label leads the second line, so her name keeps the first. -->
      <div class="flex min-w-0 items-center gap-xs">
        <MemberHostBadge v-if="conversation.isHost && !departed" />
        <p
          class="min-w-0 truncate text-caption"
          :class="unread ? 'font-semibold text-ink' : 'text-ink-muted'"
          data-testid="inbox.conversationPreview"
        >
          {{ preview }}
        </p>
      </div>
    </div>

    <span
      v-if="unread"
      class="flex h-lg min-w-lg shrink-0 items-center justify-center rounded-pill bg-accent px-xs text-overline font-semibold text-on-accent tabular-nums"
      data-testid="inbox.unreadBadge"
      aria-hidden="true"
    >
      {{ unread > 99 ? '99+' : unread }}
    </span>
    <span v-else class="shrink-0 text-ink-faint" aria-hidden="true"><ShellIcon name="chevronRight" size="sm" /></span>
  </AppTile>
</template>
