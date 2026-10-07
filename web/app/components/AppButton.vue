<script setup lang="ts">
// docs/DESIGN.md §6. Four tones, no colored secondary, no borders on buttons.
// `busy` replaces the label with a spinner without changing the width, and
// blocks the second tap, so no screen can send two codes by being tapped twice.
//
// Press (docs/MOTION.md, Press): under the finger the button scales to 0.97
// over `instant` and comes back the same way; no colour flash. `:active`, which
// Safari on iOS applies under the UI layer's touch-active listener.
const props = withDefaults(
  defineProps<{
    tone?: 'primary' | 'secondary' | 'tertiary' | 'destructive'
    busy?: boolean
    disabled?: boolean
    /** Full width — the default in forms. */
    block?: boolean
    type?: 'button' | 'submit'
  }>(),
  { tone: 'primary', busy: false, disabled: false, block: true, type: 'button' },
)

// Filled tones carry the button height; text-only tones only have to be
// reachable, which is the touch target.
const filled = computed(() => props.tone === 'primary' || props.tone === 'secondary')
const off = computed(() => props.disabled || props.busy)

const classes = computed(() => [
  'app-button relative inline-flex items-center justify-center rounded-pill text-label font-medium whitespace-nowrap select-none',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  props.block ? 'w-full' : 'px-lg',
  filled.value ? 'h-(--size-button)' : 'h-(--size-touch)',
  props.disabled && filled.value ? 'bg-surface-high text-ink-faint' : '',
  props.disabled && !filled.value ? 'text-ink-faint' : '',
  !props.disabled && props.tone === 'primary' ? 'bg-accent text-on-accent' : '',
  !props.disabled && props.tone === 'secondary' ? 'bg-surface-low text-ink' : '',
  !props.disabled && props.tone === 'tertiary' ? 'text-accent' : '',
  !props.disabled && props.tone === 'destructive' ? 'text-error' : '',
])

</script>

<template>
  <button
    :type="type"
    :class="classes"
    :disabled="off"
    :aria-busy="busy || undefined"
  >
    <span v-if="busy" class="absolute inset-0 flex items-center justify-center">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" class="animate-spin">
        <circle cx="10" cy="10" r="8" stroke="currentColor" stroke-opacity="0.3" stroke-width="2" />
        <path d="M18 10a8 8 0 0 0-8-8" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
      </svg>
    </span>
    <!-- The label is hidden rather than removed: the width must not change. -->
    <span class="relative" :class="busy ? 'invisible' : ''"><slot /></span>
  </button>
</template>

<style scoped>
/* Press: 0.97 over `instant` on the `standard` curve, back the same way. */
.app-button {
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: transform var(--duration-instant) var(--ease-standard);
}
.app-button:active:not(:disabled) {
  transform: scale(0.97);
}
</style>
