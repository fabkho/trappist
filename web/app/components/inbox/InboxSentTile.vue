<script setup lang="ts">
import { inbox } from '~/copy/inbox'
import type { InboxRequest } from '~/data/inbox'

// A request she sent: "Angefragt", and tapping it asks before it takes the
// request back — the same question as in the member sheet. A declined request
// stays here as it is; she is never told.
defineProps<{ request: InboxRequest; confirming: boolean }>()
defineEmits<{
  ask: []
  keep: []
  withdraw: []
  member: []
}>()
</script>

<template>
  <AppTile
    flush
    class="flex flex-col gap-sm px-md py-sm"
    data-testid="inbox.sent"
    :data-member-id="request.memberId"
  >
    <div class="flex items-center gap-sm">
      <button
        type="button"
        class="-ml-xs flex min-h-(--size-touch) min-w-0 flex-1 items-center gap-md rounded-lg p-xs text-left focus-visible:outline-2 focus-visible:outline-accent"
        :aria-label="inbox.requests.openSheet(request.name)"
        data-testid="inbox.sentMember"
        @click="$emit('member')"
      >
        <AppAvatar :member-id="request.memberId" :name="request.name" :photo="request.avatarUrl ?? undefined" size="md" />
        <span class="min-w-0 flex-1">
          <span class="block truncate font-serif text-body font-semibold text-ink italic" data-testid="inbox.sentName">{{ request.name }}</span>
          <span class="block truncate text-caption text-ink-muted">{{ request.city }}</span>
        </span>
      </button>
      <AppButton
        v-if="!confirming"
        tone="secondary"
        :block="false"
        class="shrink-0"
        :aria-label="inbox.requests.sentLabel(request.name)"
        data-testid="inbox.sentButton"
        @click="$emit('ask')"
      >
        {{ inbox.requests.sent }}
      </AppButton>
    </div>
    <div v-if="confirming" class="flex flex-col gap-sm" role="group" :aria-label="inbox.requests.withdrawAsk">
      <p class="text-caption text-ink-muted" data-testid="inbox.withdrawAsk">
        {{ inbox.requests.withdrawAsk }}
      </p>
      <div class="flex items-center gap-sm">
        <AppButton tone="secondary" :block="false" class="flex-1" data-testid="inbox.withdrawKeep" @click="$emit('keep')">
          {{ inbox.requests.keep }}
        </AppButton>
        <AppButton tone="destructive" :block="false" class="flex-1" data-testid="inbox.withdrawConfirm" @click="$emit('withdraw')">
          {{ inbox.requests.withdraw }}
        </AppButton>
      </div>
    </div>
  </AppTile>
</template>
