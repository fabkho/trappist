<script setup lang="ts">
import OIcon from '../../kit/OIcon.vue'
import OAvatar from '../../kit/OAvatar.vue'
import { ORGA_CHAT } from './-local'
import { BIRTHDAY_TODAY } from '../../-data'

/**
 * What "Gratulieren" opens: the chat with Clara, written as Orga. The real
 * chat (`pages/inbox/[id].vue`) is a pushed full screen without the tab bar —
 * the head, the thread, the composer — drawn here statically, with the wish
 * already in the field. The same in all three variants.
 */
const clara = BIRTHDAY_TODAY[0]!
</script>

<template>
  <div class="absolute inset-0 flex flex-col bg-surface">
    <!-- Head: back, her face and her name. -->
    <header
      class="shrink-0 border-b-(length:--stroke-hairline) border-outline/60 bg-surface pr-md pl-xs"
      style="padding-top: var(--o-safe-top)"
    >
      <div class="mx-auto flex max-w-(--size-max-content) items-center gap-xs">
        <span class="flex size-(--size-touch) shrink-0 items-center justify-center text-ink"><OIcon name="chevronLeft" /></span>
        <span class="flex min-h-(--size-touch) min-w-0 items-center gap-sm py-xs pr-sm">
          <OAvatar :member="clara" size="sm" />
          <span class="min-w-0">
            <span class="block truncate font-serif text-heading leading-tight font-medium text-ink italic">{{ clara.name }}</span>
            <span class="block text-caption text-ink-muted">{{ ORGA_CHAT.as }}</span>
          </span>
        </span>
        <span class="ml-auto flex size-(--size-touch) shrink-0 items-center justify-center text-ink-faint"><OIcon name="more" /></span>
      </div>
    </header>

    <!-- The thread: still empty, with the one line that says who she will see. -->
    <div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-sm px-lg text-center">
      <span class="flex size-xxl items-center justify-center rounded-pill bg-accent-soft text-accent"><OIcon name="cake" size="lg" /></span>
      <p class="mt-xs font-serif text-heading font-medium text-ink italic">Noch keine Nachricht</p>
      <p class="max-w-[300px] text-caption text-ink-faint text-balance">{{ ORGA_CHAT.hint }}</p>
    </div>

    <!-- The composer, with the wish written. -->
    <footer
      class="shrink-0 border-t-(length:--stroke-hairline) border-outline/60 bg-surface px-md pt-sm"
      style="padding-bottom: calc(var(--o-safe-bottom) + var(--spacing-sm))"
    >
      <div class="mx-auto flex max-w-(--size-max-content) items-end gap-sm">
        <p
          class="min-h-(--size-touch) flex-1 rounded-bubble border-(length:--stroke-hairline) border-accent bg-surface-lowest px-md py-sm text-body text-ink"
        >
          {{ ORGA_CHAT.wish }}
        </p>
        <span class="flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill bg-accent text-on-accent">
          <OIcon name="send" size="sm" />
        </span>
      </div>
    </footer>
  </div>
</template>
