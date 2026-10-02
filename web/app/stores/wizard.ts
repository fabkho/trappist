import { defineStore } from 'pinia'
import { wizardCopy } from '~/copy/wizard'
import { searchCities, type City } from '~/data/cities'
import {
  WIZARD_STEPS,
  type BookInput,
  type BookKind,
  type Completion,
  type Genre,
  type MissingField,
  type PassableStep,
  type Place,
  type Saved,
  type Weekend,
  type WizardStep,
} from '~/data/profile'
import { useProfileStore } from '~/stores/profile'

export type { City }

const NO_BACKEND: Saved = {
  error: 'Da ist etwas schiefgegangen. Bitte versuch es noch einmal.',
  field: null,
}

/** Which step fills in each piece `completeProfile()` can find missing. */
export const STEP_FOR_MISSING: Record<MissingField, PassableStep> = {
  name: 'about',
  birth_year: 'about',
  city: 'about',
  genres: 'weekends-genre',
  genre_other: 'weekends-genre',
  weekends: 'weekends-genre',
  top_books: 'top',
}

/** The step after `step` in the wizard's order (`done` after `bio`). */
export function stepAfter(step: PassableStep): WizardStep {
  return WIZARD_STEPS[WIZARD_STEPS.indexOf(step) + 1] ?? 'done'
}

/** The step before `step`, or null on the first. */
export function stepBefore(step: WizardStep): PassableStep | null {
  const index = WIZARD_STEPS.indexOf(step)
  return index > 0 ? (WIZARD_STEPS[index - 1] as PassableStep) : null
}

/**
 * The wizard's half of the profile (#7, #8, #9): the writes each step makes,
 * the catalogue of weekends it offers and the way out of a step. The profile
 * itself stays in `useProfileStore`, which this reloads after every save so
 * the gate, the profile tab and `nextStep` see the same thing.
 */
export const useWizardStore = defineStore('wizard', () => {
  const profileStore = useProfileStore()

  const weekends = ref<Weekend[]>([])
  const weekendsError = ref<string | null>(null)
  const weekendsLoaded = ref(false)

  /** The refusal of the last completion, with what is missing; cleared on the next try. */
  const completion = ref<Extract<Completion, { completedAt: null }> | null>(null)

  const api = () => profileStore.api()

  async function loadWeekends(): Promise<void> {
    const profileApi = api()
    if (!profileApi) return
    const result = await profileApi.listActiveWeekends()
    weekendsError.value = result.error
    weekends.value = result.data ?? []
    weekendsLoaded.value = true
  }

  // ------------------------------------------------------------ the writes

  function saveAbout(input: {
    name: string
    birthYear: number | null
    city: Place
  }): Promise<Saved> {
    // A null birth year only reaches the database in edit mode, where it is
    // refused with the sentence about the required fields.
    return (
      api()?.saveAboutYou(input as { name: string; birthYear: number; city: Place }) ??
      Promise.resolve(NO_BACKEND)
    )
  }

  async function saveWeekendsAndGenre(input: {
    weekendIds: string[]
    genres: Genre[]
    genreOther: string
  }): Promise<Saved> {
    const profileApi = api()
    if (!profileApi) return NO_BACKEND
    // Without the catalogue every selection would look retired and be sent
    // as none, which would unlink them all.
    if (!weekendsLoaded.value || weekendsError.value) {
      return {
        error: weekendsError.value ?? wizardCopy.weekendsGenre.weekendsPending,
        field: 'weekends',
      }
    }
    // Only active weekends can be sent; links to retired ones stay in the
    // database on their own (app/data/README.md, "Weekends").
    const active = new Set(weekends.value.map((w) => w.id))
    const weekendsSaved = await profileApi.setWeekends(
      input.weekendIds.filter((id) => active.has(id)),
    )
    if (weekendsSaved.error) return weekendsSaved
    if (input.genres.length === 0) return { error: null, field: null }
    return await profileApi.setGenres(input.genres, input.genreOther)
  }

  function saveBooks(kind: BookKind, items: BookInput[]): Promise<Saved> {
    return api()?.setBooks(kind, items) ?? Promise.resolve(NO_BACKEND)
  }

  function saveBio(bio: string): Promise<Saved> {
    return api()?.setBio(bio) ?? Promise.resolve(NO_BACKEND)
  }

  async function savePhoto(
    change: { kind: 'upload'; photo: Blob } | { kind: 'remove' },
  ): Promise<Saved> {
    const profileApi = api()
    if (!profileApi) return NO_BACKEND
    if (change.kind === 'remove') return await profileApi.removeAvatar()
    const result = await profileApi.uploadAvatar(change.photo)
    return result.error ? { error: result.error, field: 'avatar' } : { error: null, field: null }
  }

  function findCities(query: string, signal?: AbortSignal) {
    return searchCities(query, undefined, { signal })
  }

  // ------------------------------------------------------- leaving a step

  /**
   * She leaves `step` forwards, saved or skipped: the furthest step is
   * recorded, and leaving `bio` asks the database to complete the profile.
   * Resolves to the step to show next, or to a refusal (a banner sentence).
   * The profile is reloaded either way, so `nextStep` and the gate are current.
   */
  async function leave(step: PassableStep): Promise<{ next: WizardStep } | { error: string }> {
    const profileApi = api()
    if (!profileApi) return { error: NO_BACKEND.error! }
    completion.value = null

    const passed = await profileApi.passStep(step)
    if (passed.error) return { error: passed.error }

    if (step === 'bio') {
      const result = await profileApi.completeProfile()
      await profileStore.load()
      if (result.error) {
        completion.value = result
        return { error: result.error }
      }
      return { next: 'done' }
    }

    await profileStore.load()
    return { next: stepAfter(step) }
  }

  /** Edit mode: a section was saved; the profile tab reads the fresh profile. */
  async function afterEdit(): Promise<void> {
    await profileStore.load()
  }

  function clearCompletion() {
    completion.value = null
  }

  function reset() {
    weekends.value = []
    weekendsError.value = null
    weekendsLoaded.value = false
    completion.value = null
  }

  return {
    weekends,
    weekendsError,
    weekendsLoaded,
    completion,
    loadWeekends,
    saveAbout,
    saveWeekendsAndGenre,
    saveBooks,
    saveBio,
    savePhoto,
    findCities,
    leave,
    afterEdit,
    clearCompletion,
    reset,
  }
})
