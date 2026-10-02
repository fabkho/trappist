<script setup lang="ts">
// The little bow off the bookretreats flyer: two drop-shaped loops, a round
// knot, two narrow ribbons, drawn as a line and filled with the pale
// periwinkle. Signature ornament — docs/DESIGN.md §6 allows it in exactly two
// places (the sign-in wordmark and the wizard's done screen), never as
// decoration above an ordinary title.
withDefaults(defineProps<{ size?: number }>(), { size: 36 })
</script>

<template>
  <svg
    :width="size"
    :height="Math.round(size * 0.7)"
    viewBox="0 0 40 28"
    fill="none"
    aria-hidden="true"
    class="block text-accent"
  >
    <g stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round">
      <path
        d="M18 13.2C14.6 8.4 8.4 5.2 4.8 7.6 1.4 9.9 2.6 15 6.8 16.6c3.8 1.4 8.6.4 11.6-1.2Z"
        class="fill-accent-soft"
      />
      <path
        d="M22 13.2C25.4 8.4 31.6 5.2 35.2 7.6c3.4 2.3 2.2 7.4-2 9-3.8 1.4-8.6.4-11.6-1.2Z"
        class="fill-accent-soft"
      />
      <path
        d="M19 17c-.8 3.6-2.8 6.8-6 9.8 2-.4 3.6-1.2 4.8-2.6 1.2-2.2 1.9-4.6 2.2-7Z"
        class="fill-accent-soft"
      />
      <path
        d="M21 17c.8 3.6 2.8 6.8 6 9.8-2-.4-3.6-1.2-4.8-2.6-1.2-2.2-1.9-4.6-2.2-7Z"
        class="fill-accent-soft"
      />
      <circle cx="20" cy="14.8" r="2.6" class="fill-accent-soft" />
    </g>
  </svg>
</template>
