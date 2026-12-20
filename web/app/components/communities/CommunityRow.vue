<script setup lang="ts">
import { communities as copy } from '~/copy/communities'
import type { CommunityRow } from '~/data/communities'

// One community in discovery (docs/plans/chat-list-and-communities.md, C2; mock C1): flat row on the page background,
// its face (picture or the title's initials through `InboxGroupFace`), title with the globe mark, the description's
// one-line snippet, member count and whether she is in („Dabei“) or not („Offen“). A tap opens the chat when joined,
// otherwise the public preview; the page says where.
const props = defineProps<{ row: CommunityRow }>()
const emit = defineEmits<{ open: [] }>()
</script>

<template>
  <li class="flex items-center" data-testid="communities.row" :data-conversation-id="props.row.conversationId" :data-joined="props.row.joined || undefined">
    <button
      type="button"
      class="flex min-h-(--size-touch) w-full items-center gap-ms py-sm text-left"
      :aria-label="copy.row.open(props.row.title)"
      @click="emit('open')"
    >
      <InboxGroupFace size="row" :title="props.row.title" :photo-url="props.row.photoUrl" />
      <span class="flex min-w-0 flex-1 flex-col gap-xxs">
        <span class="flex min-w-0 items-center gap-xs">
          <span class="truncate text-body font-medium text-ink" data-testid="communities.rowTitle">{{ props.row.title }}</span>
          <span
            class="inline-flex shrink-0 items-center text-accent"
            role="img"
            :aria-label="copy.marks.public"
            data-testid="communities.rowPublicMark"
          >
            <UiIcon name="globe" :size="13" aria-hidden="true" />
          </span>
        </span>
        <span v-if="props.row.description" class="truncate text-caption text-ink-muted" data-testid="communities.rowDescription">
          {{ props.row.description }}
        </span>
        <span class="figures text-meta text-ink-faint" data-testid="communities.rowCount">{{ copy.memberCount(props.row.memberCount) }}</span>
      </span>
      <span
        class="shrink-0 rounded-pill px-sm py-xxs text-caption"
        :class="props.row.joined ? 'bg-accent-soft text-accent-ink' : 'bg-fill text-ink-muted'"
        data-testid="communities.rowState"
      >
        {{ props.row.joined ? copy.marks.joined : copy.marks.open }}
      </span>
    </button>
  </li>
</template>
