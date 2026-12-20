<script setup lang="ts">
// The drawing for `art: hold-gesture`: a chat row touched and held, the selection ring around it and the hand
// in front. Reusable by any feature introduction that points at a long press on a row.
</script>

<template>
  <svg viewBox="0 0 76 72" class="size-full" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="6" y="12" width="64" height="31" rx="7" class="stroke-ink-muted" stroke-width="1.5" />
    <circle cx="20" cy="27.5" r="5.5" class="stroke-ink-muted" stroke-width="1.5" />
    <path d="M31 24h19m-19 7h12" class="stroke-ink-muted" stroke-width="1.5" />
    <circle cx="51" cy="31" r="10" class="stroke-accent" stroke-width="1.75" />
    <path
      class="fill-surface-raised stroke-ink-muted"
      stroke-width="1.5"
      d="M45 51v-3c0-2 2-4 4-2v-13a2.5 2.5 0 0 1 5 0v9h6c4 0 5 3 5 6v5c0 3-2 4-3 7l-.5 3h-11l-.5-3c-1-3-5-5-5-9z"
    />
  </svg>
</template>
