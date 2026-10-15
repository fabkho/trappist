import { defineStore } from 'pinia'
import { wizardCopy } from '~/copy/wizard'
import { createBookSearch, type BookSearch, type BookSuggestion } from '~/data/bookSearch'
import { createAuthorSearch, type AuthorSearch, type AuthorSuggestion } from '~/data/authorSearch'
import { cachePreviewStore } from '~/data/previewImages'
import { createScreenSearch, type ScreenSearch, type ScreenSuggestion } from '~/data/screenSearch'
import { searchCities, type City, type CitySearchProvider } from '~/data/cities'
import {
  bookInputs,
  booksFrom,
  booksShown,
  confirmSection,
  draftKey,
  editSection,
  emptyDraft,
  formValues as draftFormValues,
  furthest,
  mergedFacts,
  moreInput,
  moreShown,
  readDraft,
  rowsFrom,
  storedValues,
  writeDraft,
  type Draft,
  type DraftStep,
  type BookRow,
  type DraftValues,
} from '~/data/draft'
import {
  BOOK_AUTHOR_MAX,
  BOOK_TITLE_MAX,
  BOOKS_MAX,
  explainProfileError,
  isRetryable,
  resumeStep,
  TOP_BOOKS_MIN,
  WIZARD_STEPS,
  type Book,
  type BookInput,
  type Completion,
  type Genre,
  type MissingField,
  type PassableStep,
  type Place,
  type ProfileField,
  type Saved,
  type WizardStep,
} from '~/data/profile'
import type { Screen } from '~/data/more'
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
  birth_date: 'about',
  city: 'about',
  genres: 'weekends-genre',
  genre_other: 'weekends-genre',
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
export type WizardJob = (
  /** `job`: her Beruf when the form has the field (absent: the write leaves it alone). */
  /** `job`, `city2`: when the form has the field (absent: the write leaves what is stored alone). */
  | { kind: 'about'; rev: number; name: string; birthDate: string | null; city: Place; city2?: Place | null; job?: string }
  | {
      kind: 'weekends-genre'
      rev: number
      /** Her weekends are not sent: they come from invite codes and the Orga (SPEC.md §4.2). */
      genres: Genre[]
      genreOther: string
    }
  | { kind: 'books'; rev: number; list: 'top' | 'hate'; items: BookInput[] }
  | { kind: 'bio'; rev: number; bio: string }
  /** "Mehr über dich" as its form held it; sent as one `saveMore`. */
  | { kind: 'more'; rev: number; values: DraftValues['more'] }
  | { kind: 'photo'; change: PhotoChange }
  | { kind: 'pass'; step: PassableStep }
) & {
  /**
   * Made in edit mode (a complete profile): the profile store already shows
   * it, so a refusal puts the stored profile back (`restoreProfile`), and the
   * sentence goes to the banner on `/profil` instead of the wizard's footer.
   * Only a birth year of `null` is possible here, and only edit mode sends it:
   * the database refuses it with the sentence about the required fields.
   */
  edit?: true
}

/** What the database answered a save of books with: the lists as stored, with their covers (`SavedBooks`, `SavedMore`). */
type StoredAnswer = { books?: Book[]; subBooks?: Book[] | null; screens?: Screen[] | null }

/** How long a save waits for the stored covers to load before it shows them anyway. */
const COVER_PRELOAD_MS = 3000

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

