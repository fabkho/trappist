<script setup lang="ts">
import { computed } from 'vue'

// Faces stacked (design language B): a group of people in one glance (her sent requests, who was
// at a weekend). The first few, each over the next with a ring of the surface between them.
const props = withDefaults(
  defineProps<{ faces: { memberId: string | null; name: string; photo?: string | null }[]; max?: number }>(),
  { max: 4 },
)
const shown = computed(() => props.faces.slice(0, props.max))
</script>

<template>
  <span class="b-stack" aria-hidden="true">
    <AppAvatar
      v-for="(face, index) in shown"
      :key="`${face.memberId}-${index}`"
      :member-id="face.memberId"
      :name="face.name"
      :photo="face.photo ?? undefined"
      size="sm"
      class="b-stack__face"
    />
  </span>
</template>

<style scoped>
.b-stack {
  display: inline-flex;
  flex-shrink: 0;
}
.b-stack__face {
  box-shadow: 0 0 0 2px var(--color-surface);
}
.b-stack__face + .b-stack__face {
  margin-left: calc(-1 * var(--spacing-rule));
}
</style>
