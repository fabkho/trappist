<script setup lang="ts">
import { feed as feedCopy } from '~/copy/feed'
import { safety as copy } from '~/copy/safety'
import { REASONS, REPORT_NOTE_MAX, useSafetyStore } from '~/stores/safety'

// The report sheet (#20): why (the database's five reasons as chips, one
// chosen), an optional note to the organizer with a counter, "Melden". Then,
// in the same sheet, a calm thank-you and the offer "Auch blockieren?" — the
// block's own question is the sentence under it, so "Blockieren" here is
// confirmed already. Nothing in it tells the reported member anything.
const props = defineProps<{ open: boolean; step: 'report' | 'thanks' }>()
const emit = defineEmits<{ cancel: []; block: [] }>()

// A `UiSheet`: Cancel · "Name melden" · "Melden" in its title row; once the report
// is sent, "Danke" and "Fertig" (no Cancel for something that is done).
const shown = computed({
  get: () => props.open,
  set: (next: boolean) => !next && emit('cancel'),
})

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
  <UiSheet
    v-model:open="shown"
    :title="
      thanks
        ? copy.thanks.sheetTitle
        : store.target?.messageId
          ? copy.message.title
          : store.target?.commentId
          ? feedCopy.report.commentTitle
          : store.target?.postId
            ? feedCopy.report.title
            : copy.report.title(name)
    "
    :action="thanks ? copy.thanks.done : copy.report.submit"
    :action-disabled="!thanks && store.busy"
    :cancel="!thanks"
    testid="safety.reportSheet"
    @action="thanks ? emit('cancel') : submit()"
  >
    <!-- Thanks, and the offer -->
    <div v-if="thanks" class="flex flex-col gap-md" :data-step="step" data-testid="safety.thanks">
      <h3 class="book-title text-headline text-ink">{{ copy.thanks.title }}</h3>
      <p class="text-body text-ink-muted">{{ copy.thanks.text }}</p>

      <section class="flex flex-col gap-sm rounded-lg bg-surface-raised p-inset shadow-raised edge-faint" aria-labelledby="safety-offer-title">
        <h3 id="safety-offer-title" class="text-body font-medium text-ink">{{ copy.thanks.offerTitle }}</h3>
        <p class="text-subhead text-ink-muted" data-testid="safety.offerText">{{ store.target?.messageId ? copy.message.offerText(name) : copy.thanks.offerText(name) }}</p>
        <ErrorBanner v-if="store.error" data-testid="safety.error">{{ store.error }}</ErrorBanner>
        <UiButton tone="danger" block data-testid="safety.offerBlock" @click="emit('block')">{{ copy.thanks.block }}</UiButton>
      </section>

      <UiButton tone="plain" block data-testid="safety.later" @click="emit('cancel')">{{ copy.thanks.later }}</UiButton>
    </div>

    <!-- Reasons and the note -->
    <div v-else class="flex flex-col gap-md" :data-step="step">
      <p class="text-body text-ink-muted">{{ store.target?.messageId ? copy.message.text : copy.report.text(name) }}</p>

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
    </div>
  </UiSheet>
</template>
