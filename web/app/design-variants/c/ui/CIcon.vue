<script lang="ts">
/**
 * Libellus' icon set (libellus `components/ui/Icon.vue`), ported for layout C: a 24-unit grid,
 * hairline round strokes, `currentColor`, decorative (the control around it carries the label).
 * `bold` is the active tab's weight. The few Bookretreats needs that Libellus has no twin for
 * (map, people, chat, gear, person, shield, sparkle) are drawn on the same grid.
 */
export type CIconName =
  | 'home'
  | 'map'
  | 'people'
  | 'chat'
  | 'orga'
  | 'person'
  | 'gear'
  | 'search'
  | 'back'
  | 'plus'
  | 'more'
  | 'close'
  | 'check'
  | 'chevron'
  | 'down'
  | 'calendar'
  | 'lock'
  | 'mail'
  | 'pencil'
  | 'flag'
  | 'arrow'
  | 'send'
  | 'signOut'
  | 'trash'
  | 'eyeOff'
  | 'offline'
</script>

<script setup lang="ts">
withDefaults(defineProps<{ name: CIconName; size?: number; bold?: boolean }>(), { size: 22, bold: false })
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class="shrink-0"
    :style="{ strokeWidth: bold ? 'var(--stroke-icon-bold)' : 'var(--stroke-icon)' }"
  >
    <template v-if="name === 'home'">
      <path d="M4.5 10.2 12 4l7.5 6.2V19a1 1 0 0 1-1 1h-4v-5.5h-5V20h-4a1 1 0 0 1-1-1z" />
    </template>
    <!-- The map: a folded paper map with its creases, and the pin of a place on it. -->
    <template v-else-if="name === 'map'">
      <path d="M9 4.5 4 6.3v13.2l5-1.8 6 1.8 5-1.8V4.3l-5 1.8z" />
      <path d="M9 4.5v13.2M15 6.3v13.2" />
    </template>
    <!-- Friends: two faces, the nearer one whole. -->
    <template v-else-if="name === 'people'">
      <circle cx="9.3" cy="8.8" r="3.3" />
      <path d="M3.8 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
      <path d="M15.4 6.1a3.3 3.3 0 0 1 .3 6.4M17 14.9c2.1.5 3.5 2.3 3.5 4.6" />
    </template>
    <!-- A conversation: a speech bubble with two lines. -->
    <template v-else-if="name === 'chat'">
      <path d="M4.5 7.5A2.5 2.5 0 0 1 7 5h10a2.5 2.5 0 0 1 2.5 2.5v6A2.5 2.5 0 0 1 17 16H10l-4 3.5V16H7a2.5 2.5 0 0 1-2.5-2.5z" />
      <path d="M8.5 9h7M8.5 12h4.5" />
    </template>
    <!-- Orga: a key, the Orga's own mark in Bookretreats. -->
    <template v-else-if="name === 'orga'">
      <circle cx="8.5" cy="9.5" r="4" />
      <path d="m11.4 12.4 7 7M16.2 17.2l1.6-1.6M14 15l1.6-1.6" />
    </template>
    <template v-else-if="name === 'person'">
      <circle cx="12" cy="8.5" r="3.6" />
      <path d="M5 20c0-3.5 3-6 7-6s7 2.5 7 6" />
    </template>
    <template v-else-if="name === 'gear'">
      <circle cx="12" cy="12" r="3.1" />
      <path
        d="M12 3.6l1.2 2 2.3-.3.6 2.2 2.1 1-.8 2.2.8 2.2-2.1 1-.6 2.2-2.3-.3-1.2 2-1.2-2-2.3.3-.6-2.2-2.1-1 .8-2.2-.8-2.2 2.1-1 .6-2.2 2.3.3z"
      />
    </template>
    <template v-else-if="name === 'search'"><circle cx="10.8" cy="10.8" r="6.3" /><path d="m15.5 15.5 4.5 4.5" /></template>
    <template v-else-if="name === 'back'"><path d="M14.5 5.5 8 12l6.5 6.5" /></template>
    <template v-else-if="name === 'plus'"><path d="M12 5.5v13M5.5 12h13" /></template>
    <template v-else-if="name === 'more'">
      <circle cx="5.5" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="18.5" cy="12" r="1.1" fill="currentColor" stroke="none" />
    </template>
    <template v-else-if="name === 'close'"><path d="m7 7 10 10M17 7 7 17" /></template>
    <template v-else-if="name === 'check'"><path d="m5.5 12.5 4 4L18.5 7.5" /></template>
    <template v-else-if="name === 'chevron'"><path d="m9.5 6 6 6-6 6" /></template>
    <template v-else-if="name === 'down'"><path d="m7 10 5 5 5-5" /></template>
    <template v-else-if="name === 'calendar'">
      <rect x="4.5" y="5.5" width="15" height="14" rx="2" /><path d="M4.5 10h15M9 3.5v4M15 3.5v4" />
    </template>
    <template v-else-if="name === 'lock'">
      <rect x="5.5" y="10.5" width="13" height="9.5" rx="2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </template>
    <template v-else-if="name === 'mail'">
      <rect x="3.5" y="6" width="17" height="12.5" rx="2" /><path d="m4.5 7.5 7.5 6 7.5-6" />
    </template>
    <template v-else-if="name === 'pencil'"><path d="M15 5.5 18.5 9 9 18.5H5.5V15z" /></template>
    <template v-else-if="name === 'flag'"><path d="M6 20.5V4.5M6 5h11l-2.5 4 2.5 4H6" /></template>
    <template v-else-if="name === 'arrow'"><path d="M5 12h14M13.5 6.5 19 12l-5.5 5.5" /></template>
    <!-- Send: a paper plane, for the chat's composer. -->
    <template v-else-if="name === 'send'"><path d="M20 4 4 10.6l6.4 2.6L13 19.6z" /><path d="m10.4 13.2 3.2-3.2" /></template>
    <template v-else-if="name === 'signOut'">
      <path d="M13.5 4.5h-7a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h7" /><path d="M10.5 12h9m-3-3 3 3-3 3" />
    </template>
    <template v-else-if="name === 'trash'">
      <path d="M5 7h14M9.5 7V5.2a.7.7 0 0 1 .7-.7h3.6a.7.7 0 0 1 .7.7V7" />
      <path d="M6.8 7l.7 11.3a1.2 1.2 0 0 0 1.2 1.2h6.6a1.2 1.2 0 0 0 1.2-1.2L17.2 7M10 10.5v5.5M14 10.5v5.5" />
    </template>
    <template v-else-if="name === 'eyeOff'">
      <path d="M4 12.5s3.2-5 8-5c1 0 2 .2 2.8.6M20 12.5s-3.2 5-8 5c-1.4 0-2.6-.4-3.6-1" />
      <path d="m4.5 4.5 15 15" />
    </template>
    <template v-else-if="name === 'offline'">
      <path d="M7 18h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 6.8 10.03 4 4 0 0 0 7 18z" /><path d="m4.5 4.5 15 15" />
    </template>
  </svg>
</template>
