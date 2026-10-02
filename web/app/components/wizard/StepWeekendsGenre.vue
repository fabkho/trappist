<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { GENRE_OTHER_MAX, GENRES, type Genre } from '~/data/profile'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Step 3, "Wochenenden & Genre" (SPEC.md §4.2, fields 3 and 5): both are
 * taps, so they share a screen. Weekends are a multi-select of the active
 * retreat weekends (at least one), the genre a single choice; "Andere" asks
 * for her own word.
 */
const props = defineProps<{ mode: WizardMode }>()

const profileStore = useProfileStore()
const wizard = useWizardStore()
const { errors, clear, take, any } = useWizardErrors()

const stored = profileStore.profile
const selected = ref<string[]>([...(stored?.weekendIds ?? [])])
const genre = ref<Genre | null>(stored?.genre ?? null)
const genreOther = ref(stored?.genreOther ?? '')

onMounted(() => {
  if (!wizard.weekendsLoaded) wizard.loadWeekends()
})

function toggleWeekend(id: string) {
  delete errors.weekends
  selected.value = selected.value.includes(id)
    ? selected.value.filter((other) => other !== id)
    : [...selected.value, id]
}

function pickGenre(key: Genre, reveal = true) {
  delete errors.genre
  delete errors.genreOther
  const opensOther = reveal && key === 'andere' && genre.value !== 'andere'
  genre.value = key
  // A tap on "Andere" asks for her own word right away; the field opens below
  // the fold. Arrowing through the group only moves the choice.
  if (opensOther) {
    nextTick(() => {
      const field = document.getElementById('wizard-genre-other')
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      field?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
      field?.focus({ preventScroll: true })
    })
  }
}

// The genres are one radio group: one tab stop, arrow keys move and pick.
const genreButtons = ref<HTMLButtonElement[]>([])
function onGenreKey(event: KeyboardEvent, index: number) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
  if (!step) return
  event.preventDefault()
  const next = (index + step + GENRES.length) % GENRES.length
  pickGenre(GENRES[next]!, false)
  genreButtons.value[next]?.focus()
}
const genreTabStop = computed(() => (genre.value ? GENRES.indexOf(genre.value) : 0))

// The weekends a member can still pick; retired ones she is linked to stay
// linked on their own and are not shown.
const shownSelected = computed(() =>
  selected.value.filter((id) => wizard.weekends.some((weekend) => weekend.id === id)),
)

const dateFormat = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })
const when = (startsOn: string) => dateFormat.format(new Date(`${startsOn}T12:00:00`))

async function save(): Promise<boolean> {
  clear()
  if (props.mode === 'wizard') {
    if (shownSelected.value.length === 0) errors.weekends = copy.weekendsGenre.weekendsMissing
    if (!genre.value) errors.genre = copy.weekendsGenre.genreMissing
    if (any()) return false
  }
  return take(
    await wizard.saveWeekendsAndGenre({
      weekendIds: shownSelected.value,
      genre: genre.value,
      genreOther: genreOther.value,
    }),
  )
}

defineExpose<StepHandle>({ save })
</script>

<template>
  <div class="flex flex-col gap-lg">
    <ErrorBanner v-if="errors.form" data-testid="wizardWeekends.error">{{
      errors.form
    }}</ErrorBanner>

    <section class="flex flex-col gap-sm">
      <FieldLabel id="wizard-weekends-label">{{ copy.weekendsGenre.weekendsLabel }}</FieldLabel>
      <p v-if="wizard.weekendsError" class="text-caption text-error" role="alert">
        {{ wizard.weekendsError }}
      </p>
      <p
        v-else-if="wizard.weekendsLoaded && wizard.weekends.length === 0"
        class="text-body text-ink-muted"
        data-testid="wizardWeekends.none"
      >
        {{ copy.weekendsGenre.weekendsNone }}
      </p>
      <div
        v-else
        class="flex flex-wrap gap-sm"
        role="group"
        aria-labelledby="wizard-weekends-label"
        :aria-describedby="errors.weekends ? 'wizard-weekends-error' : undefined"
      >
        <button
          v-for="weekend in wizard.weekends"
          :key="weekend.id"
          type="button"
          class="max-w-full rounded-pill text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          :aria-pressed="selected.includes(weekend.id)"
          :aria-label="`${weekend.title}, ${when(weekend.startsOn)}`"
          data-testid="wizardWeekends.weekend"
          @click="toggleWeekend(weekend.id)"
        >
          <AppChip :selected="selected.includes(weekend.id)" class="max-w-full">
            <span class="truncate">{{ weekend.title }}</span>
          </AppChip>
        </button>
      </div>
      <p
        v-if="errors.weekends"
        id="wizard-weekends-error"
        class="text-caption text-error"
        data-testid="wizardWeekends.weekendsError"
      >
        {{ errors.weekends }}
      </p>
    </section>

    <section class="flex flex-col gap-sm">
      <FieldLabel id="wizard-genre-label">{{ copy.weekendsGenre.genreLabel }}</FieldLabel>
      <div
        class="flex flex-wrap gap-sm"
        role="radiogroup"
        aria-labelledby="wizard-genre-label"
        :aria-describedby="errors.genre ? 'wizard-genre-error' : undefined"
      >
        <button
          v-for="(key, index) in GENRES"
          :key="key"
          ref="genreButtons"
          type="button"
          role="radio"
          :tabindex="index === genreTabStop ? 0 : -1"
          class="rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          :aria-checked="genre === key"
          :data-testid="`wizardWeekends.genre.${key}`"
          @click="pickGenre(key)"
          @keydown="onGenreKey($event, index)"
        >
          <AppChip :selected="genre === key">{{ copy.genres[key] }}</AppChip>
        </button>
      </div>
      <p
        v-if="errors.genre"
        id="wizard-genre-error"
        class="text-caption text-error"
        data-testid="wizardWeekends.genreError"
      >
        {{ errors.genre }}
      </p>

      <div v-if="genre === 'andere'" class="mt-sm">
        <TextField
          id="wizard-genre-other"
          v-model="genreOther"
          :label="copy.weekendsGenre.otherLabel"
          :placeholder="copy.weekendsGenre.otherPlaceholder"
          :error="errors.genreOther"
          error-testid="wizardWeekends.otherError"
          :maxlength="GENRE_OTHER_MAX"
          enterkeyhint="done"
          data-testid="wizardWeekends.other"
        />
      </div>
    </section>
  </div>
</template>
