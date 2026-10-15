<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import type { Place } from '~/data/profile'
import { useWizardStore, type City } from '~/stores/wizard'

/**
 * The city search of Über dich, on its own so the wizard's step and Profil bearbeiten's Wohnort sheet share it:
 * a field, the places the search finds one per row (name and region), and who answered. The city is a search,
 * never a GPS fix, and only a picked result counts (`v-model` is the picked place, null while she types).
 * The results are tapped, not dragged: `data-no-swipe` keeps a sheet's swipe-down from taking the tap.
 * `error` is the sentence under the field; `edit` says she changed what it was about, so the page can drop it.
 *
 * The keyboard (r8): the answers open straight under the field and the field scrolls to the top of what it
 * sits in, so the first rows are the ones in view. On a page (`room`: the wizard) the field adds the keyboard's
 * height as room under itself while it has the keyboard, so the page can scroll the field up that far, and the
 * top bar's buttons do not cover its label. (A sheet needs none: it ends on the keyboard.)
 *
 * Zweiter Ort (Testrunde 10): a form may carry two of these. `testid`/`name` name the field's ids and test ids
 * (`wizardAbout.city`/`wizard-city` for the Wohnort, `wizardAbout.city2`/`wizard-city2` for the second place),
 * `label`/`placeholder`/`hint` its words, and `removable` adds „Entfernen“ in the label row — the form hears
 * `remove` and takes the field away (its write then clears the stored second place).
 */
const props = defineProps<{
  error?: string
  room?: boolean
  /** The prefix of the test ids and the base of the field's ids: `wizardAbout` (`wizardAbout.city`, `wizard-city`). */
  testid?: string
  /** Which of the form's two places this field is: `city` (Wohnort) or `city2` (Zweiter Ort). It names the ids. */
  name?: string
  /** The label over the field; „Wohnort“ without one. */
  label?: string
  placeholder?: string
  /** The sentence under the field while there is nothing to refuse; the wizard's hint without one. */
  hint?: string
  /** The second, optional place: the field carries „Entfernen“ in its label row (the form hears `remove`). */
  removable?: boolean
}>()
const emit = defineEmits<{ edit: []; remove: [] }>()
const picked = defineModel<Place | null>({ required: true })

const wizard = useWizardStore()
const query = ref(picked.value?.name ?? '')

// The field's own ids and test ids: the Wohnort keeps the wizard's (`wizard-city`, `wizardAbout.city`), the
// second place names its own (`wizard-city2`, `wizardAbout.city2`), so two fields on a page never share one.
const prefix = computed(() => props.testid ?? 'wizardAbout')
const field = computed(() => props.name ?? 'city')
const testid = computed(() => `${prefix.value}.${field.value}`)
const baseId = computed(() => `wizard-${field.value}`)
const labelText = computed(() => props.label ?? copy.about.cityLabel)
const hintText = computed(() => props.hint ?? copy.about.cityHint)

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

const focused = ref(false)
const { inset: keyboard } = useKeyboardViewport(() => Boolean(props.room) && focused.value)
const keyboardRoom = computed(() => (keyboard.value > 0 ? `${keyboard.value}px` : undefined))

