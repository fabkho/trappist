<script setup lang="ts">
// Libellus' round glass button (`components/ui/RoundButton.vue`) for chrome that floats over
// content (CTopBar, the chat's bar). The icon is the face, or the default slot where a face is
// not an icon; `label` is what assistive tech says.
import type { CIconName } from './CIcon.vue'
import CIcon from './CIcon.vue'

defineProps<{ icon?: CIconName; label: string }>()
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    class="relative flex size-(--size-touch) items-center justify-center text-ink disabled:opacity-50"
  >
    <span class="round flex size-(--size-button-md) items-center justify-center rounded-pill edge">
      <slot><CIcon v-if="icon" :name="icon" :size="20" /></slot>
    </span>
  </button>
</template>

<style scoped>
.round {
  background-color: var(--color-glass);
  -webkit-backdrop-filter: blur(var(--blur-chrome));
  backdrop-filter: blur(var(--blur-chrome));
}
</style>