/** A queued write as the form of its step shows it (null for a job with no form). */
function valuesOfJob<S extends DraftStep>(step: S, job: WizardJob): DraftValues[S] | null {
  switch (job.kind) {
    case 'about':
      return {
        name: job.name,
        birthDate: job.birthDate ?? '',
        city: job.city,
        ...(job.city2 === undefined ? {} : { city2: job.city2 }),
        ...(job.job === undefined ? {} : { job: job.job }),
      } as DraftValues[S]
    case 'weekends-genre':
      return {
        genres: [...job.genres],
        genreOther: job.genreOther,
      } as DraftValues[S]
    case 'books':
      return rowsFrom(
        booksFrom(job.items.map((item) => ({ title: item.title, author: item.author ?? '' }))),
        job.list === 'top' ? TOP_BOOKS_MIN : 0,
      ) as DraftValues[S]
    case 'bio':
      return job.bio as DraftValues[S]
    case 'more':
      return JSON.parse(JSON.stringify(job.values)) as DraftValues[S]
    default:
      return null
  }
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
 * - the city search, and the one wait left: `finish()`, which empties the queue and, leaving
 *   „Über dich“, completes the profile (her name, birthday and city are all it needs; the other
 *   steps follow as bonuses she can skip).
 *
 * Edit mode (`/profil/bearbeiten`, one page of rows, each with a sheet) is just as quick: `submitEdit` puts the
 * same write in the same queue, patches the stored profile at once and the sheet closes. A refusal comes later,
 * as `editRefusals` (a sentence under the row's group, with a link that reopens its sheet) and `editRefusal`
 * (the banner on the profile); offline shows `offline` there.
 */
export const useWizardStore = defineStore('wizard', () => {
  const profileStore = useProfileStore()
  const config = useRuntimeConfig()

  /** The refusal of the last completion, with what is missing; cleared on the next try. */
  const completion = ref<Extract<Completion, { completedAt: null }> | null>(null)

  const api = () => profileStore.api()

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
        // An edit was shown at once; the profile goes back to what the database holds.
        if (refusal.payload.edit) void restoreProfile()
      },
    })
    queueState.value = queue.snapshot()
    // Edits that were still waiting when the app closed show again on the profile.
    for (const waiting of queueState.value.jobs) {
      if (waiting.payload.edit) applyToProfile(waiting.payload, true)
    }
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

  /**
   * What a step's form starts from: in the wizard her draft, in edit mode the
   * stored profile (which already shows an edit still on its way), or, when the
   * database refused her last edit of the step, what she had entered.
   */
  function formValues<S extends DraftStep>(step: S, mode: WizardMode): DraftValues[S] {
    if (mode === 'wizard') return draftFormValues(step, profileStore.profile, draft.value)
    const refused = queueState.value.refusals.find(
      (r) => r.payload.edit && stepOfJob(r.payload) === step,
    )
    return refused
      ? (valuesOfJob(step, refused.payload) ?? storedValues(step, profileStore.profile))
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

  async function runJob(job: WizardJob, queued: QueuedJob<WizardJob>): Promise<JobOutcome> {
    const profileApi = api()
    if (!profileApi) return outcome(NO_BACKEND)
    switch (job.kind) {
      case 'about':
        return outcome(
          await profileApi.saveAboutYou({
            name: job.name,
            birthDate: job.birthDate as string,
            city: job.city,
            city2: job.city2,
            job: job.job,
          }),
        )
      case 'weekends-genre':
        // A job queued before weekends came from codes may still carry weekend
        // ids: they are not sent, only the genres are.
        return outcome(await profileApi.setGenres(job.genres, job.genreOther))
      case 'books': {
        const result = await profileApi.setBooks(job.list, job.items)
        if (!result.error && result.books) {
          await preloadCovers(result.books.map((b) => b.cover))
          storedAnswers.set(queued.id, { books: result.books })
        }
        return outcome(result)
      }
      case 'bio':
        return outcome(await profileApi.setBio(job.bio))
      case 'more': {
        const result = await profileApi.saveMore(moreInput(job.values))
        if (!result.error) {
          await preloadCovers([...(result.subBooks?.map((b) => b.cover) ?? []), ...(result.screens?.map((s) => s.cover) ?? [])])
          storedAnswers.set(queued.id, { subBooks: result.subBooks, screens: result.screens })
        }
        return outcome(result)
      }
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

  /**
   * What the database answered a list's save with (the books with the covers it now keeps), by job, until
   * `confirmed` shows it: a picked cover only exists once our server has kept it, so the profile shows the
   * stored list rather than the one sent.
   */
  const storedAnswers = new Map<string, StoredAnswer>()

  /**
   * Has the stored covers loaded before they replace what the profile shows (a picked cover's preview), so
   * the cover does not blink to its cloth while the new picture comes. Never waits long; nothing outside a browser.
   */
  async function preloadCovers(urls: readonly (string | null | undefined)[]): Promise<void> {
    if (typeof Image === 'undefined') return
    const loads = urls
      .filter((url): url is string => !!url)
      .map((url) => {
        const image = new Image()
        image.src = url
        return image.decode().catch(() => undefined)
      })
    if (loads.length === 0) return
    await Promise.race([Promise.all(loads), new Promise((resolve) => setTimeout(resolve, COVER_PRELOAD_MS))])
  }

  /** The cover of a suggestion she just picked, if it is already loaded (the palette showed it). */
  const pickedCover = (source: string) => books()?.coverNow(source) ?? null
  const pickedPoster = (path: string) => screens()?.posterNow(path) ?? null

  function patchProfile(patch: Partial<NonNullable<typeof profileStore.profile>>) {
    const p = profileStore.profile
    if (p && p.id === owner.value) Object.assign(p, patch)
  }

  /**
   * What a write changes in the stored profile, applied here instead of
   * reloaded (no round trip). The wizard does it once the database has
   * confirmed; edit mode does it at once and takes it back if refused.
   */
  function applyToProfile(job: WizardJob, optimistic = false, stored?: StoredAnswer) {
    switch (job.kind) {
      case 'about':
        patchProfile({
          name: job.name.trim(),
          birthDate: job.birthDate,
          city: job.city.name,
          lat: job.city.lat,
          lng: job.city.lng,
          ...(job.city2 === undefined
            ? {}
            : { city2: job.city2?.name ?? null, lat2: job.city2?.lat ?? null, lng2: job.city2?.lng ?? null }),
          ...(job.job === undefined ? {} : { job: job.job.trim() || null }),
        })
        break
      case 'weekends-genre': {
        const hasOther = job.genres.includes('andere')
        patchProfile({
          genres: [...job.genres],
          genreOther: hasOther ? job.genreOther.trim() || null : null,
        })
        break
      }
      case 'books': {
        const p = profileStore.profile
        const kept = [...(p?.topBooks ?? []), ...(p?.hateBooks ?? []), ...(p?.more?.subBooks ?? [])]
        const books = stored?.books ?? booksShown(job.items, kept, optimistic ? pickedCover : undefined)
        patchProfile(job.list === 'top' ? { topBooks: books } : { hateBooks: books })
        break
      }
      case 'bio':
        patchProfile({ bio: job.bio.trim() || null })
        break
      case 'more': {
        const { more, handles } = moreShown(
          job.values,
          profileStore.profile?.more,
          optimistic ? pickedCover : undefined,
          optimistic ? pickedPoster : undefined,
        )
        patchProfile({
          more: {
            ...more,
            subBooks: stored?.subBooks ?? more.subBooks,
            screens: stored?.screens ?? more.screens,
          },
          handles,
        })
        break
      }
      case 'pass':
        patchProfile({ wizardStep: furthest(profileStore.profile?.wizardStep ?? null, job.step) })
        break
      case 'photo':
        // Edit mode shows the picture (or its absence) at once; once stored, `runJob`
        // has patched the stored one, and the wizard's preview covers the gap.
        if (optimistic) {
          patchProfile({ avatarUrl: job.change.kind === 'upload' ? job.change.dataUrl : null })
        }
        break
    }
  }

  /**
   * A write went through. The draft section it came from leaves the draft
   * unless she has changed it since.
   */
  function confirmed(queued: QueuedJob<WizardJob>) {
    const job = queued.payload
    const stored = storedAnswers.get(queued.id)
    storedAnswers.delete(queued.id)
    // A newer write of the same part is waiting (and, in edit mode, already shown): this one's answer is old.
    const superseded = queue?.snapshot().jobs.some((other) => other.key === queued.key && other.id !== queued.id)
    if (!superseded) applyToProfile(job, false, stored)
    if (job.kind === 'photo') {
      // Stored and patched in `runJob`; the stored URL takes over from the preview.
      if (!queueState.value.jobs.some((other) => other.key === writeKey('photo'))) setPreview(null)
    }
    if ('rev' in job) confirmSection(draft.value, stepOfJob(job) as DraftStep, job.rev)
  }

  /** The database refused an edit: the stored profile comes back, with the edits still waiting laid over it. */
  async function restoreProfile(): Promise<void> {
    const profileApi = api()
    const id = owner.value
    if (!profileApi || !id) return
    const result = await profileApi.getOwnProfile()
    if (result.error || !result.data || owner.value !== id) return
    profileStore.profile = result.data
    for (const waiting of queue?.snapshot().jobs ?? []) {
      if (waiting.payload.edit) applyToProfile(waiting.payload, true)
    }
  }

  // ------------------------------------------------- what the steps call

  /** The write a step's checked form comes to. */
  function jobFor<S extends DraftStep>(step: S, values: DraftValues[S], rev: number): WizardJob {
    switch (step) {
      case 'about': {
        const v = values as DraftValues['about']
        const date = v.birthDate.trim()
        return {
          kind: 'about',
          rev,
          name: v.name.trim(),
          // Empty only in edit mode, where the database refuses it with its own sentence.
          birthDate: date || null,
          city: v.city!,
          ...(v.city2 === undefined ? {} : { city2: v.city2 }),
          ...(v.job === undefined ? {} : { job: v.job.trim() }),
        }
      }
      case 'weekends-genre': {
        const v = values as DraftValues['weekends-genre']
        // Only the genres: her weekends come from codes and the Orga (SPEC.md §4.2).
        return {
          kind: 'weekends-genre',
          rev,
          genres: [...v.genres],
          genreOther: v.genreOther,
        }
      }
      case 'top':
      case 'hate':
        return { kind: 'books', rev, list: step, items: bookInputs(values as DraftValues['top']) }
      case 'more':
        return { kind: 'more', rev, values: JSON.parse(JSON.stringify(values)) as DraftValues['more'] }
      default:
        return { kind: 'bio', rev, bio: values as string }
    }
  }

  /**
   * "Weiter" on a step whose form she has checked (wizard): the draft keeps
   * the answers and their write joins the queue. Returns at once.
   */
  function submit<S extends DraftStep>(step: S, values: DraftValues[S]) {
    if (!owner.value) attach()
    const rev = editSection(draft.value, step, values)
    queue?.enqueue(writeKey(step), jobFor(step, values, rev))
  }

  /**
   * "Speichern" in edit mode, after the form's own checks: the same write as
   * the wizard's goes through the same queue, and the stored profile shows it
   * at once, so the page can go back to `/profil` without a wait. The
   * database's answer comes later: a refusal puts the profile back and waits
   * in `editRefusal` for the banner; no connection shows `offline`.
   * Only a missing queue (nobody signed in) answers with a sentence right away.
   */
  function submitEdit<S extends DraftStep>(step: S, values: DraftValues[S]): Saved {
    if (!owner.value) attach()
    if (!queue) return NO_BACKEND
    const job = { ...jobFor(step, values, 0), edit: true as const }
    queue.enqueue(writeKey(step), job)
    applyToProfile(job, true)
    return { error: null, field: null }
  }

  /** The picture chosen (or removed) in edit mode: like `submitEdit`, as soon as it is read. */
  async function submitEditPhoto(
    change: { kind: 'upload'; photo: Blob } | { kind: 'remove' },
  ): Promise<Saved> {
    if (!owner.value) attach()
    if (!queue) return NO_BACKEND
    const queued: PhotoChange =
      change.kind === 'remove'
        ? { kind: 'remove' }
        : { kind: 'upload', dataUrl: await dataUrlFromBlob(change.photo) }
    const job: WizardJob = { kind: 'photo', change: queued, edit: true }
    queue.enqueue(writeKey('photo'), job)
    applyToProfile(job, true)
    return { error: null, field: null }
  }

  /**
   * Mein Profil's „+“ on her shelf: a book picked (or typed) in the search palette joins her Lieblingsbücher or her
   * SuB-Leichen in the first free place (up to ten), at once. The same write as Profil bearbeiten's (the whole list, or
   * the whole „Mehr über dich“, as stored plus this book; `submitEdit`): the profile shows it before the
   * database has it, and a refusal puts it back and says why in the banner on `/profil`.
   */
  function addBook(list: 'top' | 'sub', book: { title: string; author?: string | null; coverSource?: string | null; isbn?: string | null; blurb?: string | null }): Saved {
    const p = profileStore.profile
    if (!p) return NO_BACKEND
    const row: BookRow = {
      title: book.title.replace(/\s+/g, ' ').trim().slice(0, BOOK_TITLE_MAX),
      author: (book.author ?? '').trim().slice(0, BOOK_AUTHOR_MAX),
      coverSource: book.coverSource ?? null,
      isbn: book.isbn ?? null,
      blurb: book.blurb ?? null,
    }
    if (!row.title) return { error: null, field: null }
    // The first empty place, else one more at the end, while the list has room (ten).
    const into = (rows: BookRow[]): BookRow[] | null => {
      const at = rows.findIndex((r) => r.title.trim() === '')
      if (at >= 0) return rows.map((r, i) => (i === at ? row : r))
      return rows.length < BOOKS_MAX ? [...rows, row] : null
    }
    const full = { error: explainProfileError('books_too_many').sentence, field: 'books' as const }
    if (list === 'top') {
      const rows = into(storedValues('top', p))
      return rows ? submitEdit('top', rows) : full
    }
    const more = storedValues('more', p)
    const subBooks = into(more.subBooks)
    return subBooks ? submitEdit('more', { ...more, subBooks }) : full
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

  const asRefusal = (r: { payload: WizardJob; error: string; field: string | null }): StepRefusal => ({
    step: stepOfJob(r.payload),
    error: r.error,
    field: r.field as ProfileField | null,
  })

  /** The first wizard write the database refused and she has not answered yet. */
  const refusal = computed<StepRefusal | null>(() => {
    const first = queueState.value.refusals.find((r) => !r.payload.edit)
    return first ? asRefusal(first) : null
  })

  /** The first edit of a complete profile the database refused: the banner on `/profil`. */
  const editRefusal = computed<StepRefusal | null>(() => {
    const first = queueState.value.refusals.find((r) => r.payload.edit)
    return first ? asRefusal(first) : null
  })

  /** Every edit the database refused and she has not answered yet: Profil bearbeiten files each under its row's group. */
  const editRefusals = computed<StepRefusal[]>(() => queueState.value.refusals.filter((r) => r.payload.edit).map(asRefusal))

  function refusalFor(step: PassableStep): StepRefusal | null {
    const found = queueState.value.refusals.find((r) => stepOfJob(r.payload) === step)
    return found ? { step, error: found.error, field: found.field as ProfileField | null } : null
  }

  /** "Wird gespeichert, sobald du wieder online bist." while a send waits for its next try. */
  const offline = computed(() => queueState.value.status === 'waiting')

  /**
   * Leaving „Über dich“ or the last step: the only wait in the wizard. Everything queued is
   * sent first, then, unless the profile is complete already, the database is asked to complete
   * it, and the profile is loaded fresh (the gate opens). Resolves to the step to show next
   * or to the sentence for the banner; a refused completion also fills `completion`.
   */
  async function finish(next: WizardStep): Promise<{ next: WizardStep } | { error: string | null }> {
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

    // A complete profile (the bonus steps after „Über dich“) needs no second completion.
    const result = profileStore.isComplete ? null : await profileApi.completeProfile()
    await profileStore.load()
    // Signed out (or someone else signed in) meanwhile: nothing more is hers to touch.
    if (queue !== own) return { error: null }
    if (result?.error) {
      completion.value = result
      return { error: result.error }
    }
    // Everything is in the database now.
    draft.value = emptyDraft()
    own.clear()
    return { next }
  }

  // ------------------------------------------------------ the book search

  let bookSearch: BookSearch | null = null
  const books = () => {
    if (!bookSearch) {
      const client = useBackend()
      if (client) bookSearch = createBookSearch(client, cachePreviewStore(globalThis.caches))
    }
    return bookSearch
  }

  /** Suggestions for a title in any book list (Lieblingsbücher, Nicht meins, SuB-Leichen); empty when there are none. */
  function findBooks(text: string, signal?: AbortSignal, onFirst?: (first: BookSuggestion[]) => void): Promise<BookSuggestion[]> {
    return books()?.search(text, signal, onFirst) ?? Promise.resolve([])
  }

  /** A suggestion's cover as an object URL, through our function; null without one. */
  function bookCover(url: string): Promise<string | null> {
    return books()?.cover(url) ?? Promise.resolve(null)
  }

  // -------------------------------------------------- the series and film search

  let screenSearch: ScreenSearch | null = null
  const screens = () => {
    if (!screenSearch) {
      const client = useBackend()
      if (client) screenSearch = createScreenSearch(client, cachePreviewStore(globalThis.caches))
    }
    return screenSearch
  }

  /** Suggestions for a title in Serien & Filme (TMDB, through our function); empty when there are none. */
  function findScreens(text: string, signal?: AbortSignal): Promise<ScreenSuggestion[]> {
    return screens()?.search(text, signal) ?? Promise.resolve([])
  }

  /** A suggestion's poster as an object URL, through our function; null without one. */
  function screenPoster(path: string): Promise<string | null> {
    return screens()?.poster(path) ?? Promise.resolve(null)
  }

  // ------------------------------------------------------------ the author search

  let authorSearch: AuthorSearch | null = null

  /** Suggestions for a name in Auto-Buy-Autor:innen (Open Library, through our function); empty when there are none. */
  function findAuthors(text: string, signal?: AbortSignal): Promise<AuthorSuggestion[]> {
    if (!authorSearch) {
      const client = useBackend()
      if (client) authorSearch = createAuthorSearch(client)
    }
    return authorSearch?.search(text, signal) ?? Promise.resolve([])
  }

  // ------------------------------------------------------ the city search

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
      onFailure: (reason) => {
        if (import.meta.dev) console.info(`[Ortssuche] Geoapify antwortet nicht (${reason}).`)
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
    completion.value = null
    detach()
  }

  return {
    completion,
    draft,
    queueState,
    reached,
    pendingPhoto,
    refusal,
    editRefusal,
    editRefusals,
    offline,
    cityProvider,
    attach,
    ensureReady,
    formValues,
    edit,
    submit,
    submitEdit,
    submitEditPhoto,
    addBook,
    pass,
    skip,
    submitPhoto,
    refusalFor,
    dismissRefusal,
    finish,
    findCities,
    findBooks,
    bookCover,
    findScreens,
    findAuthors,
    screenPoster,
    clearCompletion,
    reset,
  }
})
