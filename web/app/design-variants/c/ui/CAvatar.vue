<script setup lang="ts">
// Libellus' avatar (`components/ui/Avatar.vue`): the member's initials in mono inside a hairline
// ring on the quiet fill. Bookretreats' members may have a photo of their own, so one fills the
// same ring where it is there — a face is an object, like a cover, and it keeps Libellus' frame.
// Drawing only: the button around it is the 44 px target and carries the label.
import { initialsAvatar } from '~/data/initialsAvatar'

const props = withDefaults(
  defineProps<{
    memberId?: string | null
    name?: string | null
    photo?: string | null
    /** sm 32 (the header), md 40, lg 56, xl 72 (a hero's ring, `coverMd`). */
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  }>(),
  { memberId: null, name: null, photo: null, size: 'sm' },
)

const SIZES = {
  xs: 'size-(--size-cover-xs) text-meta',
  sm: 'size-(--size-avatar) text-meta',
  md: 'size-(--size-button-md) text-caption',
  lg: 'size-(--size-cover-sm) text-caption',
  xl: 'size-(--size-cover-md) text-title',
} as const

const initials = computed(() => (props.memberId ? initialsAvatar(props.memberId, props.name).initials : ''))
</script>

<template>
  <span
    class="solid relative flex shrink-0 items-center justify-center overflow-hidden rounded-pill edge figures font-medium text-ink-muted"
    :class="SIZES[size]"
    aria-hidden="true"
  >
    <img v-if="photo" :src="photo" alt="" class="absolute inset-0 size-full object-cover" loading="lazy" />
    <template v-else>{{ initials }}</template>
  </span>
</template>

<style scoped>
/* The quiet fill laid on the room colour, so the ring is solid: over a cover (the suggestions'
   face on its book) nothing shows through it. */
.solid {
  background: linear-gradient(var(--color-fill), var(--color-fill)), var(--color-surface);
}
</style>
