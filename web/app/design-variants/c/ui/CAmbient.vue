<script setup lang="ts">
// Libellus' ambient light (`components/ui/Ambient.vue`): the light a cover throws into the room,
// two soft pools fading into the surface with a whisper of grain, half strength on paper
// (`--opacity-glow`). Absolutely positioned: put it first inside a card (`shape="card"`) or a
// page header (`shape="page"`) that is `relative`.
//
// Bookretreats has no precomputed cover colours, so the light comes from the cloth of the book
// in view (CCover's own hash) — the same colour the Placeholder cover shows.
import { fold } from '../../b/kit/covers'

const props = withDefaults(defineProps<{ title?: string | null; cloth?: string | null; shape?: 'page' | 'card' }>(), {
  title: null,
  cloth: null,
  shape: 'page',
})

const colour = computed(() => {
  if (props.cloth) return props.cloth
  if (!props.title) return null
  let hash = 0
  for (const char of fold(props.title)) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return `var(--color-cloth${(hash % 6) + 1})`
})

// A cloth is dark: lifted towards white, keeping its hue, so it reads as light on paper.
const style = computed(() => {
  const base = colour.value ?? 'var(--color-accent)'
  return { '--pool-a': `color-mix(in srgb, ${base} 55%, white)`, '--pool-b': base }
})
</script>

<template>
  <div class="ambient" :class="`shape-${shape}`" :style="style" aria-hidden="true">
    <span class="grain" />
  </div>
</template>

<style scoped>
.ambient {
  position: absolute;
  pointer-events: none;
  opacity: var(--opacity-glow);
}

.shape-page {
  inset: 0 0 auto;
  height: 600px;
  background:
    radial-gradient(70% 46% at 50% 26%, color-mix(in srgb, var(--pool-a) 50%, transparent), transparent 72%),
    radial-gradient(60% 34% at 92% 4%, color-mix(in srgb, var(--pool-b) 28%, transparent), transparent 70%),
    radial-gradient(55% 30% at 6% 10%, color-mix(in srgb, var(--pool-a) 22%, transparent), transparent 70%),
    linear-gradient(to bottom, color-mix(in srgb, var(--pool-a) 16%, transparent), transparent 82%);
}

.shape-card {
  inset: 0;
  background:
    radial-gradient(60% 95% at 12% 55%, color-mix(in srgb, var(--pool-a) 60%, transparent), transparent 72%),
    radial-gradient(55% 90% at 100% 0%, color-mix(in srgb, var(--pool-b) 22%, transparent), transparent 72%),
    linear-gradient(100deg, color-mix(in srgb, var(--pool-a) 22%, transparent), color-mix(in srgb, var(--pool-a) 4%, transparent) 80%);
}

.grain {
  position: absolute;
  inset: 0;
  opacity: 0.07;
  mix-blend-mode: overlay;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}
</style>
