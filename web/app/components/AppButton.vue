<script setup lang="ts">
// docs/DESIGN.md §6. Four tones, no colored secondary, no borders on buttons.
// `busy` replaces the label with a spinner without changing the width, and
// blocks the second tap, so no screen can send two codes by being tapped twice.
//
// Press (docs/MOTION.md, "Andrücken" from the Weiter prototype): under the
// finger the button sinks, scale 0.97 and 1 px down, the filled tones under an
// 8 % ink, over `quick`; let go, it settles back over `standard`, no overshoot.
// A tap shorter than `quick` is held that long, so the press is always seen.
// Reduce Motion keeps the ink and drops the movement.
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

// ------------------------------------------------------------------- press

const pressed = ref(false)
let pressedAt = 0
let release: ReturnType<typeof setTimeout> | undefined

function quickMs(element: Element): number {
  const value = getComputedStyle(element).getPropertyValue('--duration-quick')
  return Number.parseFloat(value) || 0
}

function down(event: PointerEvent) {
  if (off.value || event.button > 0) return
  clearTimeout(release)
  pressed.value = true
  pressedAt = performance.now()
}

function up(event: PointerEvent) {
  if (!pressed.value) return
  const held = performance.now() - pressedAt
  const rest = quickMs(event.currentTarget as Element) - held
  clearTimeout(release)
  if (rest > 0) release = setTimeout(() => (pressed.value = false), rest)
  else pressed.value = false
}

onBeforeUnmount(() => clearTimeout(release))
</script>

<template>
  <button
    :type="type"
    :class="classes"
    :disabled="off"
    :aria-busy="busy || undefined"
    :data-pressed="pressed || undefined"
    @pointerdown="down"
    @pointerup="up"
    @pointercancel="up"
    @pointerleave="up"
  >
    <span v-if="filled" class="app-button-ink" aria-hidden="true" />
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
/* Release: settles back over `standard`, easeOutQuint. */
.app-button {
  -webkit-tap-highlight-color: transparent;
  touch-action: manipulation;
  transition: transform var(--duration-standard) cubic-bezier(0.22, 1, 0.36, 1);
}
/* Press: `quick`, easeOut. */
.app-button[data-pressed] {
  transform: translateY(1px) scale(0.97);
  transition-duration: var(--duration-quick);
  transition-timing-function: cubic-bezier(0, 0, 0.58, 1);
}
/* The 8 % ink of a press, over the filled tones. */
.app-button-ink {
  position: absolute;
  inset: 0;
  border-radius: inherit;
  background: var(--color-ink);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--duration-quick) ease-out;
}
.app-button[data-pressed] .app-button-ink {
  opacity: 0.08;
}

/* Reduce Motion: the ink stays (a crossfade), the button does not move. */
@media (prefers-reduced-motion: reduce) {
  .app-button,
  .app-button[data-pressed] {
    transform: none;
    transition: none;
  }
}
</style>
