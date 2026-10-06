<script setup lang="ts">
// Libellus' pill (`components/ui/Button.vue`), ported for layout C. `primary` is the lit one
// (ink on the room, one per screen), `secondary` a hairline outline, `quiet` a translucent fill
// (actions on cards), `plain` text only, `danger` destructive. Three sizes; the touch target
// never shrinks below 44 px, whatever the drawn size. With `to` it is a link, else a <button>.
import type { RouteLocationRaw } from 'vue-router'

const props = withDefaults(
  defineProps<{
    tone?: 'primary' | 'secondary' | 'quiet' | 'plain' | 'danger'
    size?: 'lg' | 'md' | 'sm'
    block?: boolean
    to?: RouteLocationRaw
    type?: 'button' | 'submit'
    disabled?: boolean
  }>(),
  { tone: 'primary', size: 'lg', block: false, to: undefined, type: 'button', disabled: false },
)

const TONES = {
  primary: 'bg-ink text-on-ink shadow-button',
  secondary: 'border border-hairline-strong text-ink',
  quiet: 'bg-fill-strong text-ink',
  plain: 'text-ink-muted',
  danger: 'border border-hairline-strong text-error',
} as const

const SIZES = {
  lg: 'h-(--size-button) px-lg text-body-large',
  md: 'h-(--size-button-md) px-md text-subhead',
  sm: 'h-(--size-button-sm) px-ms text-caption',
} as const

const classes = computed(() => [
  TONES[props.tone],
  props.tone === 'primary' ? 'lit' : 'unlit',
  SIZES[props.size],
  props.block ? 'flex w-full' : 'inline-flex',
])
</script>

<template>
  <NuxtLink v-if="to" :to="to" class="c-button" :class="classes"><slot /></NuxtLink>
  <button v-else :type="type" class="c-button" :class="classes" :disabled="disabled"><slot /></button>
</template>

<style scoped>
.c-button {
  position: relative;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  gap: var(--spacing-sm);
  border-radius: var(--radius-pill);
  font-weight: var(--font-weight-medium);
  white-space: nowrap;
  user-select: none;
  transition:
    transform var(--duration-instant) var(--ease-standard),
    opacity var(--duration-quick) var(--ease-standard);
}

/* The 44 px target, centred on the drawn pill. */
.c-button::after {
  position: absolute;
  inset: 50% 0 auto;
  height: var(--size-touch);
  min-width: var(--size-touch);
  content: '';
  transform: translateY(-50%);
}

.c-button:active:not(:disabled) {
  transform: scale(0.97);
}

.c-button:disabled {
  opacity: 0.5;
}

@media (hover: hover) {
  .c-button.unlit:not(:disabled):hover {
    background-image: linear-gradient(var(--color-fill), var(--color-fill));
  }
  .c-button.lit:not(:disabled):hover {
    opacity: 0.9;
  }
}
</style>
