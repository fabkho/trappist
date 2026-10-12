<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { LAST_STEP, WIZARD_STEPS, type MissingField, type PassableStep, type WizardStep } from '~/data/profile'
import { editLink, rowOfSection } from '~/data/profileEdit'
import { useProfileStore } from '~/stores/profile'
import { STEP_FOR_MISSING, stepAfter, stepBefore, useWizardStore } from '~/stores/wizard'
import {
  isWizardFormStep,
  WIZARD_OPTIONAL_STEPS,
  type StepHandle,
} from '~/composables/useWizardStep'

/**
 * The first-run profile wizard (#7, #8, #9): `/profil/assistent/<step>` for
 * the seven steps and `done`. One page instance for all of them (the `key`), so
 * the head and the footer stay put while the steps slide through.
 *
 * "Weiter" never waits on the network (owner's decision): the step checks its
 * form on the device, its write and `passStep` join the save queue, and the
 * next step slides in at once. The one wait is leaving the last step, which
 * empties the queue and completes the profile.
 *
 * Where she may go: an unfinished profile never past the step she has reached
 * (`reached`: the database's record with her draft laid over it), and `done`
 * only once the profile is complete. The profile is complete after the first
 * step, „Über dich“ (name, birthday, city: leaving it waits for the database,
 * `finish`); every step after it is a bonus she can skip, and stays open to her
 * afterwards: „Profil vervollständigen“ on Mein Profil resumes the wizard at the
 * first one she skipped. Only `about` of a complete profile is edited in
 * `/profil/bearbeiten` (the sheet of its first row).
 */
definePageMeta({
  layout: false,
  key: 'profile-wizard',
  middleware: [
    async (to) => {
      const profileStore = useProfileStore()
      const wizard = useWizardStore()
      if (!(await wizard.ensureReady())) return
      const step = to.params.step
      const reached = wizard.reached
      if (step === 'done') {
        return profileStore.isComplete
          ? undefined
          : navigateTo(`/profil/assistent/${reached}`, { replace: true })
      }
      if (!isWizardFormStep(step))
        return navigateTo(`/profil/assistent/${reached}`, { replace: true })
      if (profileStore.isComplete) {
        // Her name, birthday and city are changed in Profil bearbeiten; the bonus steps stay open.
        return step === 'about' ? navigateTo(editLink(rowOfSection(step) ?? undefined), { replace: true }) : undefined
      }
      if (WIZARD_STEPS.indexOf(step) > WIZARD_STEPS.indexOf(reached)) {
        return navigateTo(`/profil/assistent/${reached}`, { replace: true })
      }
    },
  ],
})

const route = useRoute()
const profileStore = useProfileStore()
const wizard = useWizardStore()

const step = computed(() => route.params.step as WizardStep)
const formStep = computed(() => (isWizardFormStep(step.value) ? step.value : null))
const position = computed(() => WIZARD_STEPS.indexOf(step.value) + 1)

const handle = ref<StepHandle | null>(null)
const frame = ref<{ revealError: () => Promise<void> } | null>(null)
const banner = ref<string | null>(null)

// Leaving „Über dich“ (the profile is created) or the last step: the queue is emptied
// and, if need be, the profile completed. Taps wait meanwhile; only if it takes longer than a moment does the footer say so.
const finishing = ref(false)
const finishingSlow = ref(false)
const SLOW_FINISH_MS = 400

// Forwards or back decides which way the steps slide; read before the new
// step renders, so the transition already knows. What the last step said
// belongs to it and goes with it.
const direction = ref<'forward' | 'back'>('forward')
watch(
  step,
  (to, from) => {
    direction.value = WIZARD_STEPS.indexOf(to) < WIZARD_STEPS.indexOf(from) ? 'back' : 'forward'
    banner.value = null
    if (to !== 'done') wizard.clearCompletion()
  },
  { flush: 'pre' },
)

// „Über dich“ is behind her once the profile exists: the first bonus step has nothing to go back to.
const firstShown = computed(() => (profileStore.isComplete ? 2 : 1))

const optional = computed(() => WIZARD_OPTIONAL_STEPS.has(step.value))
const primaryLabel = computed(
  () => handle.value?.primary?.label ?? (step.value === LAST_STEP ? copy.finish : copy.next),
)
const tertiaryLabel = computed(() => {
  if (optional.value) return copy.skip
  return stepBefore(step.value) ? copy.back : null
})

function goTo(next: WizardStep) {
  return navigateTo(`/profil/assistent/${next}`)
}

function back() {
  if (finishing.value) return
  const previous = stepBefore(step.value)
  if (previous) goTo(previous)
}

/**
 * "Weiter" checks and queues the step, "Überspringen" does not; both move her
 * past it at once. Leaving „Über dich“ creates the profile, leaving the last step ends the wizard.
 */
