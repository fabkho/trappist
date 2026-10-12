<script setup lang="ts">
import type { Platform } from '~/data/more'

/**
 * A platform's mark: a small rounded square with its monogram (G, R, F, B, IG, TT). The platforms' logos are theirs,
 * so the app draws none; the monogram is the same everywhere a link shows: the wizard's fields, Profil bearbeiten's
 * rows, the profile's links. Decorative (the platform's name always stands beside it).
 */
defineProps<{ platform: Platform; size?: number }>()

const MONOGRAM: Record<Platform, string> = { goodreads: 'G', reado: 'R', fable: 'F', bookie: 'B', instagram: 'IG', tiktok: 'TT' }
</script>

<template>
  <span
    class="platform-mark"
    :class="size ? undefined : 'platform-mark-default'"
    :style="size ? { width: `${size}px`, height: `${size}px` } : undefined"
    aria-hidden="true"
    :data-testid="`platformMark.${platform}`"
  >
    {{ MONOGRAM[platform] }}
  </span>
</template>

<style scoped>
.platform-mark {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  background: var(--color-accent-soft);
  color: var(--color-accent-ink);
  box-shadow: inset 0 0 0 var(--stroke-hairline) var(--color-hairline-strong);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1;
}
.platform-mark-default {
  width: 22px;
  height: 22px;
}
</style>
