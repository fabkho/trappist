<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { checkAbout } from '~/data/checks'
import { ageFrom, birthDateInRange, birthDateRange, NAME_MAX, parseIsoDate, type Place } from '~/data/profile'
import { useWizardStore, type City } from '~/stores/wizard'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Step 1, "Über dich": name, date of birth and the city (SPEC.md §4.2, fields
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
const birthDate = ref(start.birthDate)
const picked = ref<Place | null>(start.city)
const query = ref(picked.value?.name ?? '')
useLiveForm('about', props.mode, () => ({ name: name.value, birthDate: birthDate.value, city: picked.value }))

// Every change is kept on the device at once (wizard): a killed app loses nothing.
if (props.mode === 'wizard') {
  watch([name, birthDate, picked], () =>
    wizard.edit('about', { name: name.value, birthDate: birthDate.value, city: picked.value }),
  )
}

// A sentence under a field goes as soon as she changes what it was about.
watch(name, () => delete errors.name)
watch(birthDate, () => delete errors.birthDate)

const range = birthDateRange()
const age = computed(() => (birthDateInRange(birthDate.value) ? ageFrom(birthDate.value) : null))

// ------------------------------------------------------------ the city search

const results = ref<City[]>([])
const searching = ref(false)
const searchError = ref<string | null>(null)
const listOpen = ref(false)
const active = ref(-1)
let timer: ReturnType<typeof setTimeout> | undefined
let controller: AbortController | null = null

// Geoapify answers in tens of milliseconds; a short pause still spares a request per letter.
const DEBOUNCE_MS = 150
const cityField = useTemplateRef<HTMLElement>('cityField')

function onQuery() {
  // Typing over a picked city un-picks it: what is in the field is a search now.
  if (picked.value && query.value !== picked.value.name) picked.value = null
  delete errors.city
  searchError.value = null
  active.value = -1
  clearTimeout(timer)
  controller?.abort()
  if (query.value.trim().length < 2) {
    results.value = []
    listOpen.value = false
    searching.value = false
    return
  }
  searching.value = true
  if (!listOpen.value) {
    listOpen.value = true
    // The answers open under the field; on a phone the keyboard covers the
    // lower half, so the field moves up to make room for them.
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    nextTick(() =>
      cityField.value?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' }),
    )
  }
  timer = setTimeout(search, DEBOUNCE_MS)
}

async function search() {
  controller = new AbortController()
  const own = controller
  const result = await wizard.findCities(query.value, own.signal)
  if (own.signal.aborted) return
  searching.value = false
  searchError.value = result.error
  results.value = result.data ?? []
}

function pick(city: City) {
  // A search still waiting or under way would otherwise reopen the list.
  clearTimeout(timer)
  controller?.abort()
  searching.value = false
  picked.value = { name: city.name, lat: city.lat, lng: city.lng }
  query.value = city.name
  results.value = []
  listOpen.value = false
  delete errors.city
}

function onKeydown(event: KeyboardEvent) {
  if (!listOpen.value || results.value.length === 0) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    active.value = (active.value + 1) % results.value.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    active.value = (active.value - 1 + results.value.length) % results.value.length
  } else if (event.key === 'Enter' && active.value >= 0) {
    event.preventDefault()
    pick(results.value[active.value]!)
  } else if (event.key === 'Escape') {
    listOpen.value = false
  }
}

// Options are picked with mousedown prevented, so a blur means she left the field.
function onBlur() {
  listOpen.value = false
}

onBeforeUnmount(() => {
  clearTimeout(timer)
  controller?.abort()
})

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
  // The database's own rules (length, 18 to 99), checked here first.
  add(checkAbout({ name: trimmed, birthDate: dateShaped ? dateText : null }))
  return !any()
}

function save(): boolean {
  if (!check() || !picked.value) return false
  const values = { name: name.value.trim(), birthDate: birthDate.value.trim(), city: picked.value }
  if (props.mode === 'wizard') {
    wizard.submit('about', values)
    return true
  }
  // Edit mode: queued and shown at once; an empty field is the database's to refuse, later.
  return take(wizard.submitEdit('about', values))
}

