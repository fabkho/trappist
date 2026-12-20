<script setup lang="ts">
import { computed } from 'vue'
import { activityLabel } from '~/components/inbox/time'
import { inbox as inboxCopy } from '~/copy/inbox'
import { groups as copy } from '~/copy/groups'
import { unreadCapped } from '~/data/groups'
import type { InboxGroup } from '~/data/inbox'

// A group in Friends' chat list (docs/plans/groups.md, § UI, g1; docs/plans/chat-list-and-communities.md, F6b, mock m1c):
// the shape of a 1:1 row. In the face slot the group's picture, a call's book cover or two members' faces
// (`InboxGroupFace`); the title instead of a name; „Mira: …“ before the last line; a muted group a small bell-off mark
// after the time („stumm“ for a screen reader); the unread dot as in every row; a pin mark when pinned and the public
// mark (globe + „Community“) for a community. The face slot opens the group's info, the title the chat; the link's name says
// „Gruppe Krimi-Runde, 3 ungelesen“ („99+ ungelesen“ at the database's cap of 100). In selection mode the row is one
// keyboard-operable checkbox with no stretched link and no face button, as a 1:1 row is.
const props = withDefaults(
  defineProps<{
    conversation: InboxGroup
    selecting?: boolean
    selected?: boolean
    selectable?: boolean
  }>(),
  { selecting: false, selected: false, selectable: true },
)
const emit = defineEmits<{ info: []; toggle: []; selectFromMenu: [] }>()

/** The line under the title: the line's own words, „Du: “ before hers (not before a system line). */
const preview = computed(() => {
  const last = props.conversation.lastMessage
  if (!last) return inboxCopy.conversations.noMessages
  return last.mine && last.kind !== 'system' ? `${inboxCopy.conversations.mine}${last.preview}` : last.preview
})
const time = computed(() => (props.conversation.lastMessage ? activityLabel(props.conversation.lastMessage.at) : ''))
const unread = computed(() => (props.conversation.unread ? copy.row.unread(props.conversation.unread, unreadCapped(props.conversation.unread)) : null))
const label = computed(() => copy.row.open(props.conversation.name, unread.value))
const toggleable = computed(() => props.selecting && props.selectable)

function onFace() {
  if (!props.selecting) emit('info')
}
function onToggleKey() {
  if (toggleable.value) emit('toggle')
}
</script>

<template>
  <li
    class="chat-row flex items-center gap-ms py-ms"
    data-testid="inbox.conversation"
    data-kind="group"
    :data-conversation-id="conversation.conversationId"
    :data-unread="conversation.unread"
    :data-muted="conversation.muted || undefined"
    :role="toggleable ? 'checkbox' : undefined"
    :aria-checked="toggleable ? selected : undefined"
    :tabindex="toggleable ? 0 : undefined"
    @keydown.enter.prevent="onToggleKey"
    @keydown.space.prevent="onToggleKey"
  >
    <span v-if="selecting && selectable" class="tick" :class="selected && 'tick-on'" aria-hidden="true">
      <UiIcon v-if="selected" name="check" :size="14" bold />
    </span>

    <span v-if="selecting" class="face-hit relative z-10 shrink-0" data-testid="inbox.conversationAvatar" aria-hidden="true">
      <InboxGroupFace :title="conversation.name" :photo-url="conversation.photoUrl" :cover="conversation.bookCover" :faces="conversation.faces" />
    </span>
    <button v-else type="button" class="face-hit relative z-10 shrink-0 rounded-pill" data-testid="inbox.conversationAvatar" @click="onFace">
      <InboxGroupFace :title="conversation.name" :photo-url="conversation.photoUrl" :cover="conversation.bookCover" :faces="conversation.faces" />
      <span class="sr-only">{{ copy.row.openInfo(conversation.name) }}</span>
    </button>

    <span class="text-column flex min-w-0 flex-1 flex-col">
      <span class="flex min-w-0 items-center gap-xs">
        <NuxtLink
          v-if="!selecting"
          :to="`/friends/${conversation.conversationId}`"
          class="link truncate text-body text-ink"
          :class="conversation.unread ? 'font-semibold' : 'font-medium'"
          :aria-label="label"
          data-testid="inbox.conversationLink"
        >
          {{ conversation.name }}
        </NuxtLink>
        <span
          v-else
          class="truncate text-body"
          :class="conversation.unread ? 'font-semibold' : 'font-medium'"
          data-testid="inbox.conversationName"
        >
          {{ conversation.name }}
        </span>
        <span
          v-if="conversation.pinned"
          class="inline-flex shrink-0 items-center text-ink-faint"
          role="img"
          :aria-label="inboxCopy.marks.pinned"
          data-testid="inbox.pinMark"
        >
          <UiIcon name="pin" :size="13" aria-hidden="true" />
        </span>
        <span
          v-if="conversation.visibility === 'public'"
          class="inline-flex shrink-0 items-center gap-xxs text-caption text-accent"
          role="img"
          :aria-label="inboxCopy.marks.communityLabel"
          data-testid="inbox.publicMark"
        >
          <UiIcon name="globe" :size="12" aria-hidden="true" />
          {{ inboxCopy.marks.community }}
        </span>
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

    <button
      v-if="!selecting && selectable"
      type="button"
      class="row-menu rounded-pill text-ink-faint sr-only"
      :aria-label="inboxCopy.selection.selectRow"
      data-testid="inbox.rowMenu"
      @click.stop="emit('selectFromMenu')"
    >
      <UiIcon name="more" :size="18" aria-hidden="true" />
    </button>
  </li>
</template>

<style scoped>
/* Large text (200 %), as in Friends' 1:1 rows (pages/friends/index.vue): the row is the container, rem in a container query follows
   the font size. The face is a 40 px circle in a 44 px target; the title may take two lines. */
.chat-row {
  position: relative;
  container-type: inline-size;
  /* A long press enters selection; it must not start iOS text selection / callout or drag the row. */
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  -webkit-user-drag: none;
}
.face-hit {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 44px;
  min-height: 44px;
  margin: -2px;
}
.tick {
  display: grid;
  flex-shrink: 0;
  place-items: center;
  width: 22px;
  height: 22px;
  border: var(--stroke-hairline) solid var(--color-ink-faint);
  border-radius: var(--radius-pill);
}
.tick-on {
  color: var(--color-on-ink);
  background: var(--color-ink);
  border-color: var(--color-ink);
}
@container (max-width: 17rem) {
  .text-column :deep(.link),
  .text-column :deep([data-testid='inbox.conversationName']) {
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
/* The row menu is sr-only until keyboard focus. It must take no flex slot then (the time sits at the row's right
   edge); layout utilities on the button would outrank sr-only, so the reveal lives in scoped CSS and the button keeps
   only sr-only and paint classes. */
.row-menu:focus-visible {
  position: relative;
  z-index: 10;
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: var(--size-touch);
  height: var(--size-touch);
  margin: 0;
  padding: 0;
  overflow: visible;
  clip: auto;
  clip-path: none;
  white-space: normal;
  border-width: 0;
}
</style>
