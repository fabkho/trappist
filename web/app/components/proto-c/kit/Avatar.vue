<script setup lang="ts">
import { computed } from 'vue'
import AvatarMark from '~/components/proto/Avatar.vue'
import type { Member } from '~/components/proto/data'

/**
 * Photo or initials fallback, in the five sizes of docs/DESIGN.md §6
 * (24 · 32 · 40 · 56 · 96). `ring="accent"` is reserved for your own marker
 * on the map.
 */
const props = withDefaults(
  defineProps<{
    member: Member
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number
    ring?: 'none' | 'surface' | 'accent'
  }>(),
  { size: 'md', ring: 'none' },
)

const sizes = { xs: 24, sm: 32, md: 40, lg: 56, xl: 96 } as const
const px = computed(() => (typeof props.size === 'number' ? props.size : sizes[props.size]))
</script>

<template>
  <AvatarMark :member="member" :size="px" :ring="ring" />
</template>
