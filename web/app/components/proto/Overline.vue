<script setup lang="ts">
import { useBrief } from './stil'

// Abschnittsmarke. Standard: linksbündiges Overline-Label in inkFaint.
// Briefpapier: dasselbe Label im Akzent, flankiert von Haarlinien — die
// "—— BISHERIGE VERLAGSPARTNER ——"-Zeile der Messe-Karte.
withDefaults(defineProps<{ center?: boolean }>(), { center: false })

const brief = useBrief()
</script>

<template>
  <p
    v-if="!brief"
    class="text-overline font-semibold tracking-overline text-ink-faint uppercase"
    :class="center ? 'text-center' : ''"
  >
    <slot />
  </p>

  <div v-else class="flex items-center gap-[10px]">
    <span class="h-px w-[14px] shrink-0 bg-outline" :class="center ? 'flex-1' : ''" />
    <span class="text-overline font-semibold tracking-[1.6px] whitespace-nowrap text-accent uppercase">
      <slot />
    </span>
    <span class="h-px flex-1 bg-outline" />
  </div>
</template>
