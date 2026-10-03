<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import { translateAdminError, type AdminWeekend } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'

// The weekend's form (create and edit, SPEC.md §4.6, #24): Titel, Beginn, Ende,
// Ort under ruled field labels, and for a new one whether it is offered right
// away (Aktiv). The device checks what is missing and the database's own
// rules (2–80 characters, the end not before the start) with the data layer's
// sentences, field by field; the database checks them again and its refusal
// lands under the field it is about. Saved through `admin.saveWeekend`.
const props = defineProps<{ weekend?: AdminWeekend | null }>()
const emit = defineEmits<{ saved: [id: string] }>()

const store = useOrgaContentStore()

const title = ref(props.weekend?.title ?? '')
const startsOn = ref(props.weekend?.startsOn ?? '')
const endsOn = ref(props.weekend?.endsOn ?? '')
const location = ref(props.weekend?.location ?? '')
const isActive = ref(props.weekend?.isActive ?? true)

type Field = 'title' | 'startsOn' | 'endsOn' | 'location' | 'form'
const errors = reactive<Partial<Record<Field, string>>>({})
const busy = ref(false)
const savedNote = ref(false)

watch(title, () => delete errors.title)
watch(location, () => delete errors.location)
watch([startsOn, endsOn], () => {
  delete errors.startsOn
  delete errors.endsOn
})
watch([title, startsOn, endsOn, location, isActive], () => (savedNote.value = false))

// The database's lengths, with its sentences (`admin_weekend_*`).
const lengthOk = (value: string) => value.length >= 2 && value.length <= 80

function check(): boolean {
  for (const key of Object.keys(errors) as Field[]) delete errors[key]
  const t = title.value.trim()
  const l = location.value.trim()
  if (!t) errors.title = copy.weekends.titleMissing
  else if (!lengthOk(t)) errors.title = translateAdminError('admin_weekend_title_invalid')
  if (!startsOn.value) errors.startsOn = copy.weekends.startMissing
  if (!endsOn.value) errors.endsOn = copy.weekends.endMissing
  else if (startsOn.value && endsOn.value < startsOn.value) errors.endsOn = translateAdminError('admin_weekend_dates_invalid')
  if (!l) errors.location = copy.weekends.locationMissing
  else if (!lengthOk(l)) errors.location = translateAdminError('admin_weekend_location_invalid')
  return Object.keys(errors).length === 0
}

/** Where a refusal of the database belongs. */
function placeRefusal(sentence: string) {
  if (sentence === translateAdminError('admin_weekend_title_invalid')) errors.title = sentence
  else if (sentence === translateAdminError('admin_weekend_location_invalid')) errors.location = sentence
  else if (sentence === translateAdminError('admin_weekend_dates_invalid')) errors.endsOn = sentence
  else errors.form = sentence
}

async function submit() {
  if (busy.value || !check()) return
  busy.value = true
  const result = await store.saveWeekend({
    id: props.weekend?.id ?? null,
    title: title.value.trim(),
    startsOn: startsOn.value,
    endsOn: endsOn.value,
    location: location.value.trim(),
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

    <TextField
      id="weekend-title"
      v-model="title"
      :label="copy.weekends.titleLabel"
      :placeholder="copy.weekends.titlePlaceholder"
      :error="errors.title"
      error-testid="weekendForm.titleError"
      maxlength="80"
      autocapitalize="sentences"
      data-testid="weekendForm.title"
    />
    <div class="grid grid-cols-2 gap-sm">
      <TextField
        id="weekend-start"
        v-model="startsOn"
        type="date"
        :label="copy.weekends.startLabel"
        :error="errors.startsOn"
        error-testid="weekendForm.startError"
        data-testid="weekendForm.start"
      />
      <TextField
        id="weekend-end"
        v-model="endsOn"
        type="date"
        :min="startsOn || undefined"
        :label="copy.weekends.endLabel"
        :error="errors.endsOn"
        error-testid="weekendForm.endError"
        data-testid="weekendForm.end"
      />
    </div>
    <TextField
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
    <div v-if="!weekend" class="flex flex-col gap-xs">
      <AppCard flush>
        <label for="weekend-active" class="flex min-h-(--size-row-min) cursor-pointer items-center gap-md px-card py-sm">
          <span class="flex-1 text-body text-ink">{{ copy.weekends.activeLabel }}</span>
          <SettingsSwitch id="weekend-active" v-model="isActive" aria-describedby="weekend-active-hint" data-testid="weekendForm.active" />
        </label>
      </AppCard>
      <p id="weekend-active-hint" class="px-xs text-caption text-ink-faint">{{ copy.weekends.activeHint }}</p>
    </div>

    <AppButton type="submit" :busy="busy" data-testid="weekendForm.save">
      {{ weekend ? copy.save : copy.weekends.create }}
    </AppButton>
    <p v-if="savedNote && weekend" class="text-center text-caption text-ink-muted" role="status" data-testid="weekendForm.saved">
      {{ copy.saved }}
    </p>
  </form>
</template>
