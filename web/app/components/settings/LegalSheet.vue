<script setup lang="ts">
import { settings } from '~/copy/settings'
import { LEGAL_DOCUMENTS, type LegalSlug } from '~/content/legal'

// A legal text over the screen that links to it (the sign-up's privacy check,
// #22): the same document `/rechtliches/<slug>` shows, in the layer's sheet
// (layout C, docs/design-sketches/sicherheit), so what she typed into the form is
// still there when she closes it. Grabber, the page's short title, "Fertig" at the
// right (no Cancel: there is nothing to cancel), the text scrolling under it;
// a swipe down, the scrim, Escape and the system Back close it too.
const props = defineProps<{ slug: LegalSlug }>()
const open = defineModel<boolean>('open', { required: true })

const legal = computed(() => LEGAL_DOCUMENTS[props.slug])
</script>

<template>
  <UiSheet
    v-model:open="open"
    :title="legal.title"
    :action="settings.legalPage.done"
    :cancel="false"
    testid="legal.sheet"
    @action="open = false"
  >
    <div class="legal-sheet-body">
      <SettingsLegalDocument :document="legal" in-sheet />
    </div>
  </UiSheet>
</template>

<style scoped>
/* Almost the whole screen while it is open, whatever the text's length. */
.legal-sheet-body {
  min-height: calc(100dvh - var(--safe-area-top) - var(--spacing-xxxl) - var(--size-touch) - var(--spacing-xl));
}
</style>
