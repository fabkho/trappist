<script setup lang="ts">
import { useVariantClasses } from '../variants'

/**
 * Bottom sheet (docs/DESIGN.md §5): surfaceLowest, grabber visible, large top
 * corners. `scrim` dims whatever the sheet sits over; put the sheet inside the
 * frame, after the screen it covers.
 *
 * `surface="base"` gives the sheet the **colour of a screen** instead of the
 * white card tone — needed where the sheet carries the Bento tiles, which are
 * white themselves and would vanish on white (the V4 profile sheet).
 */
withDefaults(defineProps<{ scrim?: boolean; surface?: 'lowest' | 'base' }>(), {
  scrim: true,
  surface: 'lowest',
})

const { motifs } = useVariantClasses()
</script>

<template>
  <div class="absolute inset-0 z-20 flex flex-col justify-end">
    <div v-if="scrim" class="absolute inset-0 bg-ink/35" />

    <section
      class="relative overflow-hidden rounded-t-(--radius-sheet-large) shadow-chrome"
      :class="[
        surface === 'base' ? 'bg-surface' : 'bg-surface-lowest',
        motifs.dashed ? 'border-x border-t border-dashed border-outline' : '',
      ]"
    >
      <div class="relative flex justify-center pt-[10px]">
        <span class="h-[5px] w-[36px] rounded-full bg-outline" />
      </div>
      <slot />
    </section>
  </div>
</template>
