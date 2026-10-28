<script setup lang="ts">
import { buddyRead } from '~/copy/buddyRead'
import { settings } from '~/copy/settings'

// The drawing for `art: buddy-read` (the note item says „… Kapitel, die du noch nicht erreicht hast, bleiben
// verborgen …“). The chapter list of a buddy read as its screen draws it: a row per chapter, its number in the
// mono column, its title, and her marker (the accent dot) on the last chapter she has read. What she has not
// reached is veiled: the title blurred, „verborgen“ beside it. In the turn of the loop she moves her marker one
// chapter on: the dot steps down, and the veil of that chapter lifts. Under Reduce Motion it stands still
// after the move.
//
// A drawing, not the screen: an invented book and chapters (copy/settings.ts → `whatsNew.demo`), no store,
// nothing to tap (the panel is `inert`). „verborgen“ is the buddy read's own word (`copy/buddyRead.ts`).
const copy = settings.whatsNew.demo.buddyRead
</script>

<template>
  <div class="flex flex-col" inert>
    <h3 class="eyebrow flex min-h-(--size-touch) items-center">{{ copy.book }} · {{ buddyRead.marker.legend }}</h3>
    <ul class="flex flex-col">
      <li
        v-for="(chapter, index) in copy.chapters"
        :key="chapter"
        class="flex items-center gap-ms border-b border-hairline py-ms last:border-b-0"
        :class="index === 2 ? 'reaches' : ''"
      >
        <span class="figures w-6 shrink-0 text-meta text-ink-faint">{{ index + 1 }}</span>
        <span class="grid min-w-0 flex-1 text-body">
          <span class="col-start-1 row-start-1 truncate text-ink" :class="index > 2 && 'veiled'">{{ chapter }}</span>
          <span v-if="index === 2" class="col-start-1 row-start-1 truncate text-ink veil-then-open">{{ chapter }}</span>
        </span>
        <span v-if="index >= 2" class="text-meta text-ink-faint" :class="index === 2 ? 'tag' : ''">{{ buddyRead.row.veiled }}</span>
        <span v-if="index === 1" class="marker size-sm shrink-0 rounded-pill bg-accent" />
        <span v-if="index === 2" class="marker-next size-sm shrink-0 rounded-pill bg-accent" />
      </li>
    </ul>
  </div>
</template>

<style scoped>
.veiled {
  filter: blur(var(--spacing-xs));
  opacity: 0.6;
}
/* Row three: veiled at first (its blurred title is the plain one drawn under), then open once the marker has come. */
.reaches .veil-then-open {
  opacity: 0;
  animation: whats-new-read-open calc(var(--duration-wave) * 3) var(--ease-standard) infinite;
}
.reaches > span:nth-child(2) > span:first-child {
  filter: blur(var(--spacing-xs));
  animation: whats-new-read-veil calc(var(--duration-wave) * 3) var(--ease-standard) infinite;
}
.tag {
  animation: whats-new-read-tag calc(var(--duration-wave) * 3) var(--ease-standard) infinite;
}
.marker {
  animation: whats-new-read-from calc(var(--duration-wave) * 3) var(--ease-standard) infinite;
}
.marker-next {
  opacity: 0;
  animation: whats-new-read-to calc(var(--duration-wave) * 3) var(--ease-standard) infinite;
}

@keyframes whats-new-read-open {
  0%,
  36% {
    opacity: 0;
  }
  48%,
  92% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}
@keyframes whats-new-read-veil {
  0%,
  36% {
    opacity: 0.6;
  }
  48%,
  92% {
    opacity: 0;
  }
  100% {
    opacity: 0.6;
  }
}
@keyframes whats-new-read-tag {
  0%,
  36% {
    opacity: 1;
  }
  48%,
  92% {
    opacity: 0;
  }
  100% {
    opacity: 1;
  }
}
@keyframes whats-new-read-from {
  0%,
  30% {
    opacity: 1;
  }
  40%,
  92% {
    opacity: 0;
  }
  100% {
    opacity: 1;
  }
}
@keyframes whats-new-read-to {
  0%,
  30% {
    opacity: 0;
  }
  40%,
  92% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

/* Reduce Motion: the still is after the move — her marker on chapter three, its veil lifted. */
@media (prefers-reduced-motion: reduce) {
  .reaches .veil-then-open,
  .marker-next {
    opacity: 1;
  }
  .reaches > span:nth-child(2) > span:first-child,
  .tag,
  .marker {
    opacity: 0;
  }
}
</style>
