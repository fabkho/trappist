import { defineStore } from 'pinia'
import { createAccount } from '~/data/account'
import { createMatching } from '~/data/matching'
import {
  createNotificationPrefs,
  NOTIFICATION_KINDS,
  type NotificationKind,
  type NotificationPrefs,
} from '~/data/notifications'
import { translateProfileError } from '~/data/profile'
import { matching } from '~/copy/matching'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'

export type PrefsStatus = 'idle' | 'loading' | 'ready' | 'error'

const SOMETHING_WRONG = translateProfileError('')

/**
 * Einstellungen (spec 4.5, #21): the three notification switches, the data
 * export and deleting the account. The screens render this and forward taps;
 * the data layer (`data/notifications.ts`, `data/account.ts`) talks to the
 * database.
 *
 * - **Switches are optimistic.** A tap flips the switch at once and sends only
 *   that switch. The answer (all three as stored) is taken for the switches
 *   nobody is changing right now; for the tapped one only if it is the answer
 *   to her latest tap. A refusal (offline) puts the switch back where the
 *   database has it, with a sentence under the group.
 * - **"Für Mitglieder sichtbar"** (admins only, never the host): the same
 *   optimistic switch over `accounts.hidden` (`setHidden`), on = visible. A
 *   refusal puts it back with the database's sentence under it. What the
 *   database confirms is written into her own profile too, so Mein Profil
 *   shows "Für Mitglieder ausgeblendet" without a reload.
 * - **„In Vorschlägen erscheinen“** (everyone): the same optimistic switch over
 *   `accounts.in_suggestions` (`setInSuggestions`, data/matching.ts). Off, she is
 *   in nobody's „Vielleicht passt ihr zusammen“; she still gets her own and still
 *   sees what she shares with others. A refusal puts it back with a sentence.
 * - **The export** is a download made on the device: `exportData()` →
 *   `Blob` → an `<a download>` click, saved as `bookretreats-daten-YYYY-MM-DD.json`.
 * - **Deleting** goes through `deleteAccount()` (photo, database, local
 *   sign-out). Supabase then reports `SIGNED_OUT`, which the session plugin
 *   turns into `/sign-in`; `farewell` is up by then, so that screen says goodbye.
 *   What this device kept for her (wizard draft, save queues) is removed.
 */
