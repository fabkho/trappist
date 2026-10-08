<script setup lang="ts">
import { settings } from '~/copy/settings'

// Was ist neu (composables/useWhatsNew.ts): the German note of the release this build is — or
// the newest one there is — as a few bullets under its version and day. Opened once by itself
// after an update, and from Einstellungen. Fertig or any other way out of a sheet closes it;
// nothing in it writes.
const { release, date, open } = useWhatsNew()
const notes = computed(() => release.notes)
</script>

<template>
  <UiSheet
    v-model:open="open"
    :title="settings.whatsNew.title"
    :action="settings.whatsNew.done"
    :cancel="false"
    testid="whatsNew"
    @action="open = false"
  >
    <!-- Plain text with nothing to press: a scroll region a keyboard cannot reach is an axe
         `scrollable-region-focusable` violation, so the text is a Tab stop and the arrow keys scroll it. -->
    <div class="pb-lg" role="region" tabindex="0" :aria-label="settings.whatsNew.title" data-testid="whatsNew.notes">
      <template v-if="notes">
        <p class="figures px-xs text-caption text-ink-faint" data-testid="whatsNew.version">
          {{ settings.whatsNew.release(notes.version, date) }}
        </p>
        <ul class="mt-ml flex flex-col gap-ms px-xs">
          <li v-for="item in notes.items" :key="item" class="item relative pl-ml text-subhead text-ink" data-testid="whatsNew.item">
            {{ item }}
          </li>
        </ul>
      </template>
      <p v-else class="px-xs text-subhead text-ink-muted" data-testid="whatsNew.none">{{ settings.whatsNew.none }}</p>
    </div>
  </UiSheet>
</template>

<style scoped>
/* A small dot in the lamp colour, on the first line of the sentence. */
.item::before {
  position: absolute;
  top: calc(0.5lh - var(--spacing-xxs));
  left: var(--spacing-xs);
  width: calc(var(--spacing-xxs) * 2);
  height: calc(var(--spacing-xxs) * 2);
  content: '';
  background: var(--color-accent);
  border-radius: 50%;
}
</style>
