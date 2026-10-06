<script setup lang="ts">
import { computed } from 'vue'
import { initialsAvatar } from '~/data/initialsAvatar'

// The one thing that matters on a screen (design language B): a raised card, 24 corners, a
// wide soft shadow and a glow in the colour of whoever it is about (her avatar tint, from her
// id, as the avatar picks it), or the accent's pale tone. One per screen.
const props = defineProps<{ memberId?: string | null; name?: string | null; glow?: string; center?: boolean }>()

const tint = computed(() => {
  if (props.glow) return props.glow
  if (props.memberId) return `var(--color-${initialsAvatar(props.memberId, props.name ?? '').fill})`
  return 'var(--color-accent-soft)'
})
</script>

<template>
  <section class="b-hero" :class="{ 'b-hero--center': center }" :style="{ '--b-glow': tint }">
    <slot />
  </section>
</template>

<style scoped>
.b-hero {
  position: relative;
  overflow: hidden;
  padding: var(--spacing-md) calc(var(--spacing-md) + 2px);
  border-radius: var(--radius-xl);
  background: var(--color-surface-lowest);
  border: var(--stroke-hairline) solid color-mix(in oklab, var(--color-outline) 50%, transparent);
  box-shadow: 0 14px 34px color-mix(in srgb, var(--color-ink) 8%, transparent);
  isolation: isolate;
}
.b-hero::before {
  content: '';
  position: absolute;
  inset: -40% 30% 40% -30%;
  z-index: -1;
  background: radial-gradient(closest-side, color-mix(in srgb, var(--b-glow) 60%, transparent), transparent);
}
.b-hero--center {
  text-align: center;
}
.b-hero--center::before {
  inset: -50% 10% 30% 10%;
}
</style>
