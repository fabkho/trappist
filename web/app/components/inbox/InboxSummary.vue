<script setup lang="ts">
import { inbox } from '~/copy/inbox'
import { DELETED_MEMBER_NAME } from '~/data/chat'
import type { InboxRequest } from '~/data/inbox'

// The two tiles at the top of the Inbox (docs/DESIGN.md §7): what is unread, and
// who is waiting — the second in the accent tone with the requesters' faces
// stacked. Display only; the numbers come from the store.
const props = defineProps<{
  unread: number
  /** Whose newest unread message it is (her name is shortened to the first), and when (already worded: "10:42"). */
  latest: { name: string; time: string } | null
  requests: InboxRequest[]
}>()

/** Three faces fit a half-width tile; the count says the rest. */
const faces = computed(() => props.requests.slice(0, 3))
const waiting = computed(() => props.requests.length)

/** Her first name; "Gelöschtes Mitglied" (#21) is no name and stays whole. */
const shortName = (name: string) => (name === DELETED_MEMBER_NAME ? name : (name.split(' ')[0] ?? name))
</script>

<template>
  <div class="grid grid-cols-2 gap-sm" role="group" :aria-label="inbox.summary.label" data-testid="inbox.summary">
    <AppTile flush class="flex min-h-(--size-avatar-xl) flex-col justify-between px-md py-sm">
      <p class="font-serif text-title leading-none font-medium text-ink tabular-nums" data-testid="inbox.unreadCount">
        {{ unread }}
      </p>
      <div class="mt-sm">
        <p class="text-caption text-ink" data-testid="inbox.unreadLabel">
          {{ unread > 0 ? inbox.summary.unread : inbox.summary.allRead }}
        </p>
        <p v-if="unread > 0 && latest" class="truncate text-caption text-ink-muted" data-testid="inbox.unreadFrom">
          {{ inbox.summary.unreadFrom(shortName(latest.name), latest.time) }}
        </p>
      </div>
    </AppTile>

    <AppTile :tone="waiting > 0 ? 'accent' : 'quiet'" flush class="flex min-h-(--size-avatar-xl) flex-col justify-between px-md py-sm">
      <span v-if="waiting > 0" class="flex items-center" data-testid="inbox.requestFaces">
        <AppAvatar
          v-for="(request, index) in faces"
          :key="request.connectionId"
          :member-id="request.memberId"
          :name="request.name"
          :photo="request.avatarUrl ?? undefined"
          size="sm"
          ring="surface"
          :class="index > 0 ? '-ml-sm' : ''"
        />
      </span>
      <span v-else class="block" />
      <div class="mt-sm">
        <p class="text-caption" data-testid="inbox.requestCount">
          {{ waiting > 0 ? inbox.summary.requests(waiting) : inbox.summary.noRequests }}
        </p>
        <p class="text-caption" :class="waiting > 0 ? 'opacity-70' : 'text-ink-muted'">
          {{
            waiting > 1
              ? inbox.summary.requestsWaiting
              : waiting === 1
                ? inbox.summary.requestWaiting
                : inbox.summary.noRequestsText
          }}
        </p>
      </div>
    </AppTile>
  </div>
</template>
