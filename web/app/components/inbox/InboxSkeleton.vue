<script setup lang="ts">
import { inbox } from '~/copy/inbox'

// The Inbox's shape while it is read for the first time: the two tiles, a
// request and a few conversations, resting as flat blocks. It only pulses where
// motion is welcome.
</script>

<template>
  <div
    class="flex flex-col gap-sm motion-safe:animate-pulse"
    role="status"
    :aria-label="inbox.loading"
    data-testid="inbox.skeleton"
  >
    <div class="grid grid-cols-2 gap-sm">
      <span class="h-(--size-avatar-xl) rounded-xl bg-surface-lowest" />
      <span class="h-(--size-avatar-xl) rounded-xl bg-accent-soft" />
    </div>
    <span class="h-(--size-avatar-xl) rounded-xl bg-surface-lowest" />
    <span class="h-(--size-row-min) mt-md rounded-xl bg-surface-lowest" />
    <span class="h-(--size-row-min) rounded-xl bg-surface-lowest" />
    <span class="h-(--size-row-min) rounded-xl bg-surface-lowest" />
  </div>
</template>
