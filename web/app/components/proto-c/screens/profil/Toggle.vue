<script setup lang="ts">
import { useMotifs } from '../../variants'

/**
 * Der Schalter der Einstellungszeilen. Steht nicht im Kit, weil ihn bisher nur
 * dieser Schirm braucht: gezeichnet, nicht bedienbar — der Zustand ist ein Prop.
 * An: Akzentfläche. Aus: surfaceHigh, im Briefpapier mit Haarlinie.
 */
withDefaults(defineProps<{ on?: boolean }>(), { on: false })

const motifs = useMotifs()
</script>

<template>
  <span
    class="flex h-[30px] w-[50px] shrink-0 items-center rounded-pill px-[3px]"
    :class="[
      on ? 'justify-end bg-accent' : 'justify-start bg-surface-high',
      !on && motifs.dashed ? 'border border-dashed border-outline' : '',
    ]"
  >
    <span class="size-[24px] rounded-full bg-surface-lowest shadow-card" />
  </span>
</template>
