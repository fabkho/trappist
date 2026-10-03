<script setup lang="ts">
import type { Member } from '../-data'

/** The kit's `AppAvatar` for a mock member: her photo, or her initials on her fill. */
withDefaults(defineProps<{ member: Member; size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'; ring?: 'none' | 'surface' | 'accent' }>(), {
  size: 'md',
  ring: 'none',
})
</script>

<template>
  <AppAvatar :member-id="member.id" :name="member.name" :city="member.city" :photo="member.photo" :size="size" :ring="ring" />
</template>
