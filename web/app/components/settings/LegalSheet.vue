<script setup lang="ts">
import { DrawerContent, DrawerDescription, DrawerOverlay, DrawerPortal, DrawerRoot, DrawerTitle } from 'vaul-vue'
import { settings } from '~/copy/settings'
import { LEGAL_DOCUMENTS, type LegalSlug } from '~/content/legal'

// A legal text over the screen that links to it (the sign-up's privacy
// checkbox, #22): the same document `/rechtliches/<slug>` shows, in a large
// sheet, so what she typed into the form is still there when she closes it.
// Grabber, the text scrolling, "Schließen" in the fixed footer.
const props = defineProps<{ slug: LegalSlug }>()
const open = defineModel<boolean>('open', { required: true })

const legal = computed(() => LEGAL_DOCUMENTS[props.slug])
</script>

<template>
  <DrawerRoot v-model:open="open">
    <DrawerPortal>
      <DrawerOverlay class="fixed inset-0 z-40 bg-ink/35" />
      <DrawerContent
        class="legal-sheet fixed inset-x-0 bottom-0 z-50 mx-auto flex max-w-(--size-max-content) flex-col rounded-t-(--radius-sheet-large) bg-surface shadow-chrome outline-none"
        data-testid="legal.sheet"
        :data-slug="slug"
      >
        <div class="flex shrink-0 justify-center pt-sm pb-xs" aria-hidden="true">
          <span class="h-xs w-xl rounded-pill bg-outline" />
        </div>
        <DrawerTitle class="shrink-0 px-screen pb-sm text-center font-serif text-heading font-medium text-ink italic">
          {{ legal.title }}
        </DrawerTitle>
        <DrawerDescription class="sr-only">{{ legal.draft ? settings.legalPage.draft : legal.title }}</DrawerDescription>
        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-screen pb-lg" data-vaul-no-drag>
          <SettingsLegalDocument :document="legal" />
        </div>
        <footer class="legal-sheet-footer shrink-0 border-t-(length:--stroke-hairline) border-outline/60 px-screen pt-sm">
          <AppButton tone="secondary" data-testid="legal.sheetClose" @click="open = false">
            {{ settings.legalPage.close }}
          </AppButton>
        </footer>
      </DrawerContent>
    </DrawerPortal>
  </DrawerRoot>
</template>

<style>
/* Almost the whole screen: the notch stays visible above it. */
.legal-sheet {
  height: calc(100dvh - env(safe-area-inset-top) - var(--spacing-xl));
}
.legal-sheet-footer {
  padding-bottom: calc(env(safe-area-inset-bottom) + var(--spacing-sm));
}
</style>
