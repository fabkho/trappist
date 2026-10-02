<script setup lang="ts">
import { initialsAvatar } from '~/data/initialsAvatar'

// A member's face: her photo, or her initials on the warm fill picked from her
// id (app/data/initialsAvatar.ts, the same pick on every platform). The kit's
// `AppAvatar` guesses initials and fill on its own; the profile uses the data
// layer's so a member looks the same here as everywhere the data layer is used.
const props = withDefaults(
  defineProps<{ memberId: string; name: string | null; photo?: string | null; size?: 'lg' | 'xl' }>(),
  { size: 'lg' },
)

const sizes = { lg: 'size-(--size-avatar-lg)', xl: 'size-(--size-avatar-xl)' } as const
const sizeVars = { lg: 'var(--size-avatar-lg)', xl: 'var(--size-avatar-xl)' } as const

const fallback = computed(() => initialsAvatar(props.memberId, props.name))
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-pill"
    :class="sizes[size]"
    :style="{
      background: `var(--color-${fallback.fill})`,
      fontSize: `calc(${sizeVars[size]} * 0.36)`,
      lineHeight: 1,
    }"
    role="img"
    :aria-label="name ?? undefined"
  >
    <img v-if="photo" :src="photo" alt="" class="size-full object-cover" data-testid="profile.photo" />
    <span v-else class="font-serif font-medium text-ink" aria-hidden="true" data-testid="profile.initials">
      {{ fallback.initials }}
    </span>
  </span>
</template>
