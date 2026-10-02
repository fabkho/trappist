import { defineStore } from 'pinia'
import { createProfile, resumeStep, type OwnProfile, type WizardStep } from '~/data/profile'

export type ProfileStatus = 'idle' | 'loading' | 'ready' | 'error'

/**
 * The signed-in member's own profile: what the tab shell gates on, what the
 * profile tab shows and what the wizard edits. Shared by all three, so it holds
 * the loaded profile and the way to reach the data layer; screen-specific
 * actions (a wizard step's save, say) call `api()` and then `load()` again or
 * patch `profile` with what came back.
 */
export const useProfileStore = defineStore('profile', () => {
  const profile = ref<OwnProfile | null>(null)
  const status = ref<ProfileStatus>('idle')
  const error = ref<string | null>(null)

  const isComplete = computed(() => profile.value?.isComplete ?? false)

  /** Where the wizard picks up: `done` once complete. */
  const nextStep = computed<WizardStep>(() =>
    profile.value ? resumeStep(profile.value) : 'about',
  )

  /** The data layer for the current session. Null without a configured backend. */
  function api() {
    const client = useBackend()
    return client ? createProfile(client) : null
  }

  /** Fetch (again) from the database, the only source of truth. */
  async function load(): Promise<boolean> {
    const profileApi = api()
    if (!profileApi) {
      status.value = 'error'
      error.value = 'no backend configured'
      return false
    }
    status.value = 'loading'
    const result = await profileApi.getOwnProfile()
    if (result.error) {
      status.value = 'error'
      error.value = result.error
      return false
    }
    profile.value = result.data
    status.value = 'ready'
    error.value = null
    return true
  }

  /** Load once per session; callers that need fresh data call `load()`. */
  async function ensureLoaded(): Promise<boolean> {
    if (status.value === 'ready') return true
    return await load()
  }

  /** Forget everything, e.g. on sign-out, so the next member starts clean. */
  function reset() {
    profile.value = null
    status.value = 'idle'
    error.value = null
  }

  return { profile, status, error, isComplete, nextStep, api, load, ensureLoaded, reset }
})
