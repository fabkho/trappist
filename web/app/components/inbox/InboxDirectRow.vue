<script setup lang="ts">
import { computed } from 'vue'
import { activityLabel } from '~/components/inbox/time'
import { inbox as copy } from '~/copy/inbox'
import { member as memberCopy } from '~/copy/member'
import type { InboxDirect } from '~/data/inbox'

// A 1:1 row in Friends' flat chat list (docs/plans/chat-list-and-communities.md, F6b, mock m1c): the avatar, name,
// preview, time and unread dot as before, with a pin mark when she pinned it. The whole row opens the chat through the
// stretched link; the face opens her profile. In selection mode the row is one keyboard-operable checkbox: no stretched
// link, no face button, a menu kept out of the way, and the page's pointer handlers make a hold enter selection.
const props = withDefaults(
  defineProps<{
    conversation: InboxDirect & { pending?: boolean }
    selecting?: boolean
    selected?: boolean
    selectable?: boolean
  }>(),
  { selecting: false, selected: false, selectable: true },
)
const emit = defineEmits<{ openMember: [id: string | null]; toggle: []; selectFromMenu: [] }>()

/** The preview line: "Du: " in front of her own. */
const preview = computed(() => {
  const last = props.conversation.lastMessage
  if (!last) return copy.conversations.noMessages
  return last.mine && last.kind !== 'system' ? `${copy.conversations.mine}${last.preview}` : last.preview
})
const time = computed(() => (props.conversation.lastMessage ? activityLabel(props.conversation.lastMessage.at) : ''))
const openable = computed(() => !props.conversation.pending && props.conversation.conversationId !== '')
const toggleable = computed(() => props.selecting && props.selectable && props.conversation.conversationId !== '')
const label = computed(() => {
  const name = props.conversation.isHost ? `${props.conversation.name}, ${memberCopy.host}` : props.conversation.name
  return `${copy.conversations.open(name)}${props.conversation.unread ? `, ${copy.conversations.unread(props.conversation.unread)}` : ''}`
})

function onFace() {
  if (!props.selecting) emit('openMember', props.conversation.memberId)
}
function onToggleKey() {
  if (toggleable.value) emit('toggle')
}
</script>

<template>
  <li
    class="chat-row flex items-center gap-ms py-ms"
    data-testid="inbox.conversation"
    data-kind="direct"
    :data-conversation-id="conversation.conversationId"
    :data-member-id="conversation.memberId"
    :data-unread="conversation.unread"
    :data-departed="conversation.departed || undefined"
    :aria-busy="conversation.pending || undefined"
    :role="toggleable ? 'checkbox' : undefined"
    :aria-checked="toggleable ? selected : undefined"
    :tabindex="toggleable ? 0 : undefined"
    @keydown.enter.prevent="onToggleKey"
    @keydown.space.prevent="onToggleKey"
  >
    <span v-if="selecting && selectable" class="tick" :class="selected && 'tick-on'" aria-hidden="true">
      <UiIcon v-if="selected" name="check" :size="14" bold />
    </span>

    <span v-if="conversation.departed" class="face-hit shrink-0" data-testid="inbox.conversationAvatar">
      <MemberAvatar :member-id="null" :name="conversation.name" size="lg" />
    </span>
    <span
      v-else-if="selecting"
      class="face-hit relative z-10 shrink-0"
      data-testid="inbox.conversationAvatar"
      aria-hidden="true"
    >
      <MemberAvatar :member-id="conversation.memberId" :name="conversation.name" :photo="conversation.avatarUrl" size="lg" />
    </span>
    <button
      v-else
      type="button"
      class="face-hit relative z-10 shrink-0 rounded-pill"
      data-testid="inbox.conversationAvatar"
      @click="onFace"
    >
      <MemberAvatar :member-id="conversation.memberId" :name="conversation.name" :photo="conversation.avatarUrl" size="lg" />
      <span class="sr-only">{{ copy.requests.openSheet(conversation.name) }}</span>
    </button>

    <span class="text-column flex min-w-0 flex-1 flex-col">
      <span class="flex min-w-0 items-center gap-xs">
        <NuxtLink
          v-if="openable && !selecting"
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
        <MemberHostBadge v-if="conversation.isHost && !conversation.departed" />
        <span
          v-if="conversation.pinned"
          class="inline-flex shrink-0 items-center text-ink-faint"
          role="img"
          :aria-label="copy.marks.pinned"
          data-testid="inbox.pinMark"
        >
          <UiIcon name="pin" :size="13" aria-hidden="true" />
        </span>
      </span>
      <span
        class="truncate text-caption"
        :class="conversation.unread ? 'font-medium text-ink' : 'text-ink-faint'"
        data-testid="inbox.conversationPreview"
      >
        {{ preview }}
      </span>
    </span>

    <span class="flex shrink-0 items-center gap-sm self-start pt-xs">
      <span class="figures text-meta text-ink-faint" data-testid="inbox.conversationTime">{{ time }}</span>
      <span v-if="conversation.unread" class="unread" data-testid="inbox.unreadBadge" aria-hidden="true" />
    </span>

    <button
      v-if="!selecting && selectable && conversation.conversationId !== ''"
      type="button"
      class="row-menu rounded-pill text-ink-faint sr-only"
      :aria-label="copy.selection.selectRow"
      data-testid="inbox.rowMenu"
      @click.stop="emit('selectFromMenu')"
    >
      <UiIcon name="more" :size="18" aria-hidden="true" />
    </button>
  </li>
</template>

<style scoped>
.chat-row {
  position: relative;
  container-type: inline-size;
  /* A long press enters selection; it must not start iOS text selection / callout or drag the row. */
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
  -webkit-user-drag: none;
}
/* The face is a 40 px circle and the control around it a 44 px target, laid over the row's own padding (WCAG 2.5.8). */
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
/* And the name may take two lines before it is cut, the time column keeps its width (rem in a container query follows the
   font size: the row is 22 rem wide at 100 %, 11 rem at 200 %). */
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
/* The whole row opens the chat; the face in it opens her profile instead. */
.link::after {
  position: absolute;
  inset: 0;
  content: '';
}
/* Unread: the accent as a small dot at the end of the row. */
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
