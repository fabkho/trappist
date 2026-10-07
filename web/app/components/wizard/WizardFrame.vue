<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { PREVIEW_SHOWN, WIZARD_FORM_STEPS } from '~/composables/useWizardStep'

/**
 * The bone of every wizard step and of every section in edit mode.
 *
 * With a preview (the wizard: the owner's direction B, docs/design-sketches/assistent): the `preview` slot on
 * top shows her profile growing (WizardPreview); the step's form lies under it as a sheet, its
 * title a mono eyebrow with the progress as dots beside it, then the lead and the fields; the
 * footer (the quiet status line, the primary pill, „Überspringen“ / „Zurück“) continues the
 * sheet at the bottom. A round glass back button floats top left.
 *
 * Profil bearbeiten uses the same frame with the preview (the owner's A of
 * docs/design-sketches/bearbeiten), without progress. Without a preview: the screen's large title,
 * the lead and the form on the page.
 *
 * Head and footer stay put; the step (preview and sheet) slides through when it changes
 * (docs/MOTION.md, "Wizard step"): the outgoing step fades and moves `lg` to the left, the
 * incoming one comes from `lg` to the right, mirrored on the way back.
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
    /** Edit mode: the primary waits (disabled, `aria-busy`) while the section is sent. */
    busy?: boolean
    /** The wizard's finish: taps wait, the label stays; `status` says why if it takes a while. */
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
const slots = defineSlots<{ default(): unknown; preview?(): unknown }>()
const sheet = computed(() => !!slots.preview)
provide(PREVIEW_SHOWN, sheet)

const dots = computed(() => Array.from({ length: props.total }, (_, index) => index + 1))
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
  <main class="safe-x flex h-dvh flex-col" :class="sheet ? 'bg-surface-sheet' : 'bg-surface'">
    <!-- Back floats over the preview, pinned under the status bar. -->
    <div class="bar-top pointer-events-none fixed inset-x-0 top-0 z-30 mx-auto max-w-(--size-max-content)">
      <div class="flex h-(--size-touch) items-center px-inset">
        <UiRoundButton
          v-if="showBack"
          class="pointer-events-auto"
          icon="back"
          :label="backLabel"
          data-testid="wizard.back"
          @click="emit('back')"
        />
      </div>
    </div>

    <div ref="body" class="flex flex-1 flex-col overflow-x-hidden overflow-y-auto" :class="sheet ? 'bg-surface' : ''">
      <Transition :name="`wizard-${direction}`" mode="out-in" @before-enter="toTop" @after-enter="announce">
        <div :key="contentKey" class="flex flex-1 flex-col" data-testid="wizard.content" :data-step="contentKey">
          <!-- The wizard: her profile above, the step's form as a sheet below. -->
          <template v-if="sheet">
            <div class="bar-top px-screen pb-xl">
              <div class="pt-(--size-touch)">
                <slot name="preview" />
              </div>
            </div>
            <section class="wizard-sheet flex flex-1 flex-col bg-surface-sheet px-screen pt-lg pb-lg">
              <div class="flex min-h-(--size-touch) items-center justify-between gap-md">
                <h1 ref="heading" tabindex="-1" class="eyebrow focus:outline-none" data-testid="wizard.title">
                  {{ title }}
                </h1>
                <span
                  v-if="position"
                  class="flex shrink-0 items-center gap-xs"
                  role="progressbar"
                  :aria-valuemin="1"
                  :aria-valuemax="total"
                  :aria-valuenow="position"
                  :aria-label="copy.progress(position, total)"
                  data-testid="wizard.progress"
                >
                  <span class="sr-only">{{ copy.progress(position, total) }}</span>
                  <span
                    v-for="dot in dots"
                    :key="dot"
                    class="wizard-dot h-(--spacing-xs) rounded-pill"
                    :class="dot === position ? 'w-(--spacing-md) bg-accent' : dot < position ? 'w-(--spacing-xs) bg-ink' : 'w-(--spacing-xs) bg-ink-ghost'"
                    aria-hidden="true"
                  />
                </span>
              </div>
              <p v-if="lead" class="mt-xs text-body text-ink-muted">{{ lead }}</p>
              <div class="mt-lg">
                <slot />
              </div>
            </section>
          </template>

          <!-- Without a preview: the page's own title and the form. -->
          <div v-else class="bar-top px-screen pb-lg">
            <div class="pt-(--size-touch)">
              <h1
                ref="heading"
                tabindex="-1"
                class="mt-md text-large-title text-ink focus:outline-none"
                data-testid="wizard.title"
              >
                {{ title }}
              </h1>
              <p v-if="lead" class="mt-xs text-body-large text-ink-muted">{{ lead }}</p>
              <div class="mt-xl">
                <slot />
              </div>
            </div>
          </div>
        </div>
      </Transition>
    </div>

    <footer class="shrink-0 px-screen pt-ms pb-[max(var(--safe-area-bottom),var(--spacing-md))]" :class="sheet ? 'bg-surface-sheet' : 'bg-surface'">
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
      <UiButton
        block
        :disabled="primaryDisabled || busy"
        :aria-busy="busy || waiting || undefined"
        data-testid="wizard.next"
        @click="!waiting && emit('primary')"
      >
        {{ primaryLabel }}
      </UiButton>
      <UiButton
        v-if="tertiaryLabel"
        tone="plain"
        block
        class="mt-xs"
        :disabled="busy || waiting"
        data-testid="wizard.tertiary"
        @click="emit('tertiary')"
      >
        {{ tertiaryLabel }}
      </UiButton>
    </footer>
  </main>
</template>

<style scoped>
/* The form lies on the profile as a sheet: its rounded top edge throws Libellus' sheet shadow up
   onto the page above. */
.wizard-sheet {
  border-top-left-radius: var(--radius-sheet);
  border-top-right-radius: var(--radius-sheet);
  box-shadow:
    var(--elevation-sheet),
    inset 0 var(--stroke-hairline) 0 var(--color-hairline);
}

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

/* The progress: the step she is on stretches into a short accent bar. */
.wizard-dot {
  transition:
    width var(--duration-standard) var(--ease-standard),
    background-color var(--duration-standard) var(--ease-standard);
}
</style>
