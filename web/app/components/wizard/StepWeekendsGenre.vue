<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { checkGenres } from '~/data/checks'
import { GENRE_OTHER_MAX, GENRES, GENRES_MAX, type Genre } from '~/data/profile'
import { useWizardStore } from '~/stores/wizard'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Step 3, "Wochenenden & Genres" (SPEC.md §4.2, fields 3 and 5): both are
 * taps, so they share a screen. Weekends are a multi-select of the active
 * retreat weekends (at least one), the genres a multi-select of one to three
 * (a fourth tap changes nothing and says so); "Andere" asks for her own word.
 * The host (Gastgeberin) is at every weekend: one line instead of the picker,
 * nothing to pick, and her weekends are not sent.
 */
const props = defineProps<{ mode: WizardMode }>()

const wizard = useWizardStore()
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'weekends-genre', props.mode, errors)

const start = wizard.formValues('weekends-genre', props.mode)
const selected = ref<string[]>(start.weekendIds)
const genres = ref<Genre[]>(start.genres)
const genreOther = ref(start.genreOther)

if (props.mode === 'wizard') {
  watch([selected, genres, genreOther], () =>
    wizard.edit('weekends-genre', {
      weekendIds: selected.value,
      genres: genres.value,
      genreOther: genreOther.value,
    }),
  )
}

onMounted(() => {
  // Fetched when the wizard opened; again if that failed (offline then). The host needs none.
  if (!wizard.isHost && (!wizard.weekendsLoaded || wizard.weekendsError)) wizard.loadWeekends()
})

function toggleWeekend(id: string) {
  delete errors.weekends
  selected.value = selected.value.includes(id)
    ? selected.value.filter((other) => other !== id)
    : [...selected.value, id]
}

// Set by a tap on a fourth genre; the hint line says it calmly (not an error) until the choice changes.
const limitReached = ref(false)
const hasOther = computed(() => genres.value.includes('andere'))

function toggleGenre(key: Genre) {
  if (genres.value.includes(key)) {
    genres.value = genres.value.filter((other) => other !== key)
    limitReached.value = false
    delete errors.genres
    if (key === 'andere') delete errors.genreOther
    return
  }
  if (genres.value.length >= GENRES_MAX) {
    limitReached.value = true
    return
  }
  limitReached.value = false
  delete errors.genres
  genres.value = [...genres.value, key]
  // A tap on "Andere" asks for her own word right away; the field opens below
  // the fold.
  if (key === 'andere') {
    nextTick(() => {
      const field = document.getElementById('wizard-genre-other')
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      field?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' })
      field?.focus({ preventScroll: true })
    })
  }
}

// The weekends a member can still pick; retired ones she is linked to stay
// linked on their own and are not shown.
const shownSelected = computed(() =>
  selected.value.filter((id) => wizard.weekends.some((weekend) => weekend.id === id)),
)

const dateFormat = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })
const when = (startsOn: string) => dateFormat.format(new Date(`${startsOn}T12:00:00`))

function save(): boolean {
  clear()
  if (props.mode === 'wizard' && !wizard.isHost) {
    if (shownSelected.value.length === 0) errors.weekends = copy.weekendsGenre.weekendsMissing
  }
  // A profile never goes below one genre, in the wizard or in edit mode.
  if (genres.value.length === 0) errors.genres = copy.weekendsGenre.genreMissing
  // "Andere" needs her own word, at most 40 characters (the database's rules).
  add(checkGenres(genres.value, genreOther.value))
  if (any()) return false

  const values = {
    weekendIds: shownSelected.value,
    genres: genres.value,
    genreOther: genreOther.value,
  }
  // Without the catalogue every selection would look retired and be sent as
  // none, which would unlink them all. The host sends no weekends at all.
  if (!wizard.isHost && (!wizard.weekendsLoaded || wizard.weekendsError)) {
    errors.weekends = wizard.weekendsError ?? copy.weekendsGenre.weekendsPending
    return false
  }
  if (props.mode === 'wizard') {
    wizard.submit('weekends-genre', values)
    return true
  }
  return take(wizard.submitEdit('weekends-genre', values))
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
      <p v-if="wizard.isHost" class="text-body text-ink-muted" data-testid="wizardWeekends.host">
        {{ copy.weekendsGenre.weekendsHost }}
      </p>
      <p v-else-if="wizard.weekendsError" class="text-caption text-error" role="alert">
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
        role="group"
        aria-labelledby="wizard-genre-label"
        aria-describedby="wizard-genre-hint"
      >
        <button
          v-for="key in GENRES"
          :key="key"
          type="button"
          class="rounded-pill focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          :aria-pressed="genres.includes(key)"
          :data-testid="`wizardWeekends.genre.${key}`"
          @click="toggleGenre(key)"
        >
          <AppChip :selected="genres.includes(key)">{{ copy.genres[key] }}</AppChip>
        </button>
      </div>
      <!-- One line for hint and refusal, like a TextField's: the error replaces the hint, and a fourth
           tap only says the limit again, in ink rather than red. -->
      <p
        v-if="errors.genres"
        id="wizard-genre-hint"
        class="text-caption text-error"
        role="alert"
        data-testid="wizardWeekends.genreError"
      >
        {{ errors.genres }}
      </p>
      <p
        v-else
        id="wizard-genre-hint"
        class="text-caption"
        :class="limitReached ? 'text-ink' : 'text-ink-faint'"
        aria-live="polite"
        data-testid="wizardWeekends.genreHint"
      >
        {{ limitReached ? copy.weekendsGenre.genreLimit : copy.weekendsGenre.genreHint }}
      </p>

      <div v-if="hasOther" class="mt-sm">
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
