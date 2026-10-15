<script setup lang="ts">
import { settings } from '~/copy/settings'

// The drawing for `art: two-places` (a second place in the profile; the note item says „Zwei Orte im Profil“).
// A small map as the Karte draws it (`components/map/MapPin.vue`: a face with a `surfaceRaised` ring, land in the
// room's colour, water and roads from the map's own tokens `map-water`, `map-road`), and in the turn of the loop:
//
//   1. one member's face stands at her first place, then at her second — each pin drops in as the
//      map's pins do, and a dotted line is drawn from one to the other: it is one member, two places,
//   2. another member's pin comes in beside the second place and lights up in the accent: for a suggestion it
//      is the nearer of her two places that counts.
//
// A drawing, not the screen: invented members, two cities as names of places only (copy/settings.ts →
// `whatsNew.demo`), no map engine, no data, nothing to tap (the panel is `inert`). The pins sit by percent of the
// map's box and the line by the same numbers in the SVG's own units (`PLACES`), so they agree at any width.
const copy = settings.whatsNew.demo.twoPlaces

/** Where things stand on the map, in the 300 × 170 units of its drawing; the pins use the same as percent. */
const W = 300
const H = 170
const PLACES = {
  first: { x: 92, y: 52 },
  second: { x: 222, y: 98 },
  near: { x: 150, y: 112 },
}
const at = (p: { x: number; y: number }) => ({ left: `${(p.x / W) * 100}%`, top: `${(p.y / H) * 100}%` })
const line = `M${PLACES.first.x} ${PLACES.first.y} L${PLACES.second.x} ${PLACES.second.y}`
const maskId = useId()
</script>

<template>
  <div class="relative aspect-300/170 overflow-hidden rounded-md bg-surface-raised edge-faint" inert>
    <!-- The land: the room's colour; the water and the roads are the map's own tokens. -->
    <svg :viewBox="`0 0 ${W} ${H}`" class="absolute inset-0 size-full" fill="none" aria-hidden="true">
      <path d="M-4 128 C 40 112, 70 150, 118 138 S 190 150, 230 176 L 230 176 L -4 176 Z" fill="currentColor" class="text-map-water" />
      <path d="M262 -4 C 252 30, 280 58, 262 96 S 276 150, 304 164 L 304 -4 Z" fill="currentColor" class="text-map-water" />
      <g stroke="currentColor" stroke-linecap="round" fill="none">
        <path d="M-4 70 C 60 78, 110 46, 170 62 S 250 54, 304 44" class="text-map-road-major" stroke-width="5" />
        <path d="M44 -4 C 60 40, 86 90, 80 176" class="text-map-road" stroke-width="3" />
        <path d="M120 176 C 140 130, 176 100, 190 -4" class="text-map-road" stroke-width="3" />
      </g>

      <!-- The line between her two places: dots, drawn from the first to the second (the mask is the stroke that grows). -->
      <mask :id="maskId" maskUnits="userSpaceOnUse" x="0" y="0" :width="W" :height="H">
        <path :d="line" class="drawn" stroke="white" stroke-width="6" stroke-linecap="round" pathLength="100" />
      </mask>
      <path
        :d="line"
        :mask="`url(#${maskId})`"
        class="dots text-ink-muted"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-dasharray="0.1 6"
      />
    </svg>

    <!-- Her two pins, and the other member's one near the second. The pin is the Karte's: a face in a raised ring. -->
    <div class="pin first absolute" :style="at(PLACES.first)">
      <span class="block rounded-pill ring-2 ring-surface-raised"><UiAvatar :initials="copy.member.initials" size="md" solid /></span>
      <span class="city figures">{{ copy.first }}</span>
    </div>
    <div class="pin second absolute" :style="at(PLACES.second)">
      <span class="block rounded-pill ring-2 ring-surface-raised"><UiAvatar :initials="copy.member.initials" size="md" solid /></span>
      <span class="city figures">{{ copy.second }}</span>
    </div>
    <div class="pin near absolute" :style="at(PLACES.near)">
      <span class="block rounded-pill ring-2 ring-surface-raised"><UiAvatar :initials="copy.near.initials" size="md" solid /></span>
      <!-- Lit: the accent ring over the raised one, and the same ring going out once. -->
      <span class="lit absolute inset-0 rounded-pill ring-2 ring-accent" />
      <span class="pulse absolute inset-0 rounded-pill ring-2 ring-accent" />
      <span class="city figures">{{ copy.near.city }}</span>
    </div>
  </div>
