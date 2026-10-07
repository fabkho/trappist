<script setup lang="ts">
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'

// The question before something that cannot be taken back in one tap
// (Widerrufen, Beenden; prototype "Widerrufen", docs/DESIGN.md §6): one white
// card at the foot of the screen, the title in the serif, what it means, then
// "Abbrechen" and the confirming action in `error` side by side. Esc and a tap
// on the dim cancel. The same motion as the block question (`SafetyActionSheet`).
defineProps<{
  open: boolean
  title: string
  text: string
  confirm: string
  cancel: string
  busy?: boolean
  error?: string | null
  testid: string
}>()
const emit = defineEmits<{ cancel: []; confirm: [] }>()
</script>

<template>
  <DialogRoot :open="open" @update:open="(next: boolean) => !next && emit('cancel')">
    <DialogPortal>
      <DialogOverlay class="orga-confirm-overlay fixed inset-0 z-60 bg-ink/35" />
      <DialogContent
        class="orga-confirm fixed inset-x-0 bottom-0 z-70 mx-auto flex max-w-(--size-max-content) flex-col px-sm outline-none"
        :data-testid="testid"
      >
        <div class="flex flex-col gap-md rounded-xl bg-surface-lowest px-md py-md shadow-chrome">
          <DialogTitle class="text-center font-serif text-heading font-medium text-ink italic">{{ title }}</DialogTitle>
          <DialogDescription class="text-center text-body text-ink-muted">{{ text }}</DialogDescription>
          <ErrorBanner v-if="error" :data-testid="`${testid}.error`">{{ error }}</ErrorBanner>
          <div class="flex items-center gap-sm">
            <AppButton tone="secondary" :block="false" class="flex-1" :data-testid="`${testid}.cancel`" @click="emit('cancel')">
              {{ cancel }}
            </AppButton>
            <AppButton tone="destructive" :block="false" class="flex-1" :busy="busy" :data-testid="`${testid}.confirm`" @click="emit('confirm')">
              {{ confirm }}
            </AppButton>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style>
.orga-confirm {
  padding-bottom: calc(env(safe-area-inset-bottom) + var(--spacing-sm));
}
/* docs/MOTION.md, Sheet: the card rise from below the screen edge over `sheet` on the
   `sheet` curve, the scrim fades in alongside; they leave over `sheetExit` on the
   `exit` curve. Animations, not transitions: the dialog stays in the page until
   they end. With Reduce Motion the global rule makes them 1 ms. */
.orga-confirm[data-state='open'] {
  animation: orga-confirm-rise var(--duration-sheet) var(--ease-sheet);
}
.orga-confirm[data-state='closed'] {
  animation: orga-confirm-leave var(--duration-sheet-exit) var(--ease-exit) forwards;
}
.orga-confirm-overlay[data-state='open'] {
  animation: orga-confirm-scrim-in var(--duration-sheet) var(--ease-standard);
}
.orga-confirm-overlay[data-state='closed'] {
  animation: orga-confirm-scrim-out var(--duration-sheet-exit) var(--ease-exit) forwards;
}
@keyframes orga-confirm-rise {
  from {
    transform: translate3d(0, 100%, 0);
  }
}
@keyframes orga-confirm-leave {
  to {
    transform: translate3d(0, 100%, 0);
  }
}
@keyframes orga-confirm-scrim-in {
  from {
    opacity: 0;
  }
}
@keyframes orga-confirm-scrim-out {
  to {
    opacity: 0;
  }
}
</style>
