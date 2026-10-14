<script setup lang="ts">
import { settings } from '~/copy/settings'

// Was ist neu (composables/useWhatsNew.ts): the German note of the release this build is — or
// the newest one there is — under its version and day. Opened once by itself
// after an update, and from Einstellungen. Fertig or any other way out of a sheet closes it;
// nothing in it writes.
//
// A note is a bullet list, and stays one: every item shows its sentence, with the small accent dot in
// front, exactly as it always did. A note whose bullets carry `title:` / `art:` under them
// (the richer form, r10-whats-new-rich, docs/plans/whats-new-rich.md) shows more per item — a serif
// heading, a drawing of the feature in an inset panel, and for the one drawing that can be tried the
// button that tries it. A note without those lines renders byte for byte as before, and an item that
// asks for a drawing this build does not have is simply its sentence.
const { release, date, open } = useWhatsNew()
const notes = computed(() => release.notes)

/** The note's items as they are drawn: every bullet, with whatever its own lines add ('' for a plain one). */
const items = computed(() =>
  (notes.value?.items ?? []).map((text, index) => {
    const block = notes.value?.blocks?.[index]
    return { text, title: block?.title ?? '', art: block?.art ?? '' }
  }),
)

/** Whether any item carries more than its sentence: the list then breathes (a drawing needs the room). */
const rich = computed(() => Boolean(notes.value?.blocks))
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
         `scrollable-region-focusable` violation, so the text is a Tab stop and the arrow keys scroll it.
         A drawing that can be tried brings its own button, which is a Tab stop of its own. -->
    <div class="pb-lg" role="region" tabindex="0" :aria-label="settings.whatsNew.title" data-testid="whatsNew.notes">
      <template v-if="notes">
        <p class="figures px-xs text-caption text-ink-faint" data-testid="whatsNew.version">
          {{ settings.whatsNew.release(notes.version, date) }}
        </p>
        <ul class="mt-ml flex flex-col px-xs" :class="rich ? 'gap-lg' : 'gap-ms'">
          <li v-for="item in items" :key="item.text" class="item relative pl-ml text-subhead text-ink" data-testid="whatsNew.item">
            <h3 v-if="item.title" class="font-serif text-callout text-ink" data-testid="whatsNew.title">{{ item.title }}</h3>
            <WhatsNewArt v-if="item.art" class="mt-sm" :art="item.art" />
            <p class="break-words" :class="(item.title || item.art) && 'mt-sm'">{{ item.text }}</p>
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
