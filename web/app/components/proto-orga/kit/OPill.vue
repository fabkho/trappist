<script setup lang="ts">
import OIcon from './OIcon.vue'

/**
 * A button that fits in a row: the kit's tones (docs/DESIGN.md §6) at the touch
 * height instead of the form button's 50, so a row stays 56. Static.
 */
withDefaults(
  defineProps<{ tone?: 'primary' | 'secondary' | 'tertiary' | 'destructive'; icon?: string; block?: boolean }>(),
  { tone: 'secondary', block: false },
)
</script>

<template>
  <span
    class="inline-flex h-(--size-touch) shrink-0 items-center justify-center gap-xs rounded-pill text-label font-medium whitespace-nowrap select-none"
    :class="[
      block ? 'w-full' : tone === 'tertiary' || tone === 'destructive' ? 'px-sm' : 'px-md',
      tone === 'primary' ? 'bg-accent text-on-accent' : '',
      tone === 'secondary' ? 'bg-surface-low text-ink' : '',
      tone === 'tertiary' ? 'text-accent' : '',
      tone === 'destructive' ? 'text-error' : '',
    ]"
    role="button"
  >
    <OIcon v-if="icon" :name="icon as any" size="xs" :stroke="1.8" />
    <slot />
  </span>
</template>
