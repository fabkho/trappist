<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { checkGenres } from '~/data/checks'
import { OTHER_LABEL } from '~/copy/options'
import { OTHER_KEY } from '~/data/options'
import { GENRE_OTHER_MAX, GENRES_MAX, type Genre } from '~/data/profile'
import { useOptionsStore } from '~/stores/options'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Step 3, "Wochenenden und Genres" (SPEC.md §4.2, fields 3 and 5). Her
 * weekends are read-only: they come from her invite code (and from the Orga),
 * so they stand first as chips with where they came from, or one calm line
 * when she has none. The genres are a multi-select of one to three (a fourth
 * tap changes nothing and says so); "Andere" asks for her own word. The host
 * (Gastgeberin) is at every weekend: one line instead. Another weekend's code
 * is redeemed on Profil bearbeiten itself (ProfileRedeemInvite), not here.
 * The genres are the Orga's list (`useOptionsStore`, read fresh when the step
 * opens); a genre the Orga removed that she still has stands after them, chosen,
 * so she can keep it or let it go.
 */
const props = defineProps<{ mode: WizardMode }>()

const wizard = useWizardStore()
const profileStore = useProfileStore()
/** Hers, newest first, as the database linked them; never edited here. */
const myWeekends = computed(() => profileStore.profile?.weekends ?? [])
const { errors, clear, take, add, any } = useWizardErrors()
useStepRefusal(() => 'weekends-genre', props.mode, errors)

const start = wizard.formValues('weekends-genre', props.mode)
const genres = ref<Genre[]>(start.genres)

const options = useOptionsStore()
onMounted(() => void options.refresh())
// What she had when the step opened decides which removed genres still stand here.
const chips = computed(() => [
  ...options.choices('genre', start.genres).map((o) => ({ key: o.key, label: o.label })),
  { key: OTHER_KEY, label: OTHER_LABEL },
])
const genreOther = ref(start.genreOther)
useLiveForm('weekends-genre', props.mode, () => ({ genres: genres.value, genreOther: genreOther.value }))

if (props.mode === 'wizard') {
  watch([genres, genreOther], () =>
    wizard.edit('weekends-genre', {
      genres: genres.value,
      genreOther: genreOther.value,
    }),
  )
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

const dateFormat = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' })
const when = (startsOn: string) => dateFormat.format(new Date(`${startsOn}T12:00:00`))

function save(): boolean {
  clear()
  // A profile never goes below one genre, in the wizard or in edit mode.
  if (genres.value.length === 0) errors.genres = copy.weekendsGenre.genreMissing
  // "Andere" needs her own word, at most 40 characters (the database's rules).
  add(checkGenres(genres.value, genreOther.value))
  if (any()) return false

  const values = {
    genres: genres.value,
    genreOther: genreOther.value,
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
  <div class="flex flex-col gap-xl">
    <ErrorBanner v-if="errors.form" data-testid="wizardWeekends.error">{{ errors.form }}</ErrorBanner>

    <!-- Read-only: her weekends come from her invite code and the Orga (SPEC.md §4.2). -->
    <section class="flex flex-col gap-sm" aria-labelledby="wizard-weekends-label">
      <h2 id="wizard-weekends-label" class="eyebrow">{{ copy.weekendsGenre.weekendsLabel }}</h2>
      <p v-if="wizard.isHost" class="text-body text-ink-muted" data-testid="wizardWeekends.host">
        {{ copy.weekendsGenre.weekendsHost }}
      </p>
      <template v-else-if="myWeekends.length">
        <UiRowGroup as="ul" data-testid="wizardWeekends.list">
          <li
            v-for="weekend in myWeekends"
            :key="weekend.id"
            class="weekend-item"
            :aria-label="`${weekend.title}, ${when(weekend.startsOn)}`"
            data-testid="wizardWeekends.weekend"
          >
            <UiRow :label="weekend.title" icon="calendar" />
          </li>
        </UiRowGroup>
        <p class="text-caption text-ink-muted" data-testid="wizardWeekends.source">
          {{ copy.weekendsGenre.weekendsSource }}
        </p>
      </template>
      <p v-else class="text-body text-ink-muted" data-testid="wizardWeekends.none">
        {{ mode === 'edit' ? copy.weekendsGenre.weekendsNoneEdit : copy.weekendsGenre.weekendsNone }}
      </p>
    </section>

    <!-- The genres: a choice of one to three; a fourth tap says the limit. -->
    <section class="flex flex-col gap-ms">
      <h2 id="wizard-genre-label" class="eyebrow">{{ copy.weekendsGenre.genreLabel }}</h2>
      <div class="flex flex-wrap gap-sm" role="group" aria-labelledby="wizard-genre-label" aria-describedby="wizard-genre-hint">
        <UiPill
          v-for="chip in chips"
          :key="chip.key"
          :pressed="genres.includes(chip.key)"
          :data-testid="`wizardWeekends.genre.${chip.key}`"
          @click="toggleGenre(chip.key)"
        >
          {{ chip.label }}
        </UiPill>
      </div>
      <!-- One line for hint and refusal, like a field's: the error replaces the hint, and a fourth
           tap only says the limit again, in ink rather than red. -->
      <p
        v-if="errors.genres"
        id="wizard-genre-hint"
        class="text-footnote text-error"
        role="alert"
        data-testid="wizardWeekends.genreError"
      >
        {{ errors.genres }}
      </p>
      <p
        v-else
        id="wizard-genre-hint"
        class="text-footnote"
        :class="limitReached ? 'text-ink' : 'text-ink-faint'"
        aria-live="polite"
        data-testid="wizardWeekends.genreHint"
      >
        {{ limitReached ? copy.weekendsGenre.genreLimit : copy.weekendsGenre.genreHint }}
      </p>

      <UiField
        v-if="hasOther"
        id="wizard-genre-other"
        v-model="genreOther"
        class="mt-sm"
        :label="copy.weekendsGenre.otherLabel"
        :placeholder="copy.weekendsGenre.otherPlaceholder"
        :error="errors.genreOther"
        error-testid="wizardWeekends.otherError"
        :maxlength="GENRE_OTHER_MAX"
        enterkeyhint="done"
        data-testid="wizardWeekends.other"
      />
    </section>

  </div>
</template>

<style scoped>
/* Each row stands in a list item, so UiRow's own divider (row after row) is drawn here. */
.weekend-item + .weekend-item {
  position: relative;
}
.weekend-item + .weekend-item::before {
  position: absolute;
  top: 0;
  right: 0;
  left: var(--spacing-inset);
  height: var(--stroke-hairline);
  background: var(--color-hairline-strong);
  content: '';
}
</style>
