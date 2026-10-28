<script setup lang="ts">
import { settings } from '~/copy/settings'

// The drawing for `art: group-chat` (the note item says „Neu: Gruppenchats mit bis zu 30 Leuten …“). A group
// conversation as the chat draws it: the others' bubbles each with the name over it (a group has several
// voices), her own on the right in ink. In the turn of the loop the last message comes in from below: it
// fades up into place. Under Reduce Motion it stands still with all three messages in.
//
// A drawing, not the screen: invented members and lines (copy/settings.ts → `whatsNew.demo`), no store,
// nothing to tap (the panel is `inert`).
const copy = settings.whatsNew.demo.groupChat
</script>

<template>
  <div class="flex flex-col gap-sm" inert>
    <div class="flex items-center gap-sm">
      <span class="flex -space-x-2">
        <UiAvatar v-for="m in copy.members" :key="m.initials" :initials="m.initials" size="sm" />
      </span>
      <span class="flex min-w-0 flex-col">
        <span class="truncate text-body font-medium text-ink">{{ copy.name }}</span>
        <span class="text-meta text-ink-faint">{{ copy.count }}</span>
      </span>
    </div>
    <div class="flex flex-col gap-xs">
      <div
        v-for="(line, index) in copy.lines"
        :key="line.text"
        class="flex max-w-4/5 flex-col gap-xxs"
        :class="[line.hers && 'self-end', index === copy.lines.length - 1 && 'line-in']"
      >
        <span v-if="!line.hers" class="text-footnote text-ink-faint">{{ line.name }}</span>
        <p
          class="rounded-lg p-sm text-caption edge-faint"
          :class="line.hers ? 'rounded-br-tail bg-ink text-on-ink' : 'rounded-bl-tail bg-surface-raised text-ink shadow-raised'"
        >
          {{ line.text }}
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* The newest message of the others comes up from below once per turn (three turns of `wave`) and holds. */
.line-in {
  animation: whats-new-group-in calc(var(--duration-wave) * 3) var(--ease-standard) infinite;
}
@keyframes whats-new-group-in {
  0%,
  20% {
    opacity: 0;
    translate: 0 var(--spacing-sm);
  }
  32%,
  92% {
    opacity: 1;
    translate: 0 0;
  }
  100% {
    opacity: 0;
    translate: 0 var(--spacing-sm);
  }
}
@media (prefers-reduced-motion: reduce) {
  .line-in {
    opacity: 1;
    translate: 0 0;
  }
}
</style>
