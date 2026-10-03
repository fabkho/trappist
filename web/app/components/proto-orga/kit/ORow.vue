<script setup lang="ts">
import OIcon from './OIcon.vue'
import { useVariant } from '../-variant'

/**
 * One row of an `OGroup`, drawn in the variant's language: a tile (A), an open
 * line (B) or a settings row (C). Slots: `lead` (avatar or icon), the title and
 * `sub` line, `trail` (count, badge, a small button). `name` sets the title in
 * Lora italic, the way every member's name is set; anything else is Poppins.
 */
withDefaults(
  defineProps<{ title?: string; sub?: string; name?: boolean; chevron?: boolean; muted?: boolean; danger?: boolean; accent?: boolean }>(),
  { chevron: true },
)

const v = useVariant()
</script>

<template>
  <component
    :is="'div'"
    class="flex min-h-(--size-row-min) items-center"
    :class="[
      v === 'A' ? 'gap-sm rounded-xl border-(length:--stroke-hairline) border-outline/50 bg-surface-lowest py-sm pr-md pl-sm shadow-card' : '',
      v === 'B' ? 'gap-md py-sm' : '',
      v === 'C' ? 'gap-md px-card py-sm' : '',
      muted ? 'opacity-70' : '',
    ]"
  >
    <span v-if="$slots.lead" class="flex shrink-0 items-center justify-center" :class="v === 'A' ? 'min-w-(--size-touch)' : ''">
      <slot name="lead" />
    </span>

    <div class="min-w-0 flex-1">
      <slot>
        <p
          class="truncate"
          :class="[
            name ? 'font-serif text-body font-semibold italic' : 'text-body',
            danger ? 'text-error' : accent ? 'text-accent font-medium' : 'text-ink',
          ]"
        >
          {{ title }}
        </p>
      </slot>
      <p v-if="sub || $slots.sub" class="truncate text-caption text-ink-muted"><slot name="sub">{{ sub }}</slot></p>
    </div>

    <slot name="trail" />
    <span v-if="chevron" class="shrink-0 text-ink-faint" aria-hidden="true"><OIcon name="chevronRight" size="sm" /></span>
  </component>
</template>
