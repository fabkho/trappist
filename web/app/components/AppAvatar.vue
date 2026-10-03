<script setup lang="ts">
import { initialsAvatar, type AvatarFill } from '~/data/initialsAvatar'

// Faces are the most important pixels on every screen (docs/DESIGN.md §1):
// circle, photo or initials, in the five sizes of §6. The fallback fill is
// picked from the six warm tints by the member's id, so the same member always
// gets the same one — on every screen and on every device.
const props = withDefaults(
  defineProps<{
    /**
     * Identifies the member for the fallback fill; her id, not her name. Null
     * for a member who deleted her account (#21): a neutral face, no initials.
     */
    memberId: string | null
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

// Initials and fill come from the data layer's `initialsAvatar`, the one rule
// every screen (and a native port) shares: first and last initial, and a fill
// hashed from the id. The six classes are written out because Tailwind cannot
// see a class name that is built at runtime.
const fills: Record<AvatarFill, string> = {
  avatar1: 'bg-avatar1',
  avatar2: 'bg-avatar2',
  avatar3: 'bg-avatar3',
  avatar4: 'bg-avatar4',
  avatar5: 'bg-avatar5',
  avatar6: 'bg-avatar6',
}

const fallback = computed(() => (props.memberId ? initialsAvatar(props.memberId, props.name) : null))

// The label is what a screen reader announces for a face on the map.
const label = computed(() => (props.city ? `${props.name}, ${props.city}` : props.name))
</script>

<template>
  <span
    class="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-pill"
    :class="[sizes[size], rings[ring], fallback ? fills[fallback.fill] : 'bg-surface-high text-ink-faint']"
    :style="{ fontSize: `calc(${sizeVars[size]} * 0.36)`, lineHeight: 1 }"
    :aria-label="label"
    role="img"
  >
    <img v-if="photo" :src="photo" alt="" class="size-full object-cover" loading="lazy" />
    <span v-else-if="fallback" class="font-serif font-medium text-ink" aria-hidden="true">{{ fallback.initials }}</span>
    <!-- Nobody any more: the outline of a person, no colour of hers. -->
    <svg v-else class="size-3/5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true" data-testid="avatar.departed">
      <circle cx="12" cy="8.2" r="3.7" />
      <path d="M4.8 20c1.3-3.6 3.9-5.4 7.2-5.4s5.9 1.8 7.2 5.4" />
    </svg>
  </span>
</template>