async function forward(save: boolean) {
  const current = formStep.value
  // Mid-slide the form on screen is not yet this step's: wait for it.
  if (!current || finishing.value || handle.value?.step !== current) return
  banner.value = null
  if (save && (await handle.value.save()) !== true) {
    frame.value?.revealError()
    return
  }
  if (!save) wizard.skip(current)
  wizard.pass(current)
  // The one wait of the first run: her name, birthday and city make the profile, the rest is a bonus.
  if (current === LAST_STEP) return finish('done')
  if (current === 'about' && !profileStore.isComplete) return finish(stepAfter(current))
  goTo(stepAfter(current))
}

async function finish(next: WizardStep) {
  finishing.value = true
  const slow = setTimeout(() => (finishingSlow.value = true), SLOW_FINISH_MS)
  try {
    const result = await wizard.finish(next)
    if ('error' in result) {
      // A refused completion is listed with links below the form, a refused
      // write by the refusal banner; anything else is the banner's.
      if (result.error && !wizard.completion) banner.value = result.error
      frame.value?.revealError()
      return
    }
    await goTo(result.next)
  } finally {
    clearTimeout(slow)
    finishing.value = false
    finishingSlow.value = false
  }
}

function primary() {
  if (handle.value?.step !== formStep.value) return
  const takeover = handle.value?.primary
  if (takeover) takeover.run()
  else forward(true)
}

function tertiary() {
  if (optional.value) forward(false)
  else back()
}

// What a refused completion names, each with the step where it is filled in.
const missing = computed(() =>
  (wizard.completion?.missing ?? []).map((key: MissingField) => ({
    key,
    label: copy.missingLinks[key],
    step: STEP_FOR_MISSING[key] as PassableStep,
  })),
)

// A write the database refused after she had moved on: its sentence, and the
// way back to the step it belongs to (where it stands under its field).
const refusal = computed(() => {
  const found = wizard.refusal
  if (!found || found.step === formStep.value) return null
  return { ...found, go: copy.saving.refusedGo(copy.steps[found.step].title) }
})

// The footer's quiet line: finishing (only once it takes a while), or saves
// waiting for a connection.
const status = computed(() => {
  if (finishingSlow.value) return copy.saving.finishing
  if (wizard.offline) return copy.saving.offline
  return ''
})

async function retry() {
  await profileStore.load()
}

onBeforeUnmount(() => {
  wizard.clearCompletion()
})
</script>

<template>
  <main
    v-if="profileStore.status === 'error'"
    class="screen-inset flex min-h-dvh flex-col justify-center gap-md bg-surface"
  >
    <ErrorBanner data-testid="wizard.loadError">{{
      profileStore.error ?? copy.loadFailed
    }}</ErrorBanner>
    <UiButton tone="secondary" block data-testid="wizard.retry" @click="retry">{{ copy.retry }}</UiButton>
  </main>

  <WizardDone v-else-if="step === 'done'" @to-map="navigateTo('/karte')" />

  <WizardFrame
    ref="frame"
    v-else-if="formStep"
    :content-key="formStep"
    :title="copy.steps[formStep].title"
    :lead="copy.steps[formStep].lead"
    :position="position"
    :direction="direction"
    :show-back="position > firstShown"
    :primary-label="primaryLabel"
    :tertiary-label="tertiaryLabel"
    :waiting="finishing"
    :status="status"
    :status-kind="finishingSlow ? 'finishing' : wizard.offline ? 'offline' : null"
    @back="back"
    @primary="primary"
    @tertiary="tertiary"
  >
    <template #preview>
      <WizardPreview :step="formStep" />
    </template>

    <ErrorBanner v-if="banner" class="mb-md" data-testid="wizard.error">{{ banner }}</ErrorBanner>

    <!-- A write the database refused while she was already further on. -->
    <div v-if="refusal" class="mb-md flex flex-col items-start gap-xs" data-testid="wizard.refusal">
      <ErrorBanner class="self-stretch" data-testid="wizard.refusalSentence">{{ refusal.error }}</ErrorBanner>
      <UiButton tone="plain" size="md" data-testid="wizard.refusalGo" @click="goTo(refusal.step)">
        {{ refusal.go }}
      </UiButton>
    </div>

    <WizardStepBody ref="handle" :step="formStep" mode="wizard" />

    <!-- Leaving the last step completes the profile; if the database refuses,
         this says what is missing and leads to where it is filled in. -->
    <section
      v-if="wizard.completion"
      class="mt-lg flex flex-col gap-sm"
      data-testid="wizard.missing"
    >
      <ErrorBanner data-testid="wizard.missingSentence">{{ wizard.completion.error }}</ErrorBanner>
      <UiRowGroup>
        <UiRow
          v-for="entry in missing"
          :key="entry.key"
          :label="entry.label"
          :to="`/profil/assistent/${entry.step}`"
          chevron
          :data-testid="`wizard.missing.${entry.key}`"
        />
      </UiRowGroup>
    </section>
  </WizardFrame>
</template>
