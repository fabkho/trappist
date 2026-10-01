<script setup lang="ts">
import type { Member } from './data'

// docs/DESIGN.md §6: circle, photo or initials from the six warm fallback fills,
// 2 pt surfaceLowest ring on the map, an extra accent ring for your own marker.
const props = withDefaults(
  defineProps<{ member: Member; size?: number; ring?: 'none' | 'surface' | 'accent' }>(),
  { size: 40, ring: 'none' },
)

const initials = computed(() =>
  props.member.name
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0])
    .join(''),
)

const ringShadow = computed(() => {
  if (props.ring === 'surface') return '0 0 0 2px var(--color-surface-lowest)'
  if (props.ring === 'accent') return '0 0 0 2px var(--color-surface-lowest), 0 0 0 4px var(--color-accent)'
  return undefined
})

const style = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  boxShadow: ringShadow.value,
  background: `var(--color-avatar${props.member.fallback})`,
}))
</script>

<template>
  <span
    class="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-pill"
    :style="style"
    :aria-label="`${member.name}, ${member.city}`"
    role="img"
  >
    <img
      v-if="member.photo"
      :src="member.photo"
      alt=""
      class="size-full object-cover"
      loading="lazy"
      referrerpolicy="no-referrer"
    />
    <span
      v-else
      class="font-serif font-medium text-ink"
      :style="{ fontSize: `${Math.round(size * 0.36)}px`, lineHeight: 1 }"
      >{{ initials }}</span
    >
  </span>
</template>