function onQuery() {
  // Typing over a picked city un-picks it: what is in the field is a search now.
  if (picked.value && query.value !== picked.value.name) picked.value = null
  emit('edit')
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
  emit('edit')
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

// Options are picked with mousedown prevented, so a blur means she left the field. The list goes a
// moment later: in a sheet it is most of the sheet's height, and a sheet that shrinks between the
// finger going down and coming up (on Abbrechen or Sichern, which sit at its top) loses that tap.
const LEAVE_MS = 200
let leaving: ReturnType<typeof setTimeout> | undefined
function onBlur() {
  focused.value = false
  clearTimeout(leaving)
  leaving = setTimeout(() => (listOpen.value = false), LEAVE_MS)
}
function onFocus() {
  focused.value = true
  clearTimeout(leaving)
  listOpen.value = results.value.length > 0
}

onBeforeUnmount(() => {
  clearTimeout(timer)
  clearTimeout(leaving)
  controller?.abort()
})
</script>

<template>
  <div ref="cityField" class="city-field flex scroll-mt-md flex-col gap-xs" :class="room && 'room'">
    <!-- The label row: the field's name and, for the optional second place, the way back out. -->
    <span class="flex items-baseline justify-between gap-md">
      <label :for="baseId" class="text-footnote text-ink-faint">{{ labelText }}</label>
      <button
        v-if="removable"
        type="button"
        class="text-footnote text-ink-faint underline underline-offset-2"
        :data-testid="`${prefix}.${field}Remove`"
        @click="emit('remove')"
      >
        {{ copy.about.cityRemove }}
      </button>
    </span>

    <div class="relative">
      <span class="pointer-events-none absolute inset-y-0 left-0 flex items-center pb-xs" :class="picked ? 'text-accent' : 'text-ink-faint'">
        <UiIcon :name="picked ? 'check' : 'search'" :size="18" />
      </span>
      <input
        :id="baseId"
        v-model="query"
        type="text"
        role="combobox"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
        enterkeyhint="search"
        aria-autocomplete="list"
        :aria-controls="listOpen ? `${baseId}-results` : undefined"
        :aria-expanded="listOpen"
        :aria-activedescendant="active >= 0 ? `${baseId}-${active}` : undefined"
        :aria-invalid="error ? true : undefined"
        :aria-describedby="error ? `${baseId}-error` : `${baseId}-hint`"
        :placeholder="placeholder ?? copy.about.cityPlaceholder"
        class="min-h-(--size-touch) w-full border-b-(length:--stroke-rule) bg-transparent pb-xs pl-xl text-input text-ink caret-accent outline-none transition-colors duration-(--duration-quick) ease-standard placeholder:text-ink-faint"
        :class="error ? 'border-error' : 'border-hairline-strong focus:border-accent'"
        :data-testid="testid"
        @input="onQuery"
        @keydown="onKeydown"
        @blur="onBlur"
        @focus="onFocus"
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
          :data-testid="`${prefix}.searchError`"
        >
          {{ searchError }}
        </p>
        <p v-else-if="!searching && results.length === 0" class="px-inset py-ms text-caption text-ink-muted" role="status">
          {{ copy.about.cityNone }}
        </p>
        <ul :id="`${baseId}-results`" role="listbox" data-no-swipe :aria-label="labelText" class="list-none p-0">
          <li
            v-for="(city, index) in results"
            :id="`${baseId}-${index}`"
            :key="`${city.name}|${city.region}`"
            role="option"
            :aria-selected="index === active"
            class="city-row relative flex min-h-(--size-row) cursor-pointer items-center gap-ms px-inset"
            :class="index === active ? 'bg-fill-strong' : 'hover:bg-fill'"
            :data-testid="`${testid}Result`"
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
      <!-- Both services ask to be named wherever their answers are shown. -->
      <p
        v-if="results.length > 0 && wizard.cityProvider"
        class="text-footnote text-ink-faint"
        :data-testid="`${prefix}.attribution`"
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

    <p v-if="error" :id="`${baseId}-error`" class="text-footnote text-error" :data-testid="`${testid}Error`">
      {{ error }}
    </p>
    <p v-else :id="`${baseId}-hint`" class="text-footnote text-ink-faint">
      {{ hintText }}
    </p>
    <!-- Room for the page to scroll the field up (`room`). -->
    <div v-if="keyboardRoom" :style="{ height: keyboardRoom }" aria-hidden="true" :data-testid="`${prefix}.keyboardRoom`" />
  </div>
</template>

<style scoped>
/* On a page the top bar's buttons float over the first inch: the label stops under them. */
.city-field.room {
  scroll-margin-top: calc(var(--bar-top) + var(--size-touch) + var(--spacing-md));
}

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

