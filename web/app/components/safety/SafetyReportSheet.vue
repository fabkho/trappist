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
      <DrawerOverlay class="fixed inset-0 z-60 bg-ink/35" />
      <DrawerContent
        class="safety-report fixed inset-x-0 bottom-0 z-70 mx-auto flex max-w-(--size-max-content) flex-col rounded-t-(--radius-sheet-large) bg-surface shadow-chrome outline-none"
        :data-step="step"
        data-testid="safety.reportSheet"
      >
        <div class="flex shrink-0 justify-center pt-sm pb-xs" aria-hidden="true">
          <span class="h-xs w-xl rounded-pill bg-outline" />
        </div>

        <!-- Thanks, and the offer -->
        <div v-if="thanks" class="flex min-h-0 flex-col gap-md overflow-y-auto px-screen pt-sm pb-md" data-testid="safety.thanks">
          <DrawerTitle class="font-serif text-heading font-medium text-ink italic">{{ copy.thanks.title }}</DrawerTitle>
          <DrawerDescription class="text-body text-ink-muted">{{ copy.thanks.text }}</DrawerDescription>

          <section class="flex flex-col gap-sm rounded-xl bg-surface-lowest p-card" aria-labelledby="safety-offer-title">
            <h3 id="safety-offer-title" class="font-serif text-body font-semibold text-ink italic">{{ copy.thanks.offerTitle }}</h3>
            <p class="text-label text-ink-muted" data-testid="safety.offerText">{{ copy.thanks.offerText(name) }}</p>
            <ErrorBanner v-if="store.error" data-testid="safety.error">{{ store.error }}</ErrorBanner>
            <AppButton tone="destructive" data-testid="safety.offerBlock" @click="emit('block')">{{ copy.thanks.block }}</AppButton>
          </section>

          <AppButton tone="tertiary" data-testid="safety.later" @click="emit('cancel')">{{ copy.thanks.later }}</AppButton>
        </div>

        <!-- Reasons and the note -->
        <form v-else class="flex min-h-0 flex-col gap-md overflow-y-auto px-screen pt-sm pb-md" novalidate @submit.prevent="submit">
          <DrawerTitle class="font-serif text-heading font-medium text-ink italic">{{ copy.report.title(name) }}</DrawerTitle>
          <DrawerDescription class="text-body text-ink-muted">{{ copy.report.text(name) }}</DrawerDescription>

          <fieldset class="flex flex-col gap-sm" :aria-describedby="store.reasonMissing ? 'safety-reason-error' : undefined">
            <legend class="mb-sm text-caption font-semibold text-ink-muted">{{ copy.report.reasons }}</legend>
            <div class="flex flex-wrap gap-sm" role="radiogroup" :aria-label="copy.report.reasonsLabel">
              <button
                v-for="reason in REASONS"
                :key="reason.key"
                type="button"
                role="radio"
                :aria-checked="store.reason === reason.key"
                class="rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                :data-testid="`safety.reason.${reason.key}`"
                @click="store.pick(reason.key)"
              >
                <AppChip :selected="store.reason === reason.key">{{ reason.label }}</AppChip>
              </button>
            </div>
            <p v-if="store.reasonMissing" id="safety-reason-error" class="text-caption text-error" role="alert" data-testid="safety.reasonError">
              {{ copy.report.pickReason }}
            </p>
          </fieldset>

          <div class="flex flex-col gap-xs">
            <label for="safety-note" class="text-caption font-semibold text-ink-muted">{{ copy.report.note }}</label>
            <textarea
              id="safety-note"
              v-model="note"
              rows="3"
              :maxlength="REPORT_NOTE_MAX"
              :placeholder="copy.report.notePlaceholder"
              class="w-full resize-none rounded-md border-(length:--stroke-hairline) border-outline bg-surface-lowest px-input-h py-input-v text-body text-ink placeholder:text-ink-faint focus:border-(length:--stroke-focus) focus:border-accent focus:outline-none"
              data-testid="safety.note"
            />
            <p class="text-right text-caption text-ink-faint tabular-nums" aria-live="off" data-testid="safety.noteCount">
              {{ copy.report.noteCounter(store.note.length, REPORT_NOTE_MAX) }}
            </p>
          </div>

          <ErrorBanner v-if="store.error" data-testid="safety.error">{{ store.error }}</ErrorBanner>

          <div class="flex flex-col gap-xs">
            <AppButton type="submit" :busy="store.busy" data-testid="safety.submit">{{ copy.report.submit }}</AppButton>
            <AppButton tone="tertiary" data-testid="safety.reportCancel" @click="emit('cancel')">{{ copy.report.cancel }}</AppButton>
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