// `check` for Profil bearbeiten's Über dich, which checks this form and her words before saving either.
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

    <div ref="cityField" class="flex scroll-mt-md flex-col gap-xs">
      <label for="wizard-city" class="text-footnote text-ink-faint">{{ copy.about.cityLabel }}</label>

      <div class="relative">
        <span class="pointer-events-none absolute inset-y-0 left-0 flex items-center pb-xs" :class="picked ? 'text-accent' : 'text-ink-faint'">
          <UiIcon :name="picked ? 'check' : 'search'" :size="18" />
        </span>
        <input
          id="wizard-city"
          v-model="query"
          type="text"
          role="combobox"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="search"
          aria-autocomplete="list"
          :aria-controls="listOpen ? 'wizard-city-results' : undefined"
          :aria-expanded="listOpen"
          :aria-activedescendant="active >= 0 ? `wizard-city-${active}` : undefined"
          :aria-invalid="errors.city ? true : undefined"
          :aria-describedby="errors.city ? 'wizard-city-error' : 'wizard-city-hint'"
          :placeholder="copy.about.cityPlaceholder"
          class="min-h-(--size-touch) w-full border-b-(length:--stroke-rule) bg-transparent pb-xs pl-xl text-input text-ink caret-accent outline-none transition-colors duration-(--duration-quick) ease-standard placeholder:text-ink-faint"
          :class="errors.city ? 'border-error' : 'border-hairline-strong focus:border-accent'"
          data-testid="wizardAbout.city"
          @input="onQuery"
          @keydown="onKeydown"
          @blur="onBlur"
          @focus="listOpen = results.length > 0"
        />
      </div>

      <!-- The search's answers, one place per row: the name, and the region that tells two places
           of the same name apart. -->
      <div v-if="listOpen" class="mt-xs flex flex-col gap-xs">
        <UiRowGroup>
          <p v-if="searching" class="px-inset py-ms text-caption text-ink-faint" role="status">
            {{ copy.about.citySearching }}
          </p>
          <p
            v-if="!searching && searchError"
            class="px-inset py-ms text-caption text-error"
            role="alert"
            data-testid="wizardAbout.searchError"
          >
            {{ searchError }}
          </p>
          <p v-else-if="!searching && results.length === 0" class="px-inset py-ms text-caption text-ink-muted" role="status">
            {{ copy.about.cityNone }}
          </p>
          <ul id="wizard-city-results" role="listbox" :aria-label="copy.about.cityLabel" class="list-none p-0">
            <li
              v-for="(city, index) in results"
              :id="`wizard-city-${index}`"
              :key="`${city.name}|${city.region}`"
              role="option"
              :aria-selected="index === active"
              class="city-row relative flex min-h-(--size-row) cursor-pointer items-center gap-ms px-inset"
              :class="index === active ? 'bg-fill-strong' : 'hover:bg-fill'"
              data-testid="wizardAbout.cityResult"
              @mousedown.prevent
              @click="pick(city)"
            >
              <UiIcon name="map" :size="18" class="text-ink-faint" />
              <span class="flex min-w-0 flex-1 flex-col py-sm">
                <span class="truncate text-body text-ink">{{ city.name }}</span>
                <span v-if="city.region" class="truncate text-caption text-ink-faint">{{ city.region }}</span>
              </span>
            </li>
          </ul>
        </UiRowGroup>
        <!-- Both services ask to be named wherever their answers are shown. -->
        <p
          v-if="results.length > 0 && wizard.cityProvider"
          class="text-footnote text-ink-faint"
          data-testid="wizardAbout.attribution"
        >
          {{ copy.about.attribution }}
          <a
            v-if="wizard.cityProvider === 'geoapify'"
            href="https://www.geoapify.com/"
            target="_blank"
            rel="noopener"
            class="underline underline-offset-2"
            @mousedown.prevent
            >© Geoapify</a
          ><a
            v-else
            href="https://photon.komoot.io/"
            target="_blank"
            rel="noopener"
            class="underline underline-offset-2"
            @mousedown.prevent
            >© Photon</a
          >
          ·
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener"
            class="underline underline-offset-2"
            @mousedown.prevent
            >© OpenStreetMap</a
          >
        </p>
      </div>

      <p v-if="errors.city" id="wizard-city-error" class="text-footnote text-error" data-testid="wizardAbout.cityError">
        {{ errors.city }}
      </p>
      <p v-else id="wizard-city-hint" class="text-footnote text-ink-faint">
        {{ copy.about.cityHint }}
      </p>
    </div>
  </div>
</template>

<style scoped>
/* The rows' hairline divider, inset under the text (UiRow's). */
.city-row + .city-row::before {
  position: absolute;
  top: 0;
  right: 0;
  left: var(--spacing-inset);
  height: var(--stroke-hairline);
  background-color: var(--color-hairline);
  content: '';
}
</style>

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
