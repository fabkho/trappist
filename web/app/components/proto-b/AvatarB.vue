<script setup lang="ts">
import { fillOf, initials, type Member } from './shared'

/** Photo or initials, square-free: one avatar for all three directions. */
const props = withDefaults(
  defineProps<{
    member: Member
    size?: number
    ring?: string
    ringWidth?: number
    /** `circle` or a px corner radius for the bookplate look. */
    radius?: number | 'circle'
    grayscale?: number
  }>(),
  { size: 48, ring: '', ringWidth: 2, radius: 'circle', grayscale: 0 },
)

const box = computed(() => `${props.size}px`)
const corner = computed(() => (props.radius === 'circle' ? '50%' : `${props.radius}px`))
const shadow = computed(() => (props.ring ? `0 0 0 ${props.ringWidth}px ${props.ring}` : 'none'))
</script>

<template>
  <span
    class="pb-avatar"
    :style="{
      width: box,
      height: box,
      borderRadius: corner,
      boxShadow: shadow,
      background: member.photo ? '#ddd6cd' : fillOf(member),
      filter: grayscale ? `grayscale(${grayscale})` : undefined,
    }"
  >
    <img v-if="member.photo" :src="member.photo" :alt="member.name" :style="{ borderRadius: corner }" />
    <span v-else class="pb-avatar__initials" :style="{ fontSize: `${Math.round(size * 0.36)}px` }">{{
      initials(member)
    }}</span>
  </span>
</template>

<style scoped>
.pb-avatar {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  isolation: isolate;
}

img {
  height: 100%;
  width: 100%;
  object-fit: cover;
  display: block;
}

.pb-avatar__initials {
  font-family: 'Manrope', ui-sans-serif, system-ui, sans-serif;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: #2a211c;
}
</style>
