<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { WIZARD_FORM_STEPS } from '~/composables/useWizardStep'

/**
 * The bone of every wizard step and of every section in edit mode: the head
 * (back chevron, "Schritt n von 7" and a segment per step), title and lead, a
 * scrolling body and the footer with the primary action. Head and footer stay
 * put; title and body slide through when the step changes (docs/MOTION.md,
 * "Slide-through"): the outgoing step fades and moves 24 px to the left, the
 * incoming one comes from 24 px to the right, mirrored on the way back.
 */
const props = withDefaults(
  defineProps<{
    /** Changes whenever another step is shown; drives the slide. */
    contentKey: string
    title: string
    lead?: string
    /** 1-based; no progress at all without it (edit mode). */
    position?: number | null
    total?: number
    direction?: 'forward' | 'back'
    showBack?: boolean
    backLabel?: string
    primaryLabel: string
    primaryDisabled?: boolean
    /** The quiet action under the primary one: "Überspringen" or "Zurück". */
    tertiaryLabel?: string | null
    /** Edit mode: the primary shows a spinner while the section is sent. */
    busy?: boolean
    /** The wizard's finish: taps wait, the label stays (no spinner); `status` says why if it takes a while. */
    waiting?: boolean
    /** A quiet line over the buttons, announced politely: saves waiting for a connection, a slow finish. */
    status?: string
    statusKind?: 'offline' | 'finishing' | null
  }>(),
  {
    lead: '',
    position: null,
    total: WIZARD_FORM_STEPS.length,
    direction: 'forward',
    showBack: true,
    backLabel: copy.back,
    primaryDisabled: false,
    tertiaryLabel: null,
    busy: false,
    waiting: false,
    status: '',
    statusKind: null,
  },
)

const emit = defineEmits<{ back: []; primary: []; tertiary: [] }>()

const segments = computed(() => Array.from({ length: props.total }, (_, index) => index + 1))
const body = useTemplateRef<HTMLElement>('body')

// A new step starts at its top, not wherever the last one was scrolled to;
// reset once the old one has left, so it does not jump while fading out.
function toTop() {
  body.value?.scrollTo({ top: 0 })
}

// The footer keeps the focus while the step changes, so a screen reader would
// hear nothing: the new step's title takes it, as a page change would.
const heading = ref<HTMLElement | null>(null)
function announce() {
  // Unless she is already typing in the new step: that focus stays hers.
  const active = document.activeElement
  if (active && active !== document.body && body.value?.contains(active)) return
  heading.value?.focus({ preventScroll: true })
}

/**
 * After a refused save: brings the first sentence about it into view, so a
 * refusal below the fold (the third book, the weekends under the genres) is
 * not missed.
 */
async function revealError() {
  await nextTick()
  const first = body.value?.querySelector(
    '[role="alert"], [aria-invalid="true"], .text-error:not(:empty)',
  )
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  first?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
}

defineExpose({ revealError })
</script>

<template>
  <main class="screen-inset flex h-dvh flex-col bg-surface">
    <header class="shrink-0">
      <div class="flex h-(--size-touch) items-center justify-between">
        <button
          v-if="showBack"
          type="button"
          class="-ml-md flex size-(--size-touch) items-center justify-center rounded-pill text-ink focus-visible:outline-2 focus-visible:outline-accent"
          :aria-label="backLabel"
          data-testid="wizard.back"
          @click="emit('back')"
        >
          <WizardIcon name="chevronLeft" />
        </button>
        <span v-else />
        <span
          v-if="position"
          class="text-caption text-ink-faint tabular-nums"
          data-testid="wizard.progress"
        >
          {{ copy.progress(position, total) }}
        </span>
      </div>

      <div
        v-if="position"
        class="mt-xs flex gap-xs"
        role="progressbar"
        :aria-valuemin="1"
        :aria-valuemax="total"
        :aria-valuenow="position"
        :aria-label="copy.progress(position, total)"
      >
        <span
          v-for="segment in segments"
          :key="segment"
          class="h-xs flex-1 overflow-hidden rounded-pill bg-surface-high"
        >
          <span
            class="wizard-segment block h-full origin-left rounded-pill bg-accent"
            :class="segment <= position ? 'scale-x-100' : 'scale-x-0'"
          />
        </span>
      </div>
    </header>

    <div ref="body" class="-mx-screen flex-1 overflow-x-hidden overflow-y-auto px-screen">
      <Transition
        :name="`wizard-${direction}`"
        mode="out-in"
        @before-enter="toTop"
        @after-enter="announce"
      >
        <div
          :key="contentKey"
          class="flex flex-col pt-lg pb-lg"
          data-testid="wizard.content"
          :data-step="contentKey"
        >
          <h1
            ref="heading"
            tabindex="-1"
            class="font-serif text-title font-medium text-ink italic focus:outline-none"
            data-testid="wizard.title"
          >
            {{ title }}
          </h1>
          <p v-if="lead" class="mt-sm text-body text-ink-muted">{{ lead }}</p>
          <div class="mt-lg">
            <slot />
          </div>
        </div>
      </Transition>
    </div>

    <footer
      class="-mx-screen shrink-0 border-t-(length:--stroke-hairline) border-outline/60 bg-surface px-screen pt-md"
    >
      <p
        class="flex items-center justify-center gap-xs text-center text-caption text-ink-muted"
        :class="status ? 'pb-sm' : ''"
        role="status"
        aria-live="polite"
        data-testid="wizard.status"
        :data-kind="statusKind ?? 'none'"
      >
        <span
          v-if="status"
          class="size-sm shrink-0 rounded-pill"
          :class="statusKind === 'offline' ? 'bg-ink-faint' : 'bg-accent'"
          aria-hidden="true"
        />{{ status }}
      </p>
      <AppButton
        :busy="busy"
        :disabled="primaryDisabled"
        :aria-busy="waiting || undefined"
        data-testid="wizard.next"
        @click="!waiting && emit('primary')"
      >
        {{ primaryLabel }}
      </AppButton>
      <AppButton
        v-if="tertiaryLabel"
        tone="tertiary"
        class="mt-xs"
        :disabled="busy || waiting"
        data-testid="wizard.tertiary"
        @click="emit('tertiary')"
      >
        {{ tertiaryLabel }}
      </AppButton>
    </footer>
  </main>
</template>

<style scoped>
/* docs/MOTION.md, Wizard step: the next step comes in from the side it lies on,
   `lg` away, fading in over `standard`; the step left goes the other way over
   `exit`, quicker. With Reduce Motion the step changes at once. */
.wizard-forward-enter-active,
.wizard-back-enter-active {
  transition:
    opacity var(--duration-standard) var(--ease-standard),
    transform var(--duration-standard) var(--ease-standard);
}
.wizard-forward-leave-active,
.wizard-back-leave-active {
  transition:
    opacity var(--duration-exit) var(--ease-exit),
    transform var(--duration-exit) var(--ease-exit);
}
.wizard-forward-enter-from,
.wizard-back-leave-to {
  opacity: 0;
  transform: translateX(var(--spacing-lg));
}
.wizard-forward-leave-to,
.wizard-back-enter-from {
  opacity: 0;
  transform: translateX(calc(-1 * var(--spacing-lg)));
}

/* The segment of the progress that fills in grows over `standard`, no overshoot. */
.wizard-segment {
  transition: transform var(--duration-standard) var(--ease-standard);
}
</style>
