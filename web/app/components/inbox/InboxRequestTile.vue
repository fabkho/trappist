<script setup lang="ts">
import { inbox } from '~/copy/inbox'
import type { InboxRequest } from '~/data/inbox'

// A request that waits for her answer, whole, so it can be answered without a
// tap into anything (docs/DESIGN.md §7). "Ablehnen" is the quiet one; a decline
// is never shown to the member who asked, which is the database's rule.
defineProps<{ request: InboxRequest }>()
defineEmits<{
  accept: []
  decline: []
  member: []
}>()
</script>

<template>
  <AppTile
    class="flex flex-col gap-md"
    data-testid="inbox.request"
    :data-member-id="request.memberId"
  >
    <button
      type="button"
      class="-m-xs flex min-h-(--size-touch) items-center gap-md rounded-lg p-xs text-left focus-visible:outline-2 focus-visible:outline-accent"
      :aria-label="inbox.requests.openSheet(request.name)"
      data-testid="inbox.requestMember"
      @click="$emit('member')"
    >
      <AppAvatar :member-id="request.memberId" :name="request.name" :photo="request.avatarUrl ?? undefined" size="md" />
      <span class="min-w-0 flex-1">
        <span class="flex min-w-0 items-center gap-xs">
          <span class="truncate font-serif text-heading font-medium text-ink italic" data-testid="inbox.requestName">
            {{ request.name }}
          </span>
          <MemberHostBadge v-if="request.isHost" />
        </span>
        <span class="block truncate text-caption text-ink-muted">{{ request.city }}</span>
      </span>
    </button>
    <div class="flex items-center gap-sm">
      <AppButton :block="false" class="flex-1" data-testid="inbox.accept" @click="$emit('accept')">
        {{ inbox.requests.accept }}
      </AppButton>
      <AppButton tone="tertiary" :block="false" data-testid="inbox.decline" @click="$emit('decline')">
        {{ inbox.requests.decline }}
      </AppButton>
    </div>
  </AppTile>
</template>
