<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import { useMotifs } from '../variants'

// A 44-high row so the whole line is the touch target; the label is the slot.
withDefaults(defineProps<{ checked?: boolean }>(), { checked: false })

const motifs = useMotifs()
</script>

<template>
  <label class="flex min-h-(--size-touch) items-start gap-sm py-xs">
    <span
      class="mt-[2px] flex size-[22px] shrink-0 items-center justify-center rounded-sm"
      :class="
        checked
          ? 'bg-accent text-on-accent'
          : motifs.dashed
            ? 'border border-dashed border-outline bg-surface-lowest'
            : 'border-[1.5px] border-outline bg-surface-lowest'
      "
    >
      <Icon v-if="checked" name="check" :size="14" :stroke="2.2" />
    </span>
    <span class="text-caption leading-[18px] text-ink-muted"><slot /></span>
  </label>
</template>
