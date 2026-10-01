<script setup lang="ts">
import { useBrief } from './stil'

// Fließtext, der auf der Messe-Karte in einem getönten Block mit solidem
// Akzentbalken links steht (Über mich, Anfragen-Notiz, Konzept-Absatz).
// Im Standard ist es ein gewöhnlicher Absatz — der Block ist reine
// Briefpapier-Sprache.
withDefaults(defineProps<{ lead?: string; tone?: 'ink' | 'muted' }>(), { lead: '', tone: 'ink' })

const brief = useBrief()
</script>

<template>
  <p v-if="!brief" class="text-body" :class="tone === 'muted' ? 'text-ink-muted' : 'text-ink'">
    <span v-if="lead" class="font-semibold text-ink">{{ lead }} </span><slot />
  </p>

  <div v-else class="flex overflow-hidden rounded-sm">
    <span class="w-[4px] shrink-0 bg-accent" />
    <p class="flex-1 bg-accent-soft px-md py-[14px] font-serif text-body leading-[26px] text-on-accent-soft">
      <span v-if="lead" class="font-semibold text-accent">{{ lead }} </span><slot />
    </p>
  </div>
</template>
