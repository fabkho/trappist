<script setup lang="ts">
import { SwitchRoot, SwitchThumb } from 'reka-ui'

// The switch of a settings row (prototype V4 "Einstellungen", `Toggle`), on Reka
// UI's Switch: a `button` with `role="switch"` and `aria-checked`. On: `accent`
// track; off: `surfaceHigh`. The thumb slides over `quick` (docs/MOTION.md,
// "switch"); Reduce Motion drops the slide. The row around it is its label
// (`<label for>`), so the whole 56-high row is the touch target.
defineOptions({ inheritAttrs: false })
const checked = defineModel<boolean>({ required: true })
defineProps<{ id: string; disabled?: boolean }>()
</script>

<template>
  <SwitchRoot
    :id="id"
    v-model="checked"
    :disabled="disabled"
    v-bind="$attrs"
    class="settings-switch relative inline-flex h-(--spacing-xl) w-(--size-field) shrink-0 items-center rounded-pill p-xs transition-colors duration-(--duration-quick) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent data-[state=checked]:bg-accent data-[state=unchecked]:bg-surface-high disabled:opacity-60"
  >
    <SwitchThumb class="settings-switch-thumb block size-(--spacing-lg) rounded-pill bg-surface-lowest shadow-card" />
  </SwitchRoot>
</template>

<style>
.settings-switch-thumb {
  transition: transform var(--duration-quick) cubic-bezier(0, 0, 0.58, 1);
}
/* Track 52 wide, 4 padding each side, thumb 24: it travels 20. */
.settings-switch-thumb[data-state='checked'] {
  transform: translateX(calc(var(--size-field) - var(--spacing-lg) - var(--spacing-xs) * 2));
}
@media (prefers-reduced-motion: reduce) {
  .settings-switch-thumb {
    transition: none;
  }
}
</style>
