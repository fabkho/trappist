<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import { translateAdminError, type AdminWeekend } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'

// The weekend's form (create and edit, SPEC.md §4.6, #24; layout C,
// docs/design-sketches/orga): Volume (the number is the whole name: no title), Beginn, Ende (side by side, the dates in
// mono), Ort as UiFields, and for a new one whether it is offered right away
// (Aktiv) as a switch row with its caption. The device checks what is missing
// and the database's own rules (location 2–80 characters, a free Volume number, the end not before the start)
// with the data layer's sentences, field by field; the database checks them
// again and its refusal lands under the field it is about. Saved through
// `admin.saveWeekend`. A new weekend has its one ink button always; an existing
// one offers "Speichern" only once something differs from what is stored.
const props = defineProps<{ weekend?: AdminWeekend | null }>()
const emit = defineEmits<{ saved: [id: string] }>()

const store = useOrgaContentStore()

const startsOn = ref(props.weekend?.startsOn ?? '')
const endsOn = ref(props.weekend?.endsOn ?? '')
const location = ref(props.weekend?.location ?? '')
/** Its Volume as typed: the one it has, on a new weekend the next free number (the highest + 1). */
const nextVolume = () => String(Math.max(0, ...store.weekends.map((w) => w.volume)) + 1)
const volume = ref(props.weekend ? String(props.weekend.volume) : nextVolume())
const volumeTouched = ref(false)
// The list may arrive after the form opened (a direct visit): fill the number once, unless typed.
if (!props.weekend) {
  if (store.weekendsStatus !== 'ready') void store.loadWeekends()
  const stop = watch(
    () => store.weekendsStatus,
    (status) => {
      if (status !== 'ready') return
      if (!volumeTouched.value) volume.value = nextVolume()
      volumeTouched.value = false
      stop()
    },
  )
}
const isActive = ref(props.weekend?.isActive ?? true)

type Field = 'startsOn' | 'endsOn' | 'location' | 'volume' | 'form'
const errors = reactive<Partial<Record<Field, string>>>({})
const busy = ref(false)
const savedNote = ref(false)

/** An existing weekend's fields differ from what is stored: only then is there something to save. */
const dirty = computed(() => {
  const w = props.weekend
  if (!w) return true
  return (
    startsOn.value !== w.startsOn ||
    endsOn.value !== w.endsOn ||
    location.value.trim() !== w.location ||
    volume.value.trim() !== String(w.volume)
  )
})

watch(location, () => delete errors.location)
watch(volume, () => ((volumeTouched.value = true), delete errors.volume))
watch([startsOn, endsOn], () => {
  delete errors.startsOn
  delete errors.endsOn
})
watch([startsOn, endsOn, location, volume, isActive], () => (savedNote.value = false))

// The database's lengths, with its sentences (`admin_weekend_*`).
const lengthOk = (value: string) => value.length >= 2 && value.length <= 80

function check(): boolean {
  for (const key of Object.keys(errors) as Field[]) delete errors[key]
  const l = location.value.trim()
  if (!startsOn.value) errors.startsOn = copy.weekends.startMissing
  if (!endsOn.value) errors.endsOn = copy.weekends.endMissing
  else if (startsOn.value && endsOn.value < startsOn.value) errors.endsOn = translateAdminError('admin_weekend_dates_invalid')
  if (!l) errors.location = copy.weekends.locationMissing
  else if (!lengthOk(l)) errors.location = translateAdminError('admin_weekend_location_invalid')
  const v = volume.value.trim()
  if (v === '') errors.volume = copy.weekends.volumeMissing
  else if (!/^\d{1,6}$/.test(v) || Number(v) < 1) errors.volume = copy.weekends.volumeInvalid
  return Object.keys(errors).length === 0
}

/** Where a refusal of the database belongs. */
function placeRefusal(sentence: string) {
  if (sentence === translateAdminError('admin_weekend_location_invalid')) errors.location = sentence
  else if (sentence === translateAdminError('admin_weekend_dates_invalid')) errors.endsOn = sentence
  else if (
    sentence === translateAdminError('admin_weekend_volume_taken') ||
    sentence === translateAdminError('admin_weekend_volume_invalid')
  )
    errors.volume = sentence
  else errors.form = sentence
}

async function submit() {
  if (busy.value || !check()) return
  busy.value = true
  const result = await store.saveWeekend({
    id: props.weekend?.id ?? null,
    startsOn: startsOn.value,
    endsOn: endsOn.value,
    location: location.value.trim(),
    volume: Number(volume.value),
    // Retiring and restoring an existing weekend has its own action (and question) below the form.
    isActive: props.weekend ? props.weekend.isActive : isActive.value,
  })
  busy.value = false
  if (result.error !== null) return placeRefusal(result.error)
  savedNote.value = true
  emit('saved', result.data)
}
</script>

<template>
  <form class="flex flex-col gap-md" novalidate data-testid="weekendForm" @submit.prevent="submit">
    <ErrorBanner v-if="errors.form" data-testid="weekendForm.error">{{ errors.form }}</ErrorBanner>

    <UiField
      id="weekend-volume"
      v-model="volume"
      inputmode="numeric"
      autocomplete="off"
      :label="copy.weekends.volumeLabel"
      :placeholder="copy.weekends.volumePlaceholder"
      :hint="weekend ? copy.weekends.volumeHint : copy.weekends.volumeHintNew"
      :error="errors.volume"
      error-testid="weekendForm.volumeError"
      maxlength="6"
      data-testid="weekendForm.volume"
    />

    <div class="grid grid-cols-2 gap-md">
      <UiField
        id="weekend-start"
        v-model="startsOn"
        type="date"
        class="orga-date figures"
        :class="{ 'orga-date-empty': !startsOn }"
        :label="copy.weekends.startLabel"
        :error="errors.startsOn"
        error-testid="weekendForm.startError"
        data-testid="weekendForm.start"
      />
      <UiField
        id="weekend-end"
        v-model="endsOn"
        type="date"
        class="orga-date figures"
        :class="{ 'orga-date-empty': !endsOn }"
        :min="startsOn || undefined"
        :label="copy.weekends.endLabel"
        :error="errors.endsOn"
        error-testid="weekendForm.endError"
        data-testid="weekendForm.end"
      />
    </div>
    <UiField
      id="weekend-location"
      v-model="location"
      :label="copy.weekends.locationLabel"
      :placeholder="copy.weekends.locationPlaceholder"
      :error="errors.location"
      error-testid="weekendForm.locationError"
      maxlength="80"
      autocapitalize="words"
      data-testid="weekendForm.location"
    />

    <!-- Only a new weekend picks it here; an existing one is ended (and restored) below, with a question. -->
    <div v-if="!weekend" class="flex flex-col gap-sm">
      <UiRowGroup>
        <UiSwitchRow v-model="isActive" :label="copy.weekends.activeLabel" aria-describedby="weekend-active-hint" testid="weekendForm.active" />
      </UiRowGroup>
      <p id="weekend-active-hint" class="text-caption text-ink-muted">{{ copy.weekends.activeHint }}</p>
    </div>

    <UiButton v-if="dirty" type="submit" block :aria-busy="busy" :disabled="busy" data-testid="weekendForm.save">
      {{ weekend ? copy.save : copy.weekends.create }}
    </UiButton>
    <p v-if="savedNote && weekend" class="text-center text-caption text-ink-muted" role="status" data-testid="weekendForm.saved">
      {{ copy.saved }}
    </p>
  </form>
</template>
