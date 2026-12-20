<script setup lang="ts">
// The drawing for `art: globe`: a screen with a highlighted globe button and its badge. Reusable by any feature
// introduction that points at the globe action.
</script>

<template>
  <svg viewBox="0 0 76 72" class="size-full" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="8" y="14" width="60" height="45" rx="8" class="stroke-ink-muted" stroke-width="1.5" />
    <path d="M16 24h14m-14 7h10m-10 15h41m-41 5h24" class="stroke-ink-muted" stroke-width="1.5" />
    <circle cx="53" cy="29" r="12" class="stroke-accent" stroke-width="1.75" />
    <circle cx="53" cy="29" r="7" class="stroke-ink-muted" stroke-width="1.5" />
    <ellipse cx="53" cy="29" rx="3" ry="7" class="stroke-ink-muted" stroke-width="1.5" />
    <path d="M46 29h14" class="stroke-ink-muted" stroke-width="1.5" />
    <circle cx="62" cy="20" r="2.5" class="fill-accent" />
  </svg>
</template>
