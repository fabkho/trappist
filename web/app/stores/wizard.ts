import { defineStore } from 'pinia'
import { wizardCopy } from '~/copy/wizard'
import { searchCities, type City, type CitySearchProvider } from '~/data/cities'
import {
  bookInputs,
  booksFrom,
  confirmSection,
  draftKey,
  editSection,
  emptyDraft,
  formValues as draftFormValues,
  furthest,
  mergedFacts,
  readDraft,
  storedValues,
  writeDraft,
  type Draft,
  type DraftStep,
  type DraftValues,
} from '~/data/draft'
import {
  isRetryable,
  resumeStep,
  WIZARD_STEPS,
  type BookInput,
  type BookKind,
  type Completion,
  type Genre,
  type MissingField,
  type PassableStep,
  type Place,
  type ProfileField,
  type Saved,
  type Weekend,
  type WizardStep,
} from '~/data/profile'
import {
  createSaveQueue,
  UNEXPLAINED_ATTEMPTS,
  type JobOutcome,
  type QueuedJob,
  type QueueSnapshot,
  type SaveQueue,
} from '~/data/saveQueue'
import type { WizardMode } from '~/composables/useWizardStep'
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

// ------------------------------------------------------------------- the jobs

/** A photo on its way: the cropped JPEG as a data URL (it has to survive a reload), or its removal. */
export type PhotoChange = { kind: 'upload'; dataUrl: string } | { kind: 'remove' }

/**
 * One write of the wizard, as it waits in the save queue (and in
 * localStorage). `rev` ties it to the draft section it was made from.
 */
export type WizardJob =
  | { kind: 'about'; rev: number; name: string; birthYear: number; city: Place }
  | {
      kind: 'weekends-genre'
      rev: number
      weekendIds: string[]
      genres: Genre[]
      genreOther: string
    }
  | { kind: 'books'; rev: number; list: BookKind; items: BookInput[] }
  | { kind: 'bio'; rev: number; bio: string }
  | { kind: 'photo'; change: PhotoChange }
  | { kind: 'pass'; step: PassableStep }

const writeKey = (step: PassableStep) => `write:${step}`
const passKey = (step: PassableStep) => `pass:${step}`
export const queueKey = (userId: string) => `trappist.saveQueue.${userId}`

/** The step a queued job belongs to. */
export function stepOfJob(job: WizardJob): PassableStep {
  switch (job.kind) {
    case 'books':
      return job.list
    case 'photo':
      return 'photo'
    case 'pass':
      return job.step
    default:
      return job.kind
  }
}

/** A refused write, as the screens show it: her step, the database's sentence, its field. */
export type StepRefusal = { step: PassableStep; error: string; field: ProfileField | null }

function blobFromDataUrl(dataUrl: string): Blob {
  const [head, body = ''] = dataUrl.split(',')
  const type = head?.match(/data:([^;]+)/)?.[1] ?? 'image/jpeg'
  const binary = atob(body)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type })
}

function dataUrlFromBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

const EMPTY_QUEUE: QueueSnapshot<WizardJob> = {
  jobs: [],
  inFlight: null,
  status: 'idle',
  lastError: null,
  retryAt: null,
  refusals: [],
}

/**
 * The wizard's half of the profile (#7, #8, #9). The profile itself stays in
 * `useProfileStore`; this holds what the wizard adds on top of it:
 *
 * - the **draft**: her answers per step, on the device until confirmed
 *   (`app/data/draft.ts`), so the forms and the resume rule see them at once;
 * - the **save queue**: every step's write and `passStep`, sent in order in
 *   the background (`app/data/saveQueue.ts`), so "Weiter" never waits;
 * - the weekend catalogue, the city search, and the one wait left: `finish()`
 *   after the last step, which empties the queue and completes the profile.
 *
 * Edit mode (`/profil/bearbeiten`) still writes directly and waits: one
 * section, then back to the profile, with the database's answer on screen.
 */