export const useSettingsStore = defineStore('settings', () => {
  const session = useSessionStore()

  // ------------------------------------------------------------ notifications

  const prefs = ref<NotificationPrefs | null>(null)
  const prefsStatus = ref<PrefsStatus>('idle')
  const prefsError = ref<string | null>(null)
  /** The switch whose last change did not save (its sentence shows under the group). */
  const prefFailed = ref<NotificationKind | null>(null)
  /** Whose prefs `prefs` are: another member signing in on this device starts over. */
  const prefsOwner = ref<string | null>(null)

  /** What the database last confirmed, per switch: where a failed tap goes back to. */
  let confirmed: NotificationPrefs | null = null
  /** Per switch, the number of her latest tap still waiting for its answer. */
  const inFlight: Partial<Record<NotificationKind, number>> = {}
  let taps = 0

  function prefsApi() {
    const client = useBackend()
    return client ? createNotificationPrefs(client) : null
  }

  /** Reads her switches (again). Shows what it has while it asks. */
  async function loadPrefs(): Promise<void> {
    const owner = session.user?.id ?? null
    if (prefsOwner.value !== owner) {
      prefs.value = null
      confirmed = null
      prefsOwner.value = owner
    }
    const repo = prefsApi()
    if (!repo || !owner) {
      prefsStatus.value = 'error'
      prefsError.value = SOMETHING_WRONG
      return
    }
    if (!prefs.value) prefsStatus.value = 'loading'
    prefsError.value = null
    const result = await repo.get()
    if (prefsOwner.value !== owner) return
    if (result.error !== null) {
      if (!prefs.value) prefsStatus.value = 'error'
      prefsError.value = result.error
      return
    }
    confirmed = result.data
    // A switch she is changing right now keeps what she tapped.
    const shown = prefs.value
    const next = { ...result.data }
    for (const kind of NOTIFICATION_KINDS) {
      if (inFlight[kind] !== undefined && shown) next[kind] = shown[kind]
    }
    prefs.value = next
    prefsStatus.value = 'ready'
  }

  /** One switch, at once; sent in the background. */
  async function setPref(kind: NotificationKind, value: boolean): Promise<void> {
    if (!prefs.value) return
    const repo = prefsApi()
    if (!repo) return
    const owner = prefsOwner.value
    const tap = ++taps
    inFlight[kind] = tap
    prefs.value = { ...prefs.value, [kind]: value }
    if (prefFailed.value === kind) prefFailed.value = null

    const result = await repo.set({ [kind]: value })
    if (prefsOwner.value !== owner || !prefs.value) return
    const latest = inFlight[kind] === tap
    if (latest) delete inFlight[kind]

    if (result.error !== null) {
      // Only her latest tap decides; an older one that failed is overtaken.
      if (latest) {
        prefs.value = { ...prefs.value, [kind]: confirmed?.[kind] ?? !value }
        prefFailed.value = kind
      }
      return
    }
    confirmed = result.data
    const next = { ...prefs.value, updatedAt: result.data.updatedAt }
    for (const k of NOTIFICATION_KINDS) {
      // Switches with a tap still on its way keep what she tapped.
      if (inFlight[k] === undefined) next[k] = result.data[k]
    }
    prefs.value = next
  }

  // -------------------------------------------------------------- visibility

  /** Whether she hid her profile from members; null until read. */
  const hidden = ref<boolean | null>(null)
  const hiddenOwner = ref<string | null>(null)
  /** The sentence of her last switch that did not save. */
  const hiddenError = ref<string | null>(null)
  /** What the database last confirmed: where a failed tap goes back to. */
  let hiddenConfirmed: boolean | null = null
  let hiddenTaps = 0
  let hiddenInFlight: number | null = null

  /** Mein Profil follows what the database stored. */
  function tellProfile(value: boolean) {
    const profile = useProfileStore()
    if (profile.profile && profile.profile.id === hiddenOwner.value && profile.profile.isHidden !== value) {
      profile.profile = { ...profile.profile, isHidden: value }
    }
  }

  /** Reads the flag (again). Her own profile's copy shows meanwhile. */
  async function loadHidden(): Promise<void> {
    const owner = session.user?.id ?? null
    if (hiddenOwner.value !== owner) {
      hiddenOwner.value = owner
      hiddenConfirmed = null
      hiddenError.value = null
      const own = useProfileStore().profile
      hidden.value = own && own.id === owner ? own.isHidden : null
    }
    const repo = accountApi()
    if (!repo || !owner) return
    const result = await repo.getHidden()
    if (hiddenOwner.value !== owner || result.error !== null) return
    hiddenConfirmed = result.data
    // A tap on its way keeps what she tapped.
    if (hiddenInFlight === null) hidden.value = result.data
    tellProfile(result.data)
  }

  /** "Für Mitglieder sichtbar": `visible` true shows her, false hides her. At once; sent in the background. */
  async function setVisible(visible: boolean): Promise<void> {
    const repo = accountApi()
    const owner = hiddenOwner.value
    if (!repo || !owner || hidden.value === null) return
    const tap = ++hiddenTaps
    hiddenInFlight = tap
    hidden.value = !visible
    hiddenError.value = null

    const result = await repo.setHidden(!visible)
    if (hiddenOwner.value !== owner) return
    const latest = hiddenInFlight === tap
    if (latest) hiddenInFlight = null

    if (result.error !== null) {
      // Only her latest tap decides; an older one that failed is overtaken.
      if (latest) {
        hidden.value = hiddenConfirmed ?? visible
        hiddenError.value = result.error
      }
      return
    }
    hiddenConfirmed = result.data
    if (latest) hidden.value = result.data
    tellProfile(result.data)
  }

  function resetHidden() {
    hidden.value = null
    hiddenOwner.value = null
    hiddenConfirmed = null
    hiddenInFlight = null
    hiddenError.value = null
  }

  // ----------------------------------------------------------- suggestions

  /** „In Vorschlägen erscheinen“; null until read. */
  const inSuggestions = ref<boolean | null>(null)
  const inSuggestionsOwner = ref<string | null>(null)
  /** The sentence of her last switch that did not save. */
  const inSuggestionsError = ref<string | null>(null)
  /** What the database last confirmed: where a failed tap goes back to. */
  let suggestionsConfirmed: boolean | null = null
  let suggestionsTaps = 0
  let suggestionsInFlight: number | null = null

  function matchingApi() {
    const client = useBackend()
    return client ? createMatching(client) : null
  }

  /** Reads the flag (again). */
  async function loadInSuggestions(): Promise<void> {
    const owner = session.user?.id ?? null
    if (inSuggestionsOwner.value !== owner) {
      inSuggestionsOwner.value = owner
      inSuggestions.value = null
      suggestionsConfirmed = null
      inSuggestionsError.value = null
    }
    const repo = matchingApi()
    if (!repo || !owner) return
    const result = await repo.getInSuggestions()
    if (inSuggestionsOwner.value !== owner || result.error !== null) return
    suggestionsConfirmed = result.data
    // A tap on its way keeps what she tapped.
    if (suggestionsInFlight === null) inSuggestions.value = result.data
  }

  /** „In Vorschlägen erscheinen“ on or off. At once; sent in the background. */
  async function setInSuggestions(on: boolean): Promise<void> {
    const repo = matchingApi()
    const owner = inSuggestionsOwner.value
    if (!repo || !owner || inSuggestions.value === null) return
    const tap = ++suggestionsTaps
    suggestionsInFlight = tap
    inSuggestions.value = on
    inSuggestionsError.value = null

    const result = await repo.setInSuggestions(on)
    if (inSuggestionsOwner.value !== owner) return
    const latest = suggestionsInFlight === tap
    if (latest) suggestionsInFlight = null

    if (result.error !== null) {
      // Only her latest tap decides; an older one that failed is overtaken.
      if (latest) {
        inSuggestions.value = suggestionsConfirmed ?? !on
        inSuggestionsError.value = matching.optOut.saveFailed
      }
      return
    }
    suggestionsConfirmed = result.data
    if (latest) inSuggestions.value = result.data
  }

  function resetInSuggestions() {
    inSuggestions.value = null
    inSuggestionsOwner.value = null
    suggestionsConfirmed = null
    suggestionsInFlight = null
    inSuggestionsError.value = null
  }

  // ------------------------------------------------------------------ export

  const exportBusy = ref(false)
  const exportError = ref<string | null>(null)
  /** The file name of the last export, for the quiet line under the row. */
  const exportedAs = ref<string | null>(null)

  function accountApi() {
    const client = useBackend()
    return client ? createAccount(client) : null
  }

  /** "Meine Daten exportieren": asks the database, then saves the file on the device. */
  async function exportData(): Promise<boolean> {
    if (exportBusy.value) return false
    const repo = accountApi()
    if (!repo) {
      exportError.value = SOMETHING_WRONG
      return false
    }
    exportBusy.value = true
    exportError.value = null
    exportedAs.value = null
    try {
      const result = await repo.exportData()
      if (result.error !== null) {
        exportError.value = result.error
        return false
      }
      const file = result.data
      const url = URL.createObjectURL(new Blob([file.json], { type: file.mimeType }))
      const link = document.createElement('a')
      link.href = url
      link.download = file.filename
      link.rel = 'noopener'
      document.body.append(link)
      link.click()
      link.remove()
      // Safari reads the blob after the click returns; let it, then let it go.
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      exportedAs.value = file.filename
      return true
    } finally {
      exportBusy.value = false
    }
  }

  // ------------------------------------------------------------------ delete

  const deleteBusy = ref(false)
  const deleteError = ref<string | null>(null)
  /** Up from the moment her account is gone until the sign-in screen has said goodbye. */
  const farewell = ref(false)

  /** Deletes her account for good. Resolves true when it is gone (she is signed out then). */
  async function deleteAccount(): Promise<boolean> {
    if (deleteBusy.value) return false
    const repo = accountApi()
    const id = session.user?.id ?? null
    if (!repo || !id) {
      deleteError.value = SOMETHING_WRONG
      return false
    }
    deleteBusy.value = true
    deleteError.value = null
    // Raised before the call: the sign-out at its end sends her to /sign-in at once.
    farewell.value = true
    try {
      const result = await repo.deleteAccount()
      if (result.error !== null) {
        farewell.value = false
        deleteError.value = result.error
        return false
      }
      forgetDevice(id)
      resetPrefs()
      resetHidden()
      resetInSuggestions()
      // The data layer signed out locally; this ends the live channel and empties the stores.
      await session.signOut()
      return true
    } finally {
      deleteBusy.value = false
    }
  }

  /** Everything this device kept under her id (wizard draft, save queues). */
  function forgetDevice(id: string) {
    if (!import.meta.client) return
    const storage = window.localStorage
    const keys: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      // `….<id>`, or `….<id>.<tab>` for what is kept per tab (the chat's send queue).
      if (key?.startsWith('trappist.') && (key.endsWith(`.${id}`) || key.includes(`.${id}.`))) keys.push(key)
    }
    for (const key of keys) storage.removeItem(key)
  }

  function resetPrefs() {
    prefs.value = null
    confirmed = null
    prefsOwner.value = null
    prefsStatus.value = 'idle'
    prefsError.value = null
    prefFailed.value = null
    for (const kind of NOTIFICATION_KINDS) delete inFlight[kind]
  }

  /** The sign-in screen said goodbye. */
  function clearFarewell() {
    farewell.value = false
  }

  return {
    prefs,
    prefsStatus,
    prefsError,
    prefFailed,
    loadPrefs,
    setPref,
    hidden,
    hiddenError,
    loadHidden,
    setVisible,
    resetHidden,
    inSuggestions,
    inSuggestionsError,
    loadInSuggestions,
    setInSuggestions,
    resetInSuggestions,
    exportBusy,
    exportError,
    exportedAs,
    exportData,
    deleteBusy,
    deleteError,
    farewell,
    deleteAccount,
    clearFarewell,
    resetPrefs,
  }
})
