<script setup lang="ts">
// The way in (Anmelden, Konto anlegen, Dein Code): Libellus' AuthFrame (`components/auth/Frame.vue`)
// with Bookretreats' wordmark. A wall of cloth boards, tilted and running off the top left, the
// veil that lets the room close in below it with the lamp's glow behind the wordmark; then the
// wordmark — "Bookretreats" with the bow on its B (docs/brand, DESIGN.md §6: the bow's one place
// on this screen) and "with Nina" under it as text —, the screen's own form (default slot) and
// its way out at the foot (slot `footer`).
//
// Bookretreats keeps no list of covers for a screen nobody is signed in to — and a member's own
// books are hers — so the wall is the cloth alone: Libellus' six cloth colours with the hairline
// rule a bound cover has, which is what its placeholder cover shows while an image is on its way.
//
// The word is the brand's outlined SVG, inlined so it takes the theme's ink and the bow the
// theme's accent-soft (`assets/brand/wordmark.svg`); it is the screen's one h1, so a screen's
// own title is an h2 eyebrow.
import { de } from '~/copy/de'
import wordmark from '~/assets/brand/wordmark.svg?raw'

defineProps<{ screen: string }>()

// Five columns, four rows; the cloth runs in a fixed order so no colour stands beside itself.
const WALL = Array.from({ length: 20 }, (_, i) => ({ key: i, cloth: ((i * 2 + Math.floor(i / 5)) % 6) + 1 }))
</script>

<template>
  <main class="relative flex min-h-dvh flex-col overflow-hidden bg-surface">
    <div class="wall" aria-hidden="true">
      <span v-for="board in WALL" :key="board.key" class="board" :style="{ background: `var(--color-cloth${board.cloth})` }">
        <span class="rule" />
      </span>
    </div>
    <div class="veil" aria-hidden="true" />

    <div class="safe-x bar-top relative flex flex-1 flex-col pb-xl">
      <div class="mx-auto flex w-full max-w-(--size-max-content) flex-1 flex-col px-screen">
        <div class="lead" />
        <h1 class="flex flex-col items-center gap-ms text-center" :data-testid="`${screen}.wordmark`">
          <!-- v-html: the app's own asset (no member input), inline so it takes the theme's colours. -->
          <span role="img" :aria-label="de.app.name" class="wordmark text-ink" v-html="wordmark" />
          <span class="text-body font-normal text-ink-muted">{{ de.app.tagline }}</span>
        </h1>

        <div class="mt-xxl flex flex-col gap-md">
          <slot />
        </div>

        <div class="tail" />
        <div class="pt-lg text-center text-subhead text-balance text-ink-faint">
          <slot name="footer" />
        </div>
      </div>
    </div>
  </main>
</template>

<style scoped>
/* The wall: card-sized covers, tilted, half dimmed, running off the top left (on a wide screen,
   centred over the column). */
.wall {
  position: absolute;
  top: calc(-1 * var(--spacing-xl));
  left: max(calc(-1 * var(--size-cover-lg)), calc(50% - 3.25 * var(--size-cover-lg)));
  display: grid;
  grid-template-columns: repeat(5, var(--size-cover-lg));
  gap: var(--spacing-inset);
  /* Libellus' wall carries real covers at half strength; cloth alone needs a little more of
     itself to read as a bound book rather than a tile. */
  opacity: 0.62;
  transform: rotate(-9deg);
  transform-origin: 0 0;
}

.board {
  position: relative;
  aspect-ratio: 2 / 3;
  border-radius: var(--radius-cover);
  box-shadow: var(--shadow-cover);
}

/* The thin rule a bound cover carries inside its edge. */
.rule {
  position: absolute;
  inset: var(--spacing-xs);
  border: var(--stroke-hairline) solid color-mix(in srgb, var(--color-cloth-ink) 30%, transparent);
  border-radius: 1px;
}

/* The lamp's glow behind the wordmark, and the room closing in below it. */
.veil {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(60% 34% at 50% 34%, var(--color-lamp-glow), transparent 70%),
    linear-gradient(
      to bottom,
      color-mix(in srgb, var(--color-surface) 72%, transparent) 0%,
      color-mix(in srgb, var(--color-surface) 25%, transparent) 11%,
      color-mix(in srgb, var(--color-surface) 75%, transparent) 26%,
      color-mix(in srgb, var(--color-surface) 94%, transparent) 38%,
      var(--color-surface) 48%
    );
}

/* The word at the height of a large spacing step, or narrower if the screen is too narrow. */
.wordmark {
  display: block;
  width: min(calc(var(--spacing-xxl) * 1165 / 205), 100%);
}
.wordmark :deep(svg) {
  display: block;
  width: 100%;
  height: auto;
}

/* The wordmark sits about two fifths down a phone screen, under the wall; the form follows it
   and the footer goes to the bottom. On a short screen (or with the keyboard up) the spacers
   give way first. */
.lead {
  flex: 6 1 0;
  min-height: var(--spacing-xxl);
}

.tail {
  flex: 3 1 0;
  min-height: var(--spacing-lg);
}
</style>
