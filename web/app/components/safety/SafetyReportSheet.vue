<script setup lang="ts">
import { DrawerContent, DrawerDescription, DrawerOverlay, DrawerPortal, DrawerRoot, DrawerTitle } from 'vaul-vue'
import { safety as copy } from '~/copy/safety'
import { REASONS, REPORT_NOTE_MAX, useSafetyStore } from '~/stores/safety'

// The report sheet (#20): why (the database's five reasons as chips, one
// chosen), an optional note to the organizer with a counter, "Melden". Then,
// in the same sheet, a calm thank-you and the offer "Auch blockieren?" — the
// block's own question is the sentence under it, so "Blockieren" here is
// confirmed already. Nothing in it tells the reported member anything.
const props = defineProps<{ open: boolean; step: 'report' | 'thanks' }>()
const emit = defineEmits<{ cancel: []; block: [] }>()

const store = useSafetyStore()
const name = computed(() => store.target?.name ?? '')
const thanks = computed(() => props.step === 'thanks')

const note = computed({
  get: () => store.note,
  set: (value: string) => store.setNote(value),
})

async function submit() {
  await store.sendReport()
}
</script>

<template>
  <DrawerRoot :open="open" @update:open="(next: boolean) => !next && emit('cancel')">
    <DrawerPortal>
      <DrawerOverlay class="fixed inset-0 z-60 bg-scrim" />
      <DrawerContent
        class="safety-report fixed inset-x-0 bottom-0 z-70 mx-auto flex max-w-(--size-max-content) flex-col rounded-t-sheet bg-surface-sheet shadow-sheet outline-none"
        :data-step="step"
        data-testid="safety.reportSheet"
      >
        <div class="flex shrink-0 justify-center pt-sm pb-xs" aria-hidden="true">
          <span class="h-(--size-grabber-height) w-(--size-grabber) rounded-pill bg-ink-ghost" />
        </div>

        <!-- Thanks, and the offer -->
        <div v-if="thanks" class="flex min-h-0 flex-col gap-md overflow-y-auto px-screen pt-sm pb-md" data-testid="safety.thanks">
          <DrawerTitle class="book-title text-headline text-ink">{{ copy.thanks.title }}</DrawerTitle>
          <DrawerDescription class="text-body text-ink-muted">{{ copy.thanks.text }}</DrawerDescription>

          <section class="flex flex-col gap-sm rounded-lg bg-surface-raised p-inset shadow-raised edge-faint" aria-labelledby="safety-offer-title">
            <h3 id="safety-offer-title" class="text-body font-medium text-ink">{{ copy.thanks.offerTitle }}</h3>
            <p class="text-subhead text-ink-muted" data-testid="safety.offerText">{{ copy.thanks.offerText(name) }}</p>
            <ErrorBanner v-if="store.error" data-testid="safety.error">{{ store.error }}</ErrorBanner>
            <UiButton tone="danger" block data-testid="safety.offerBlock" @click="emit('block')">{{ copy.thanks.block }}</UiButton>
          </section>

          <UiButton tone="plain" block data-testid="safety.later" @click="emit('cancel')">{{ copy.thanks.later }}</UiButton>
        </div>

        <!-- Reasons and the note -->
        <form v-else class="flex min-h-0 flex-col gap-md overflow-y-auto px-screen pt-sm pb-md" novalidate @submit.prevent="submit">
          <DrawerTitle class="book-title text-headline text-ink">{{ copy.report.title(name) }}</DrawerTitle>
          <DrawerDescription class="text-body text-ink-muted">{{ copy.report.text(name) }}</DrawerDescription>

          <fieldset class="flex flex-col gap-sm" :aria-describedby="store.reasonMissing ? 'safety-reason-error' : undefined">
            <legend class="eyebrow mb-sm">{{ copy.report.reasons }}</legend>
            <div class="flex flex-wrap gap-sm" role="radiogroup" :aria-label="copy.report.reasonsLabel">
              <UiPill
                v-for="reason in REASONS"
                :key="reason.key"
                radio
                :pressed="store.reason === reason.key"
                :data-testid="`safety.reason.${reason.key}`"
                @click="store.pick(reason.key)"
              >
                {{ reason.label }}
              </UiPill>
            </div>
            <p v-if="store.reasonMissing" id="safety-reason-error" class="text-caption text-error" role="alert" data-testid="safety.reasonError">
              {{ copy.report.pickReason }}
            </p>
          </fieldset>

          <div class="flex flex-col gap-xs">
            <UiTextArea
              id="safety-note"
              v-model="note"
              :label="copy.report.note"
              :maxlength="REPORT_NOTE_MAX"
              :placeholder="copy.report.notePlaceholder"
              data-testid="safety.note"
            />
            <p class="figures text-right text-footnote text-ink-faint" aria-live="off" data-testid="safety.noteCount">
              {{ copy.report.noteCounter(store.note.length, REPORT_NOTE_MAX) }}
            </p>
          </div>

          <ErrorBanner v-if="store.error" data-testid="safety.error">{{ store.error }}</ErrorBanner>

          <div class="flex flex-col gap-xs">
            <UiButton type="submit" block :disabled="store.busy" :aria-busy="store.busy || undefined" data-testid="safety.submit">
              {{ copy.report.submit }}
            </UiButton>
            <UiButton tone="plain" block data-testid="safety.reportCancel" @click="emit('cancel')">{{ copy.report.cancel }}</UiButton>
          </div>
        </form>
      </DrawerContent>
    </DrawerPortal>
  </DrawerRoot>
</template>

<style>
/* The home indicator below the last button; tall content scrolls inside the sheet. */
.safety-report {
  max-height: 92dvh;
  padding-bottom: calc(env(safe-area-inset-bottom) + var(--spacing-lg));
}
</style>
