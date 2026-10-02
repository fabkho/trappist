<script setup lang="ts">
// Faces are the most important pixels on every screen (docs/DESIGN.md §1):
// circle, photo or initials, in the five sizes of §6. The fallback fill is
// picked from the six warm tints by the member's id, so the same member always
// gets the same one — on every screen and on every device.
const props = withDefaults(
  defineProps<{
    /** Identifies the member for the fallback fill; her id, not her name. */
    memberId: string
    name: string
    city?: string
    photo?: string
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
    ring?: 'none' | 'surface' | 'accent'
  }>(),
  { size: 'md', ring: 'none' },
)

const sizes = {
  xs: 'size-(--size-avatar-xs)',
  sm: 'size-(--size-avatar-sm)',
  md: 'size-(--size-avatar-md)',
  lg: 'size-(--size-avatar-lg)',
  xl: 'size-(--size-avatar-xl)',
} as const

// Initials are the one piece of type with no step of its own: they scale with
// the circle, off the same token, instead of picking the nearest size.
const sizeVars = {
  xs: 'var(--size-avatar-xs)',
  sm: 'var(--size-avatar-sm)',
  md: 'var(--size-avatar-md)',
  lg: 'var(--size-avatar-lg)',
  xl: 'var(--size-avatar-xl)',
} as const

const rings = {
  none: '',
  surface: 'ring-2 ring-surface-lowest',
  accent: 'ring-2 ring-accent ring-offset-2 ring-offset-surface-lowest',
} as const

const initials = computed(() =>
  props.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join(''),
)

const fill = computed(() => {
  let hash = 0
  for (const char of props.memberId) hash = (hash * 31 + char.charCodeAt(0)) % 6
  return `var(--color-avatar${hash + 1})`
})

// The label is what a screen reader announces for a face on the map.
const label = computed(() => (props.city ? `${props.name}, ${props.city}` : props.name))
</script>

<template>
  <span
    class="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-pill"
    :class="[sizes[size], rings[ring]]"
    :style="{ background: fill, fontSize: `calc(${sizeVars[size]} * 0.36)`, lineHeight: 1 }"
    :aria-label="label"
    role="img"
  >
    <img v-if="photo" :src="photo" alt="" class="size-full object-cover" loading="lazy" />
    <span v-else class="font-serif font-medium text-ink" aria-hidden="true">{{ initials }}</span>
  </span>
</template>