</template>

<style scoped>
/* A pin is centred on its place; its city stands under it, small, on a raised plate. */
.pin {
  translate: -50% -50%;
}
.city {
  position: absolute;
  top: calc(100% + var(--spacing-xs));
  left: 50%;
  translate: -50% 0;
  padding: 0 var(--spacing-xs);
  border-radius: var(--radius-pill);
  background: var(--color-surface-raised);
  color: var(--color-ink-muted);
  font-size: var(--text-meta);
  line-height: var(--text-meta--line-height);
  white-space: nowrap;
  box-shadow: 0 0 0 var(--stroke-hairline) var(--color-hairline);
}

/* One turn of the loop is one story: her first pin drops, her second drops, the line is drawn between them,
   the other member's pin drops beside the second and lights up, it holds, and it lets go for the next turn.
   Three turns of the app's own loop token (`wave`); the pins drop on `gentle` as the map's do. It stops dead
   under Reduce Motion (ui.css), where the still below shows the end — both pins, the line, hers lit. */
.first,
.second,
.near,
.drawn,
.pulse,
.lit {
  animation-duration: calc(var(--duration-wave) * 3);
  animation-timing-function: var(--ease-gentle);
  animation-iteration-count: infinite;
}
.first {
  animation-name: whats-new-places-first;
}
.second {
  animation-name: whats-new-places-second;
}
.near {
  animation-name: whats-new-places-near;
}
.drawn {
  stroke-dasharray: 100;
  stroke-dashoffset: 100;
  animation-name: whats-new-places-line;
  animation-timing-function: var(--ease-wave);
}
/* The pulse: a ring that goes out from the pin once; the lit ring stays. */
.pulse {
  opacity: 0;
  animation-name: whats-new-places-pulse;
}
.lit {
  opacity: 0;
  animation-name: whats-new-places-lit;
  animation-timing-function: var(--ease-wave);
}

@keyframes whats-new-places-first {
  0% {
    opacity: 0;
    translate: -50% calc(-50% - var(--spacing-md));
  }
  8%,
  92% {
    opacity: 1;
    translate: -50% -50%;
  }
  100% {
    opacity: 0;
    translate: -50% -50%;
  }
}
@keyframes whats-new-places-second {
  0%,
  14% {
    opacity: 0;
    translate: -50% calc(-50% - var(--spacing-md));
  }
  22%,
  92% {
    opacity: 1;
    translate: -50% -50%;
  }
  100% {
    opacity: 0;
    translate: -50% -50%;
  }
}
@keyframes whats-new-places-near {
  0%,
  46% {
    opacity: 0;
    translate: -50% calc(-50% - var(--spacing-md));
  }
  54%,
  92% {
    opacity: 1;
    translate: -50% -50%;
  }
  100% {
    opacity: 0;
    translate: -50% -50%;
  }
}
@keyframes whats-new-places-line {
  0%,
  26% {
    stroke-dashoffset: 100;
  }
  42%,
  100% {
    stroke-dashoffset: 0;
  }
}
@keyframes whats-new-places-pulse {
  0%,
  62% {
    opacity: 0;
    scale: 1;
  }
  66% {
    opacity: 1;
    scale: 1;
  }
  78% {
    opacity: 0;
    scale: 1.5;
  }
  100% {
    opacity: 0;
    scale: 1.5;
  }
}
@keyframes whats-new-places-lit {
  0%,
  62% {
    opacity: 0;
  }
  68%,
  100% {
    opacity: 1;
  }
}

/* Reduce Motion: nothing travels, so the still is the end — both of her places joined, the other pin lit. */
@media (prefers-reduced-motion: reduce) {
  .drawn {
    stroke-dashoffset: 0;
  }
  .pulse {
    opacity: 0;
  }
  .lit {
    opacity: 1;
  }
}
</style>
