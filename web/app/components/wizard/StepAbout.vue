<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { moreCopy } from '~/copy/more'
import { checkAbout } from '~/data/checks'
import { JOB_MAX } from '~/data/more'
import { ageFrom, birthDateInRange, birthDateRange, NAME_MAX, parseIsoDate, type Place } from '~/data/profile'
import { useWizardStore } from '~/stores/wizard'
import { samePlace } from '~/utils/places'
import CityField from './CityField.vue'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Step 1, "Über dich": name, her Beruf (optional), date of birth and the city (SPEC.md §4.2, fields
 * 1, 2, 4). The age is shown as soon as the date is plausible; the city is a
 * search, never a GPS fix, and only a picked result counts.
 */
const props = defineProps<{ mode: WizardMode }>()

const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'about', props.mode, errors)

// In the wizard her draft, else the stored profile. The stored place is passed
// back unchanged so the pin stays where the database put it; a newly picked
// city is jittered afresh.
const start = wizard.formValues('about', props.mode)
const name = ref(start.name)
const job = ref(start.job ?? '')
const birthDate = ref(start.birthDate)
const picked = ref<Place | null>(start.city)
// The second place (Zweitwohnsitz), optional: her stored one, or empty behind the „Zweiten Ort hinzufügen“.
const picked2 = ref<Place | null>(start.city2 ?? null)
const open2 = ref(start.city2 != null)

// Every change is kept on the device at once (wizard): a killed app loses nothing.
if (props.mode === 'wizard') {
  watch([name, job, birthDate, picked, picked2], () =>
    wizard.edit('about', {
      name: name.value,
      birthDate: birthDate.value,
      city: picked.value,
      city2: picked2.value,
      job: job.value,
    }),
  )
}

// A sentence under a field goes as soon as she changes what it was about.
watch(name, () => delete errors.name)
watch(job, () => delete errors.job)
watch(birthDate, () => delete errors.birthDate)
watch(picked2, () => delete errors.city2)

/** The second place away: the field disappears and its write clears what is stored. */
function removeSecond() {
  picked2.value = null
  open2.value = false
  delete errors.city2
}

function addSecond() {
  open2.value = true
  delete errors.city2
}

const range = birthDateRange()
const age = computed(() => (birthDateInRange(birthDate.value) ? ageFrom(birthDate.value) : null))

// ------------------------------------------------------------------- saving

/** Checks the form on the device and files what is wrong under its field; true when it may be sent. */
function check(): boolean {
  clear()
  const first = props.mode === 'wizard'
  const trimmed = name.value.trim()
  const dateText = birthDate.value.trim()
  const dateShaped = parseIsoDate(dateText) !== null

  // The first run says what is still empty before anything is sent. A complete
  // profile sends as is: the database refuses emptying a required field with
  // its own sentence (app/data/README.md, "Editing a complete profile").
  if (first && !trimmed) errors.name = copy.about.nameMissing
  if (first && !dateText) errors.birthDate = copy.about.birthDateMissing
  else if (dateText && !dateShaped) errors.birthDate = copy.about.birthDateShape
  if (!picked.value) errors.city = copy.about.cityMissing
  // The second place is optional, but it must be another place (the database drops a duplicate too).
  if (picked2.value && samePlace(picked.value, picked2.value)) errors.city2 = copy.about.city2Same
  // The database's own rules (length, 18 to 99), checked here first.
  add(checkAbout({ name: trimmed, birthDate: dateShaped ? dateText : null, job: job.value }))
  return !any()
}

function save(): boolean {
  if (!check() || !picked.value) return false
  const values = {
    name: name.value.trim(),
    birthDate: birthDate.value.trim(),
    city: picked.value,
    city2: picked2.value,
    job: job.value.trim(),
  }
  if (props.mode === 'wizard') {
    wizard.submit('about', values)
    return true
  }
  // Edit mode: queued and shown at once; an empty field is the database's to refuse, later.
  return take(wizard.submitEdit('about', values))
}

// `check` too, for a page that wants to check before saving.
defineExpose<StepHandle & { check: () => boolean }>({ save, check })
</script>

<template>
  <div class="flex flex-col gap-lg">
    <ErrorBanner v-if="errors.form" data-testid="wizardAbout.error">{{ errors.form }}</ErrorBanner>

    <UiField
      id="wizard-name"
      v-model="name"
      :label="copy.about.nameLabel"
      :placeholder="copy.about.namePlaceholder"
      :error="errors.name"
      error-testid="wizardAbout.nameError"
      autocomplete="name"
      autocapitalize="words"
      enterkeyhint="next"
      :maxlength="NAME_MAX"
      data-testid="wizardAbout.name"
    />

    <UiField
      id="wizard-job"
      v-model="job"
      :label="moreCopy.job"
      :placeholder="moreCopy.jobPlaceholder"
      :hint="moreCopy.jobHint"
      :error="errors.job"
      error-testid="wizardAbout.jobError"
      autocapitalize="sentences"
      enterkeyhint="next"
      :maxlength="JOB_MAX"
      data-testid="wizardAbout.job"
    />

    <!-- The platform's own date picker (the wheel on iOS), drawn as a field. Under it: her age
         once the date is whole, and always who sees what of it (SPEC.md §4.2, field 2). -->
    <UiField
      id="wizard-birth-date"
      v-model="birthDate"
      type="date"
      class="wizard-date"
      :min="range.earliest"
      :max="range.latest"
      :label="copy.about.birthDateLabel"
      :error="errors.birthDate"
      :hint="age != null ? `${copy.about.age(age)} ${copy.about.birthDateNote}` : copy.about.birthDateNote"
      error-testid="wizardAbout.birthDateError"
      autocomplete="bday"
      enterkeyhint="next"
      aria-required="true"
      data-testid="wizardAbout.birthDate"
    />

    <CityField v-model="picked" room :error="errors.city" @edit="delete errors.city" />

    <!-- The second place (Zweitwohnsitz, „zweite Heimat“): the same search, optional and removable. It only
         appears once she asks for it, so the step stays "nur das Nötigste". -->
    <CityField
      v-if="open2"
      v-model="picked2"
      room
      testid="wizardAbout"
      name="city2"
      removable
      :label="copy.about.city2Label"
      :placeholder="copy.about.city2Placeholder"
      :hint="copy.about.city2Hint"
      :error="errors.city2"
      @edit="delete errors.city2"
      @remove="removeSecond"
    />
    <button
      v-else
      type="button"
      class="flex min-h-(--size-row) items-center justify-center gap-sm rounded-md border border-dashed border-hairline-strong text-callout text-ink-muted"
      data-testid="wizardAbout.city2Add"
      @click="addSecond"
    >
      <UiIcon name="plus" :size="16" />
      {{ copy.about.city2Add }}
    </button>
  </div>
</template>

<style>
/* The platform's date input, flattened into the field: WebKit centres the value and sizes the
   box itself, Chromium draws its own picker button; the whole field is the button. Global: the class lands on
   UiField's <input>, outside this component's scope. */
input.wizard-date {
  -webkit-appearance: none;
  appearance: none;
  display: flex;
  align-items: center;
  min-width: 0;
  position: relative;
}
input.wizard-date::-webkit-date-and-time-value {
  text-align: left;
  margin: 0;
}
input.wizard-date::-webkit-datetime-edit {
  padding: 0;
}
input.wizard-date::-webkit-calendar-picker-indicator {
  position: absolute;
  inset: 0;
  width: auto;
  height: auto;
  margin: 0;
  opacity: 0;
  cursor: pointer;
}
</style>
