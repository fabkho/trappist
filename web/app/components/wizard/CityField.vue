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
 * sits in, so the first rows are the ones in view. A sheet (UiSheet) keeps the bottom of its body clear of
 * iOS 26's form accessory bar by itself; on a page (`room`: the wizard) the field adds that room under
 * itself while it has the keyboard — what the keyboard covers and the accessory bar after it — so the page
 * can scroll the field up that far, and the top bar's buttons do not cover its label.
 */
const props = defineProps<{ error?: string; room?: boolean }>()
const emit = defineEmits<{ edit: [] }>()
const picked = defineModel<Place | null>({ required: true })

const wizard = useWizardStore()
const query = ref(picked.value?.name ?? '')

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
const keyboardRoom = computed(() => (keyboard.value > 0 ? `calc(${keyboard.value}px + var(--size-keyboard-accessory))` : undefined))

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
        :aria-invalid="error ? true : undefined"
        :aria-describedby="error ? 'wizard-city-error' : 'wizard-city-hint'"
        :placeholder="copy.about.cityPlaceholder"
        class="min-h-(--size-touch) w-full border-b-(length:--stroke-rule) bg-transparent pb-xs pl-xl text-input text-ink caret-accent outline-none transition-colors duration-(--duration-quick) ease-standard placeholder:text-ink-faint"
        :class="error ? 'border-error' : 'border-hairline-strong focus:border-accent'"
        data-testid="wizardAbout.city"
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
          data-testid="wizardAbout.searchError"
        >
          {{ searchError }}
        </p>
        <p v-else-if="!searching && results.length === 0" class="px-inset py-ms text-caption text-ink-muted" role="status">
          {{ copy.about.cityNone }}
        </p>
        <ul id="wizard-city-results" role="listbox" data-no-swipe :aria-label="copy.about.cityLabel" class="list-none p-0">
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

    <p v-if="error" id="wizard-city-error" class="text-footnote text-error" data-testid="wizardAbout.cityError">
      {{ error }}
    </p>
    <p v-else id="wizard-city-hint" class="text-footnote text-ink-faint">
      {{ copy.about.cityHint }}
    </p>
    <!-- Room for the page to scroll the field up (`room`). -->
    <div v-if="keyboardRoom" :style="{ height: keyboardRoom }" aria-hidden="true" data-testid="wizardAbout.keyboardRoom" />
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