export const useWizardStore = defineStore('wizard', () => {
  const profileStore = useProfileStore()
  const config = useRuntimeConfig()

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

  // ------------------------------------------------------ draft and queue

  const owner = ref<string | null>(null)
  const draft = ref<Draft>(emptyDraft())
  const queueState = shallowRef<QueueSnapshot<WizardJob>>(EMPTY_QUEUE)
  /** The picture she just took over, shown until the stored one replaces it. */
  const photoPreview = ref<string | null>(null)
  let queue: SaveQueue<WizardJob> | null = null

  const storage = () => (import.meta.client ? window.localStorage : null)

  watch(
    draft,
    (value) => {
      if (owner.value) writeDraft(storage(), draftKey(owner.value), value)
    },
    { deep: true },
  )

  // Another member signed in, or nobody: her draft and queue stay on the
  // device (keyed by her id) and stop being sent.
  watch(
    () => profileStore.profile?.id ?? null,
    (id) => {
      if (owner.value && id !== owner.value) detach()
    },
  )

  let listening = false
  function listen() {
    if (listening || !import.meta.client) return
    listening = true
    // Back online, or the app is being left (iOS may kill it any moment
    // after): send what waits now rather than after the pause.
    window.addEventListener('online', () => queue?.kick())
    window.addEventListener('pagehide', () => queue?.kick())
    document.addEventListener('visibilitychange', () => queue?.kick())
  }

  /**
   * Picks up the signed-in member's draft and save queue (and starts sending
   * what is in it). Needs the profile loaded; harmless to call again.
   */
  function attach(): boolean {
    const profile = profileStore.profile
    if (!profile) return false
    if (owner.value === profile.id && queue) return true
    detach()
    owner.value = profile.id
    const stored = readDraft(storage(), draftKey(profile.id))
    // A finished profile is edited elsewhere; an old draft would only haunt it.
    draft.value = profile.isComplete ? emptyDraft() : stored
    queue = createSaveQueue<WizardJob>({
      storage: storage(),
      storageKey: queueKey(profile.id),
      run: runJob,
      onChange: (snapshot) => (queueState.value = snapshot),
      onDone: confirmed,
      onRefused: (refusal) => {
        // A refused picture is not hers yet: the preview goes, the sentence stays.
        if (refusal.key === writeKey('photo')) setPreview(null)
      },
    })
    queueState.value = queue.snapshot()
    listen()
    queue.start()
    return true
  }

  function detach() {
    queue?.stop()
    queue = null
    owner.value = null
    draft.value = emptyDraft()
    queueState.value = EMPTY_QUEUE
    setPreview(null)
  }

  /** The preview's object URL is let go whenever it is replaced. */
  function setPreview(url: string | null) {
    const before = photoPreview.value
    if (before && before !== url && before.startsWith('blob:')) URL.revokeObjectURL(before)
    photoPreview.value = url
  }

  /** The profile, the draft and the queue, ready for the wizard's screens. */
  async function ensureReady(): Promise<boolean> {
    if (!(await profileStore.ensureLoaded())) return false
    return attach()
  }

  /**
   * Where the wizard picks up: the resume rule on the stored profile with her
   * draft laid over it, so a step she has just left counts as passed before
   * the database has heard of it.
   */
  const reached = computed<WizardStep>(() => {
    const p = profileStore.profile
    if (!p) return 'about'
    if (p.isComplete) return 'done'
    return resumeStep(mergedFacts(p, draft.value))
  })

  /** What a step's form starts from: in the wizard her draft, in edit mode the stored profile. */
  function formValues<S extends DraftStep>(step: S, mode: WizardMode): DraftValues[S] {
    return mode === 'wizard'
      ? draftFormValues(step, profileStore.profile, draft.value)
      : storedValues(step, profileStore.profile)
  }

  /** She changed a step's form (wizard only): the draft keeps it. */
  function edit<S extends DraftStep>(step: S, values: DraftValues[S]) {
    if (!owner.value) attach()
    editSection(draft.value, step, values)
  }

  // ------------------------------------------------------- sending a job

  const outcome = (saved: Saved): JobOutcome => {
    if (!saved.error) return { ok: true }
    if (!isRetryable(saved)) return { ok: false, retry: false, error: saved.error, field: saved.field }
    // No connection (or a session being refreshed) is waited out however
    // long it takes; something the server did not explain is tried a few
    // times, then handed back to her instead of wedging the wizard.
    const unexplained = saved.error === NO_BACKEND.error
    return unexplained
      ? { ok: false, retry: true, error: saved.error, giveUpAfter: UNEXPLAINED_ATTEMPTS }
      : { ok: false, retry: true, error: saved.error }
  }

  async function runJob(job: WizardJob): Promise<JobOutcome> {
    const profileApi = api()
    if (!profileApi) return outcome(NO_BACKEND)
    switch (job.kind) {
      case 'about':
        return outcome(
          await profileApi.saveAboutYou({ name: job.name, birthYear: job.birthYear, city: job.city }),
        )
      case 'weekends-genre': {
        const saved = await profileApi.setWeekends(job.weekendIds)
        if (saved.error) return outcome(saved)
        return outcome(await profileApi.setGenres(job.genres, job.genreOther))
      }
      case 'books':
        return outcome(await profileApi.setBooks(job.list, job.items))
      case 'bio':
        return outcome(await profileApi.setBio(job.bio))
      case 'pass':
        return outcome(await profileApi.passStep(job.step))
      case 'photo': {
        if (job.change.kind === 'remove') {
          const saved = await profileApi.removeAvatar()
          if (!saved.error) patchProfile({ avatarPath: null, avatarUrl: null })
          return outcome(saved)
        }
        const result = await profileApi.uploadAvatar(blobFromDataUrl(job.change.dataUrl))
        if (result.error) {
          // No connection is worth another try; storage's own refusals are not.
          const offline = isRetryable({ error: result.error, field: null })
          return outcome({ error: result.error, field: offline ? null : 'avatar' })
        }
        patchProfile({ avatarPath: result.data.path, avatarUrl: result.data.url })
        return { ok: true }
      }
    }
  }

  function patchProfile(patch: Partial<NonNullable<typeof profileStore.profile>>) {
    const p = profileStore.profile
    if (p && p.id === owner.value) Object.assign(p, patch)
  }

  /**
   * A write went through. The stored profile is brought up to it here instead
   * of reloaded (no round trip), and the draft section it came from leaves
   * the draft unless she has changed it since.
   */
  function confirmed(queued: QueuedJob<WizardJob>) {
    const job = queued.payload
    switch (job.kind) {
      case 'about':
        patchProfile({
          name: job.name.trim(),
          birthYear: job.birthYear,
          city: job.city.name,
          lat: job.city.lat,
          lng: job.city.lng,
        })
        break
      case 'weekends-genre': {
        // Links to retired weekends stay in the database; keep them here too.
        const active = new Set(weekends.value.map((w) => w.id))
        const retired = (profileStore.profile?.weekendIds ?? []).filter((id) => !active.has(id))
        const hasOther = job.genres.includes('andere')
        patchProfile({
          weekendIds: [...new Set([...job.weekendIds, ...retired])],
          genres: [...job.genres],
          genreOther: hasOther ? job.genreOther.trim() || null : null,
        })
        break
      }
      case 'books': {
        const books = booksFrom(job.items.map((b) => ({ title: b.title, author: b.author ?? '' })))
        patchProfile(job.list === 'top' ? { topBooks: books } : { hateBooks: books })
        break
      }
      case 'bio':
        patchProfile({ bio: job.bio.trim() || null })
        break
      case 'pass':
        patchProfile({ wizardStep: furthest(profileStore.profile?.wizardStep ?? null, job.step) })
        break
      case 'photo':
        // Stored and patched in `runJob`; the stored URL takes over from the preview.
        if (!queueState.value.jobs.some((other) => other.key === writeKey('photo'))) {
          setPreview(null)
        }
        break
    }
    if ('rev' in job) confirmSection(draft.value, stepOfJob(job) as DraftStep, job.rev)
  }

  // ------------------------------------------------- what the steps call

  /**
   * "Weiter" on a step whose form she has checked (wizard): the draft keeps
   * the answers and their write joins the queue. Returns at once.
   */
  function submit<S extends DraftStep>(step: S, values: DraftValues[S]) {
    if (!owner.value) attach()
    const rev = editSection(draft.value, step, values)
    let job: WizardJob
    switch (step) {
      case 'about': {
        const v = values as DraftValues['about']
        job = {
          kind: 'about',
          rev,
          name: v.name.trim(),
          birthYear: Number(v.birthYear.trim()),
          city: v.city!,
        }
        break
      }
      case 'weekends-genre': {
        const v = values as DraftValues['weekends-genre']
        // Only active weekends can be sent; links to retired ones stay in the
        // database on their own (app/data/README.md, "Weekends").
        const active = new Set(weekends.value.map((w) => w.id))
        job = {
          kind: 'weekends-genre',
          rev,
          weekendIds: v.weekendIds.filter((id) => active.has(id)),
          genres: [...v.genres],
          genreOther: v.genreOther,
        }
        break
      }
      case 'top':
      case 'hate':
        job = {
          kind: 'books',
          rev,
          list: step,
          items: bookInputs(values as DraftValues['top']),
        }
        break
      default:
        job = { kind: 'bio', rev, bio: values as string }
    }
    queue?.enqueue(writeKey(step), job)
  }

  /** She moves past `step` (saved or skipped): recorded here at once, in the database in turn. */
  function pass(step: PassableStep) {
    if (!owner.value) attach()
    draft.value.passed = furthest(draft.value.passed, step)
    queue?.enqueue(passKey(step), { kind: 'pass', step })
  }

  /**
   * "Überspringen": nothing of the step's form is saved. What she typed and
   * never sent goes; a write she sent earlier from this step stands.
   */
  function skip(step: PassableStep) {
    const pending = queueState.value.jobs.some((job) => job.key === writeKey(step))
    if (!pending && step in draft.value.sections) delete draft.value.sections[step as DraftStep]
    // A refused answer on an optional step she now skips is answered by that.
    queue?.dismissRefusal(writeKey(step))
  }

  /**
   * A new photo (or its removal), taken over in the wizard: it is sent in the
   * background at once, the step does not wait for it.
   */
  async function submitPhoto(change: { kind: 'upload'; photo: Blob } | { kind: 'remove' }) {
    if (!owner.value) attach()
    if (change.kind === 'remove') {
      setPreview(null)
      queue?.enqueue(writeKey('photo'), { kind: 'photo', change: { kind: 'remove' } })
      return
    }
    const preview = URL.createObjectURL(change.photo)
    setPreview(preview)
    const dataUrl = await dataUrlFromBlob(change.photo)
    // She picked again while this one was being read: that one counts.
    if (photoPreview.value !== preview) return
    queue?.enqueue(writeKey('photo'), { kind: 'photo', change: { kind: 'upload', dataUrl } })
  }

  /** The photo still on its way, as the step shows it (null: nothing pending). */
  const pendingPhoto = computed<{ url: string | null; state: 'saving' | 'waiting' } | null>(() => {
    const job = queueState.value.jobs.find((other) => other.key === writeKey('photo'))
    if (!job && !photoPreview.value) return null
    const change = job?.payload.kind === 'photo' ? job.payload.change : null
    const url = change?.kind === 'remove' ? null : (photoPreview.value ?? change?.dataUrl ?? null)
    const waiting = queueState.value.status === 'waiting' && queueState.value.jobs[0]?.id === job?.id
    return { url, state: job && waiting ? 'waiting' : 'saving' }
  })

  /** The first write the database refused and she has not answered yet. */
  const refusal = computed<StepRefusal | null>(() => {
    const first = queueState.value.refusals[0]
    if (!first) return null
    return { step: stepOfJob(first.payload), error: first.error, field: first.field as ProfileField | null }
  })

  function refusalFor(step: PassableStep): StepRefusal | null {
    const found = queueState.value.refusals.find((r) => stepOfJob(r.payload) === step)
    return found ? { step, error: found.error, field: found.field as ProfileField | null } : null
  }

  /** "Wird gespeichert, sobald du wieder online bist." while a send waits for its next try. */
  const offline = computed(() => queueState.value.status === 'waiting')

  /**
   * Leaving the last step: the only wait in the wizard. Everything queued is
   * sent first, then the database is asked to complete the profile, and the
   * profile is loaded fresh (the gate opens). Resolves to `done` or to the
   * sentence for the banner; a refused completion also fills `completion`.
   */
  async function finish(): Promise<{ next: 'done' } | { error: string | null }> {
    const profileApi = api()
    const own = queue
    if (!profileApi || !own) return { error: NO_BACKEND.error }
    completion.value = null

    const drained = await own.drain()
    if (drained === 'waiting') {
      return { error: queueState.value.lastError ?? wizardCopy.saving.offline }
    }
    // Something was refused on the way: that step's sentence is on screen
    // with a way back to it; completing now would only list it as missing.
    if (refusal.value) return { error: null }

    const result = await profileApi.completeProfile()
    await profileStore.load()
    // Signed out (or someone else signed in) meanwhile: nothing more is hers to touch.
    if (queue !== own) return { error: null }
    if (result.error) {
      completion.value = result
      return { error: result.error }
    }
    // Everything is in the database now.
    draft.value = emptyDraft()
    own.clear()
    return { next: 'done' }
  }

  // --------------------------------------------- edit mode and the search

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
    if (!weekendsLoaded.value || weekendsError.value) {
      return {
        error: weekendsError.value ?? wizardCopy.weekendsGenre.weekendsPending,
        field: 'weekends',
      }
    }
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

  /** Edit mode: a section was saved; the profile tab reads the fresh profile. */
  async function afterEdit(): Promise<void> {
    await profileStore.load()
  }

  /** Who answered the last city search, for the attribution under the results. */
  const cityProvider = ref<CitySearchProvider | null>(null)
  let saidFallback = false

  function findCities(query: string, signal?: AbortSignal) {
    const key = String(config.public.geoapifyKey ?? '')
    if (import.meta.dev && !key && !saidFallback) {
      saidFallback = true
      console.info('[Ortssuche] Kein NUXT_PUBLIC_GEOAPIFY_KEY gesetzt, Photon antwortet (langsam).')
    }
    return searchCities(query, undefined, {
      signal,
      geoapifyKey: key,
      onProvider: (provider) => (cityProvider.value = provider),
      onFallback: (reason) => {
        if (import.meta.dev && !saidFallback) {
          saidFallback = true
          console.info(`[Ortssuche] Geoapify antwortet nicht (${reason}), Photon springt ein.`)
        }
      },
    })
  }

  function clearCompletion() {
    completion.value = null
  }

  function dismissRefusal(step: PassableStep) {
    queue?.dismissRefusal(writeKey(step))
  }

  function reset() {
    weekends.value = []
    weekendsError.value = null
    weekendsLoaded.value = false
    completion.value = null
    detach()
  }

  return {
    weekends,
    weekendsError,
    weekendsLoaded,
    completion,
    draft,
    queueState,
    reached,
    pendingPhoto,
    refusal,
    offline,
    cityProvider,
    loadWeekends,
    attach,
    ensureReady,
    formValues,
    edit,
    submit,
    pass,
    skip,
    submitPhoto,
    refusalFor,
    dismissRefusal,
    finish,
    saveAbout,
    saveWeekendsAndGenre,
    saveBooks,
    saveBio,
    savePhoto,
    findCities,
    afterEdit,
    clearCompletion,
    reset,
  }
})
