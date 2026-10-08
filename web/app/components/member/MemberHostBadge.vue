<script setup lang="ts">
import { member as copy } from '~/copy/member'

// The small label next to the host's name (SPEC.md §3: at most one Gastgeberin;
// the database's `isHost`): the profile sheet's head, the chat's head and the
// inbox's tiles: `accent-soft`, the accent's ink and the eyebrow's mono — a role, not news.
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center rounded-pill bg-accent-soft px-sm py-xs eyebrow whitespace-nowrap text-accent-ink not-italic"
    data-testid="member.hostBadge"
  >
    {{ copy.host }}
  </span>
</template>
