import { defineStore } from 'pinia'
import { setOptionBook } from '~/copy/options'
import {
  choiceOptions,
  createOptions,
  moveOption,
  offeredOptions,
  readCachedOptions,
  retiredOptions,
  tidyLabel,
  writeCachedOptions,
  type AdminOption,
  type OptionKind,
  type OptionsStorage,
  type ProfileOption,
} from '~/data/options'
import { translateProfileError } from '~/data/profile'
import type { Done, Loaded } from '~/data/result'

type Status = 'idle' | 'loading' | 'ready' | 'error'

/** No backend configured: the same sentence every layer gives for it. */
const NO_BACKEND = translateProfileError('no backend configured')

function storage(): OptionsStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/**
 * The profile's choices (owner's test round 2; `app/data/options.ts`): the genres, drinks and
 * hobbies the wizard and Profil bearbeiten offer, and the labels every screen shows for a key.
 *
 * For everyone: the lists come from the database once per session (`ensureLoaded`; the shell's
 * gate asks), kept on the device so the next start has its labels before the first answer, and
 * laid into the label book (`app/copy/options.ts`) that `genreNames`, `drinkNames` and
 * `hobbyNames` read. The forms ask `choices(kind, picked)`: what is offered, plus a retired option
 * she still has.
 *
 * For the Orga (Profil-Auswahl): the lists with how many profiles have each (`loadAdmin`), and the
 * changes. Moving is optimistic (the row moves at once and moves back with the sentence when
 * refused); adding, renaming, removing and restoring wait for the answer, which the sheet shows.
 * After every change the lists are read again, so the label book follows at once.
 */
export const useOptionsStore = defineStore('options', () => {
  function api() {
    const client = useBackend()
    return client ? createOptions(client) : null
  }

  // ----------------------------------------------------------- for everyone

  const options = ref<ProfileOption[]>(readCachedOptions(storage()))
  setOptionBook(options.value)
  const status = ref<Status>('idle')
  const error = ref<string | null>(null)
  let pending: Promise<boolean> | null = null

  function keep(list: ProfileOption[]) {
    options.value = list
    setOptionBook(list)
    writeCachedOptions(storage(), list)
  }

  /** Reads the lists; true when they came. */
  function refresh(): Promise<boolean> {
    if (pending) return pending
    const repo = api()
    if (!repo) {
      status.value = 'error'
      error.value = NO_BACKEND
      return Promise.resolve(false)
    }
    if (status.value !== 'ready') status.value = 'loading'
    pending = repo
      .list()
      .then((result) => {
        if (result.error !== null) {
          error.value = result.error
          // What the device already holds still serves.
          status.value = options.value.length ? 'ready' : 'error'
          return false
        }
        keep(result.data)
        error.value = null
        status.value = 'ready'
        return true
      })
      .finally(() => (pending = null))
    return pending
  }

  let fetched = false
  /**
   * Once per session: with lists on the device it answers at once and reads fresh ones behind;
   * without, it waits for them.
   */
  async function ensureLoaded(): Promise<void> {
    if (fetched) return
    fetched = true
    if (options.value.length) {
      status.value = 'ready'
      void refresh()
      return
    }
    if (!(await refresh())) fetched = false
  }

  /** The offered options of a kind, in their order ("andere" not included). */
  const offered = (kind: OptionKind) => offeredOptions(options.value, kind)

  /** A form's chips: the offered options, then retired ones she still has. */
  const choices = (kind: OptionKind, picked: readonly string[]) => choiceOptions(options.value, kind, picked)

  // ------------------------------------------------------------- the Orga

  const admin = ref<AdminOption[]>([])
  const adminStatus = ref<Status>('idle')
  const adminError = ref<string | null>(null)

  /** Takes the Orga's lists, and lays them into the label book for everyone's screens too. */
  function keepAdmin(list: AdminOption[]) {
    admin.value = list
    keep(list.map(({ members: _members, ...option }) => option))
  }

  async function loadAdmin(): Promise<boolean> {
    const repo = api()
    if (!repo) {
      adminStatus.value = 'error'
      adminError.value = NO_BACKEND
      return false
    }
    if (adminStatus.value !== 'ready') adminStatus.value = 'loading'
    const result = await repo.adminList()
    if (result.error !== null) {
      adminError.value = result.error
      if (adminStatus.value !== 'ready') adminStatus.value = 'error'
      return false
    }
    keepAdmin(result.data)
    adminError.value = null
    adminStatus.value = 'ready'
    return true
  }

  const adminOffered = (kind: OptionKind) => offeredOptions(admin.value, kind)
  const adminRetired = (kind: OptionKind) => retiredOptions(admin.value, kind)

  async function after(done: Done): Promise<Done> {
    if (!done.error) await loadAdmin()
    return done
  }

  /** A new option at the end of its list; the sentence when refused. */
  async function add(kind: OptionKind, label: string): Promise<Loaded<string>> {
    const repo = api()
    if (!repo) return { data: null, error: NO_BACKEND }
    const result = await repo.add(kind, tidyLabel(label))
    if (result.error === null) await loadAdmin()
    return result
  }

  async function rename(id: string, label: string): Promise<Done> {
    const repo = api()
    if (!repo) return { error: NO_BACKEND }
    return after(await repo.rename(id, tidyLabel(label)))
  }

  /** The sentence of a move the database refused, for the screen's banner. */
  const moveError = ref<string | null>(null)
  let moves = Promise.resolve()

  /** One place up or down, at once; sent in order behind the others. */
  function move(id: string, step: -1 | 1): Promise<void> {
    const before = admin.value
    admin.value = moveOption(admin.value, id, step)
    moveError.value = null
    const repo = api()
    moves = moves.then(async () => {
      if (!repo) {
        admin.value = before
        moveError.value = NO_BACKEND
        return
      }
      const done = await repo.move(id, step)
      if (done.error) {
        moveError.value = done.error
        await loadAdmin()
        return
      }
      keep(admin.value.map(({ members: _members, ...option }) => option))
    })
    return moves
  }

  /** How many profiles have it now (read fresh, before the question); null when it cannot be read. */
  async function usage(id: string): Promise<number | null> {
    if (!(await loadAdmin())) return null
    return admin.value.find((o) => o.id === id)?.members ?? null
  }

  async function retire(id: string): Promise<Done> {
    const repo = api()
    if (!repo) return { error: NO_BACKEND }
    return after(await repo.retire(id))
  }

  async function restore(id: string): Promise<Done> {
    const repo = api()
    if (!repo) return { error: NO_BACKEND }
    return after(await repo.restore(id))
  }

  return {
    options,
    status,
    error,
    refresh,
    ensureLoaded,
    offered,
    choices,
    admin,
    adminStatus,
    adminError,
    loadAdmin,
    adminOffered,
    adminRetired,
    add,
    rename,
    move,
    moveError,
    usage,
    retire,
    restore,
  }
})
