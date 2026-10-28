<script setup lang="ts">
import { computed } from 'vue'
import { activityLabel } from '~/components/inbox/time'
import { inbox as inboxCopy } from '~/copy/inbox'
import { groups as copy } from '~/copy/groups'
import { unreadCapped } from '~/data/groups'
import type { InboxGroup } from '~/data/inbox'

// A group in Friends' chat list (docs/plans/groups.md, § UI, g1): the shape of a 1:1 row. In the face slot the group's
// picture, a call's book cover or two members' faces (`InboxGroupFace`); the title instead of a name; „Mira: …“ before the
// last line; a muted group a small bell-off mark after the time („stumm“ for a screen reader); the unread dot as in every
// row. The face slot opens the group's info, the title the chat; the link's name says „Gruppe Krimi-Runde, 3 ungelesen“
// („99+ ungelesen“ at the database's cap of 100).
const props = defineProps<{ conversation: InboxGroup }>()
const emit = defineEmits<{ info: [] }>()

/** The line under the title: the line's own words, „Du: “ before hers (not before a system line). */
const preview = computed(() => {
  const last = props.conversation.lastMessage
  if (!last) return inboxCopy.conversations.noMessages
  return last.mine && last.kind !== 'system' ? `${inboxCopy.conversations.mine}${last.preview}` : last.preview
})
const time = computed(() => (props.conversation.lastMessage ? activityLabel(props.conversation.lastMessage.at) : ''))
const unread = computed(() => (props.conversation.unread ? copy.row.unread(props.conversation.unread, unreadCapped(props.conversation.unread)) : null))
const label = computed(() => copy.row.open(props.conversation.name, unread.value))
</script>

<template>
  <li
    class="row flex items-center gap-ms py-ms"
    data-testid="inbox.conversation"
    data-kind="group"
    :data-conversation-id="conversation.conversationId"
    :data-unread="conversation.unread"
    :data-muted="conversation.muted || undefined"
  >
    <button type="button" class="face-hit relative z-10 shrink-0 rounded-pill" data-testid="inbox.conversationAvatar" @click="emit('info')">
      <InboxGroupFace :title="conversation.name" :photo-url="conversation.photoUrl" :cover="conversation.bookCover" :faces="conversation.faces" />
      <span class="sr-only">{{ copy.row.openInfo(conversation.name) }}</span>
    </button>

    <span class="text-column flex min-w-0 flex-1 flex-col">
      <span class="flex min-w-0 items-center gap-xs">
        <NuxtLink
          :to="`/friends/${conversation.conversationId}`"
          class="link truncate text-body text-ink"
          :class="conversation.unread ? 'font-semibold' : 'font-medium'"
          :aria-label="label"
          data-testid="inbox.conversationLink"
        >
          {{ conversation.name }}
        </NuxtLink>
      </span>
      <span class="truncate text-caption" :class="conversation.unread ? 'font-medium text-ink' : 'text-ink-faint'" data-testid="inbox.conversationPreview">
        {{ preview }}
      </span>
    </span>

    <span class="flex shrink-0 items-center gap-sm self-start pt-xs">
      <span class="figures text-meta text-ink-faint" data-testid="inbox.conversationTime">{{ time }}</span>
      <span v-if="conversation.muted" class="text-ink-faint" data-testid="inbox.muted">
        <!-- A bell with a stroke through it, on the icon grid (the base has no bell-off yet). -->
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" :style="{ strokeWidth: 'var(--stroke-icon)' }" aria-hidden="true">
          <path d="M18 14.5V11a6 6 0 0 0-9.3-5M6 11v3.5L4.5 17h11M10 20a2 2 0 0 0 4 0M3 3l18 18" />
        </svg>
        <span class="sr-only">{{ copy.row.muted }}</span>
      </span>
      <span v-if="conversation.unread" class="unread" data-testid="inbox.unreadBadge" aria-hidden="true" />
    </span>
  </li>
</template>

<style scoped>
/* Large text (200 %), as in Friends' 1:1 rows (pages/friends/index.vue): the row is the container, rem in a container query follows
   the font size. The face is a 40 px circle in a 44 px target; its initials stay a size the circle holds; the title may take two lines. */
.row {
  container-type: inline-size;
}
.face-hit {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  margin: -2px;
}
.face-hit :deep(.figures) {
  font-size: min(var(--text-caption), 14px);
}
.face-hit :deep(.stack .figures) {
  font-size: min(var(--text-meta), 11px);
}
@container (max-width: 17rem) {
  .text-column .link {
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    white-space: normal;
    overflow-wrap: anywhere;
  }
}
/* The whole row opens the chat; the face in it opens the group's info instead. */
.link::after {
  position: absolute;
  inset: 0;
  content: '';
}
.unread {
  width: var(--spacing-sm);
  height: var(--spacing-sm);
  flex-shrink: 0;
  border-radius: var(--radius-pill);
  background: var(--color-accent);
}
</style>
