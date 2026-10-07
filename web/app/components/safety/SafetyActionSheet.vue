<script setup lang="ts">
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { safety as copy } from '~/copy/safety'

// The action sheet of the "⋯" (prototype "Melden und blockieren", docs/DESIGN.md
// §6/§7): two white cards at the bottom of the screen with a margin around
// them. The first holds the one line that says what blocking does and the two
// actions in `error`; the second is "Abbrechen" alone. "Blockieren" turns the
// first card into the question ("Wenn du … blockierst, …") with "Abbrechen" and
// the confirming "Blockieren" next to each other, so a block is never one tap.
// "Melden" hands over to the report sheet. Esc and a tap on the dim cancel.
const props = defineProps<{
  open: boolean
  step: 'menu' | 'confirm'
  name: string
  /** The sentence of a refused block, under the question. */
  error: string | null
}>()
const emit = defineEmits<{ cancel: []; block: []; report: []; confirm: [] }>()

const confirming = computed(() => props.step === 'confirm')
</script>

<template>
  <DialogRoot :open="open" @update:open="(next: boolean) => !next && emit('cancel')">
    <DialogPortal>
      <DialogOverlay class="safety-overlay fixed inset-0 z-60 bg-ink/35" />
      <DialogContent
        class="safety-sheet fixed inset-x-0 bottom-0 z-70 mx-auto flex max-w-(--size-max-content) flex-col gap-sm px-sm outline-none"
        :data-step="step"
        data-testid="safety.sheet"
      >
        <div class="overflow-hidden rounded-xl bg-surface-lowest shadow-chrome">
          <!-- The menu -->
          <template v-if="!confirming">
            <DialogTitle class="sr-only">{{ copy.menu.title(name) }}</DialogTitle>
            <DialogDescription class="px-md pt-md pb-sm text-center text-caption text-ink-muted" data-testid="safety.explain">
              {{ copy.menu.explain }}
            </DialogDescription>
            <div class="h-px bg-outline/50" />
            <button
              type="button"
              class="flex h-(--size-row-min) w-full items-center justify-center text-body font-medium text-error focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
              data-testid="safety.block"
              @click="emit('block')"
            >
              {{ copy.menu.block }}
            </button>
            <div class="h-px bg-outline/50" />
            <button
              type="button"
              class="flex h-(--size-row-min) w-full items-center justify-center text-body font-medium text-error focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
              data-testid="safety.report"
              @click="emit('report')"
            >
              {{ copy.menu.report }}
            </button>
          </template>

          <!-- The question -->
          <div v-else class="flex flex-col gap-md px-md py-md" data-testid="safety.confirm">
            <DialogTitle class="text-center font-serif text-heading font-medium text-ink italic">
              {{ copy.confirm.title(name) }}
            </DialogTitle>
            <DialogDescription class="text-center text-body text-ink-muted" data-testid="safety.confirmText">
              {{ copy.confirm.text(name) }}
            </DialogDescription>
            <ErrorBanner v-if="error" data-testid="safety.error">{{ error }}</ErrorBanner>
            <div class="flex items-center gap-sm">
              <AppButton tone="secondary" :block="false" class="flex-1" data-testid="safety.confirmCancel" @click="emit('cancel')">
                {{ copy.confirm.cancel }}
              </AppButton>
              <AppButton tone="destructive" :block="false" class="flex-1" data-testid="safety.confirmBlock" @click="emit('confirm')">
                {{ copy.confirm.confirm }}
              </AppButton>
            </div>
          </div>
        </div>

        <div v-if="!confirming" class="overflow-hidden rounded-xl bg-surface-lowest shadow-chrome">
          <button
            type="button"
            class="flex h-(--size-row-min) w-full items-center justify-center text-body font-semibold text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            data-testid="safety.cancel"
            @click="emit('cancel')"
          >
            {{ copy.menu.cancel }}
          </button>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style>
/* The home indicator's room under the last card. */
.safety-sheet {
  padding-bottom: calc(env(safe-area-inset-bottom) + var(--spacing-sm));
}

/* docs/MOTION.md, Sheet: the cards rise from below the screen edge over `sheet` on the
   `sheet` curve, the scrim fades in alongside; they leave over `sheetExit` on the
   `exit` curve. Animations, not transitions: the dialog stays in the page until
   they end. With Reduce Motion the global rule makes them 1 ms. */
.safety-sheet[data-state='open'] {
  animation: safety-rise var(--duration-sheet) var(--ease-sheet);
}
.safety-sheet[data-state='closed'] {
  animation: safety-leave var(--duration-sheet-exit) var(--ease-exit) forwards;
}
.safety-overlay[data-state='open'] {
  animation: safety-scrim-in var(--duration-sheet) var(--ease-standard);
}
.safety-overlay[data-state='closed'] {
  animation: safety-scrim-out var(--duration-sheet-exit) var(--ease-exit) forwards;
}
@keyframes safety-rise {
  from {
    transform: translate3d(0, 100%, 0);
  }
}
@keyframes safety-leave {
  to {
    transform: translate3d(0, 100%, 0);
  }
}
@keyframes safety-scrim-in {
  from {
    opacity: 0;
  }
}
@keyframes safety-scrim-out {
  to {
    opacity: 0;
  }
}
</style>
