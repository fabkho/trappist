<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { LAST_STEP, WIZARD_STEPS, type MissingField, type PassableStep, type WizardStep } from '~/data/profile'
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
 * Where she may go: never past the step she has reached (`reached`: the
 * database's record with her draft laid over it), and `done` only once the
 * profile is complete. A complete profile is edited in `/profil/bearbeiten`,
 * so its steps lead there.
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
      if (profileStore.isComplete)
        return navigateTo(`/profil/bearbeiten/${step}`, { replace: true })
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

// Leaving the last step: the queue is emptied and the profile completed. Taps
// wait meanwhile; only if it takes longer than a moment does the footer say so.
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
 * past it at once. Leaving the last one finishes the profile.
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
  if (current === LAST_STEP) return finish()
  goTo(stepAfter(current))
}

async function finish() {
  finishing.value = true
  const slow = setTimeout(() => (finishingSlow.value = true), SLOW_FINISH_MS)
  try {
    const result = await wizard.finish()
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

// The weekends of step 3, fetched while she is still on the first steps: the
// step must not need the network to open, nor to be left.
onMounted(() => {
  if (!wizard.weekendsLoaded || wizard.weekendsError) wizard.loadWeekends()
})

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
    <AppButton tone="secondary" data-testid="wizard.retry" @click="retry">{{
      copy.retry
    }}</AppButton>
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
    :show-back="position > 1"
    :primary-label="primaryLabel"
    :tertiary-label="tertiaryLabel"
    :waiting="finishing"
    :status="status"
    :status-kind="finishingSlow ? 'finishing' : wizard.offline ? 'offline' : null"
    @back="back"
    @primary="primary"
    @tertiary="tertiary"
  >
    <ErrorBanner v-if="banner" class="mb-md" data-testid="wizard.error">{{ banner }}</ErrorBanner>

    <!-- A write the database refused while she was already further on. -->
    <div v-if="refusal" class="mb-md flex flex-col gap-xs" data-testid="wizard.refusal">
      <ErrorBanner data-testid="wizard.refusalSentence">{{ refusal.error }}</ErrorBanner>
      <AppButton
        tone="tertiary"
        :block="false"
        class="self-start"
        data-testid="wizard.refusalGo"
        @click="goTo(refusal.step)"
      >
        {{ refusal.go }}
      </AppButton>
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
      <AppCard flush>
        <NuxtLink
          v-for="(entry, index) in missing"
          :key="entry.key"
          :to="`/profil/assistent/${entry.step}`"
          class="flex min-h-(--size-row-min) items-center gap-sm px-md text-body text-accent"
          :class="index ? 'border-t-(length:--stroke-hairline) border-outline/50' : ''"
          :data-testid="`wizard.missing.${entry.key}`"
        >
          <span class="flex-1">{{ entry.label }}</span>
          <WizardIcon name="chevronRight" :size="20" class="text-ink-faint" />
        </NuxtLink>
      </AppCard>
    </section>
  </WizardFrame>
</template>
