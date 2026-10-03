<script setup lang="ts">
import { member as copy } from '~/copy/member'

// The small label next to the host's name (SPEC.md §3: at most one Gastgeberin;
// the database's `isHost`): the profile sheet's head, the chat's head and the
// inbox's tiles. `accentSoft`, like a selected chip: it marks a role, not news.
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center rounded-pill bg-accent-soft px-sm py-xs font-sans text-overline leading-none font-semibold whitespace-nowrap text-on-accent-soft not-italic"
    data-testid="member.hostBadge"
  >
    {{ copy.host }}
  </span>
</template>
