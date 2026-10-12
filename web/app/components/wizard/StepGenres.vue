<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { checkGenres } from '~/data/checks'
import { OTHER_LABEL } from '~/copy/options'
import { OTHER_KEY } from '~/data/options'
import { GENRE_OTHER_MAX, type Genre } from '~/data/profile'
import { useOptionsStore } from '~/stores/options'
import { useWizardStore } from '~/stores/wizard'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * The genres step (SPEC.md §4.2, field 5; its key is still `weekends-genre`, the name the database knows it by).
 * A multi-select of any number of the Orga's genres, none included: the step can be skipped and there is no limit
 * to reach. "Andere" asks for her own word. Her weekends are not here: they come from her invite code, so they are
 * no choice of hers and stand on her profile. The genres are the Orga's list (`useOptionsStore`, read fresh when the
 * step opens); a genre the Orga removed that she still has stands after them, chosen, so she can keep it or let
 * it go.
 */
const props = defineProps<{ mode: WizardMode }>()

const wizard = useWizardStore()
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

if (props.mode === 'wizard') {
  watch([genres, genreOther], () =>
    wizard.edit('weekends-genre', {
      genres: genres.value,
      genreOther: genreOther.value,
    }),
  )
}

const hasOther = computed(() => genres.value.includes('andere'))

function toggleGenre(key: Genre) {
  delete errors.genres
  if (genres.value.includes(key)) {
    genres.value = genres.value.filter((other) => other !== key)
    if (key === 'andere') delete errors.genreOther
    return
  }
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

function save(): boolean {
  clear()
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
    <ErrorBanner v-if="errors.form" data-testid="wizardGenres.error">{{ errors.form }}</ErrorBanner>

    <section class="flex flex-col gap-ms">
      <h2 id="wizard-genre-label" class="eyebrow">{{ copy.genres.genreLabel }}</h2>
      <div class="flex flex-wrap gap-sm" role="group" aria-labelledby="wizard-genre-label" aria-describedby="wizard-genre-hint">
        <UiPill
          v-for="chip in chips"
          :key="chip.key"
          :pressed="genres.includes(chip.key)"
          :data-testid="`wizardGenres.genre.${chip.key}`"
          @click="toggleGenre(chip.key)"
        >
          {{ chip.label }}
        </UiPill>
      </div>
      <!-- One line for hint and refusal, like a field's: the error replaces the hint. -->
      <p
        v-if="errors.genres"
        id="wizard-genre-hint"
        class="text-footnote text-error"
        role="alert"
        data-testid="wizardGenres.genreError"
      >
        {{ errors.genres }}
      </p>
      <p v-else id="wizard-genre-hint" class="text-footnote text-ink-faint" data-testid="wizardGenres.genreHint">
        {{ copy.genres.genreHint }}
      </p>

      <UiField
        v-if="hasOther"
        id="wizard-genre-other"
        v-model="genreOther"
        class="mt-sm"
        :label="copy.genres.otherLabel"
        :placeholder="copy.genres.otherPlaceholder"
        :error="errors.genreOther"
        error-testid="wizardGenres.otherError"
        :maxlength="GENRE_OTHER_MAX"
        enterkeyhint="done"
        data-testid="wizardGenres.other"
      />
    </section>
  </div>
</template>
