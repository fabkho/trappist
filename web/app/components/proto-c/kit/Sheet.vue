<script setup lang="ts">
import { useVariantClasses } from '../variants'

/**
 * Bottom sheet (docs/DESIGN.md §5): surfaceLowest, grabber visible, large top
 * corners. `scrim` dims whatever the sheet sits over; put the sheet inside the
 * frame, after the screen it covers.
 */
withDefaults(defineProps<{ scrim?: boolean }>(), { scrim: true })

const { motifs } = useVariantClasses()
</script>

<template>
  <div class="absolute inset-0 z-20 flex flex-col justify-end">
    <div v-if="scrim" class="absolute inset-0 bg-ink/35" />

    <section
      class="relative overflow-hidden rounded-t-(--radius-sheet-large) bg-surface-lowest shadow-chrome"
      :class="motifs.dashed ? 'border-x border-t border-dashed border-outline' : ''"
    >
      <div class="relative flex justify-center pt-[10px]">
        <span class="h-[5px] w-[36px] rounded-full bg-outline" />
      </div>
      <slot />
    </section>
  </div>
</template>
