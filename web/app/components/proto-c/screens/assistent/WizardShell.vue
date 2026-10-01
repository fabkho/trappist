<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import Pinstripes from '~/components/proto/Pinstripes.vue'
import { useVariantClasses } from '../../variants'
import { stepCount } from './steps'

/**
 * The shared bone of the wizard steps: the progress head (back chevron, counter,
 * a segment per field of SPEC.md §4.2), title and lead, a scrolling body and the
 * footer with the primary action. The frame's own chrome stays out of the way —
 * the content scrolls, the footer never moves.
 */
withDefaults(
  defineProps<{
    /** 1-based position in `wizardFields`. */
    step: number
    title: string
    lead?: string
    /** Hide the back chevron on the first step. */
    back?: boolean
  }>(),
  { lead: '', back: true },
)

const { heading, motifs, prose } = useVariantClasses()
const segments = Array.from({ length: stepCount }, (_, index) => index + 1)
</script>

<template>
  <div class="relative flex h-full flex-col overflow-hidden bg-surface">
    <Pinstripes v-if="motifs.pinstripes" :height="34" />

    <header class="relative px-[20px] pt-[62px]">
      <div class="flex h-11 items-center justify-between">
        <span v-if="back" class="-ml-[10px] flex size-11 items-center text-ink">
          <Icon name="chevronLeft" :size="24" />
        </span>
        <span v-else />
        <span class="text-caption tabular-nums text-ink-faint">Schritt {{ step }} von {{ stepCount }}</span>
      </div>

      <div class="mt-[6px] flex gap-[4px]" :aria-label="`Schritt ${step} von ${stepCount}`">
        <span
          v-for="segment in segments"
          :key="segment"
          class="h-[3px] flex-1 rounded-full"
          :class="segment <= step ? 'bg-accent' : 'bg-surface-high'"
        />
      </div>

      <h1 class="mt-lg text-title font-medium text-ink" :class="heading">{{ title }}</h1>
      <p v-if="lead" class="mt-sm text-body text-ink-muted" :class="prose">{{ lead }}</p>
    </header>

    <div class="relative flex-1 overflow-y-auto px-[20px] pt-lg pb-md">
      <slot />
    </div>

    <footer class="relative border-t-[0.5px] border-outline/60 bg-surface px-[20px] pt-md pb-[34px]">
      <slot name="footer" />
    </footer>
  </div>
</template>
