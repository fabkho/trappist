import { defineStore } from 'pinia'
import { browserPushPlatform, createPush, isIos, type PushRepository, type PushState } from '~/data/push'
import { useSessionStore } from '~/stores/session'

/** `loading` until the device has been looked at. */
export type PushStatus = PushState | 'loading'

/** Per device and member: `due` after her first request or message, `dismissed` once she said "Nicht jetzt". */
const promptKey = (memberId: string) => `trappist.pushPrompt.${memberId}`

/**
 * Push notifications on this device (#18): the row in Einstellungen, the one
 * prompt in the Inbox, and the device's part of signing in and out. The data
 * layer (`data/push.ts`) talks to the browser and the database; this keeps
 * what the screens show.
 *
 * - **Asked only from a tap.** "Benachrichtigungen aktivieren" (Einstellungen or
 *   the Inbox card) is the only thing that ever makes the browser ask.
 * - **The prompt** comes once per device and member, after a meaningful moment:
 *   her first connect request or message sent from this device (`noteMoment`),
 *   never on first launch. It shows only while push is possible and off; "Nicht
 *   jetzt" puts it away for good on this device.
 * - **The offer** at the end of sign-up (the wizard's done screen, `PushOfferCard`) is the same
 *   question one tap earlier: "Benachrichtigungen aktivieren" or "Später". Either settles the prompt
 *   above, so the Inbox never asks again. In Safari on an iPhone it is the install line instead.
 * - **On every start** (plugins/push.client.ts) `resync` confirms or renews her
 *   subscription, if she switched push on here.
 * - **Signing out** deletes this device's subscription first, while her session
 *   may still do it (`stores/session.ts`).
 */
export const usePushStore = defineStore('push', () => {
  const session = useSessionStore()

  const status = ref<PushStatus>('loading')
  const busy = ref(false)
  const error = ref<string | null>(null)
  /** Whose device state `status` is. */
  const owner = ref<string | null>(null)
  const prompt = ref<'none' | 'due' | 'dismissed'>('none')

  /** The app has a VAPID key; without one nothing of push is shown. */
  const configured = computed(() => String(useRuntimeConfig().public.vapidPublicKey ?? '').trim() !== '')

  const ios = import.meta.client ? isIos(navigator.userAgent, navigator.platform, navigator.maxTouchPoints) : false

  function repo(): PushRepository | null {
    const client = useBackend()
    const memberId = session.user?.id
    if (!client || !memberId || !import.meta.client) return null
    return createPush(client, {
      publicKey: String(useRuntimeConfig().public.vapidPublicKey ?? ''),
      platform: browserPushPlatform(),
      storage: window.localStorage,
      memberId,
    })
  }

  function follow() {
    const id = session.user?.id ?? null
    if (owner.value === id) return
    owner.value = id
    status.value = 'loading'
    error.value = null
    prompt.value = id && import.meta.client ? readPrompt(id) : 'none'
  }

  function readPrompt(id: string): 'none' | 'due' | 'dismissed' {
    const value = window.localStorage.getItem(promptKey(id))
    return value === 'due' || value === 'dismissed' ? value : 'none'
  }

  /** Looks at the device again (Einstellungen opens, the app comes back). */
  async function refresh(): Promise<void> {
    follow()
    const r = repo()
    if (!r) return
    const mine = owner.value
    const next = await r.state()
    if (owner.value === mine) status.value = next
  }

  /** "Benachrichtigungen aktivieren". */
  async function enable(): Promise<void> {
    follow()
    const r = repo()
    if (!r || busy.value) return
    busy.value = true
    error.value = null
    try {
      const result = await r.enable()
      if (result.error !== null) error.value = result.error
      else status.value = result.data
      // Asked once: whatever she answered, the card has done its job.
      if (result.data && result.data !== 'off') settlePrompt()
    } finally {
      busy.value = false
    }
  }

  /** "Auf diesem Gerät ausschalten". */
  async function disable(): Promise<void> {
    follow()
    const r = repo()
    if (!r || busy.value) return
    busy.value = true
    error.value = null
    try {
      const result = await r.disable()
      status.value = 'off'
      if (result.error !== null) error.value = result.error
    } finally {
      busy.value = false
    }
  }

  /** On every start while signed in. */
  async function resync(): Promise<void> {
    follow()
    const r = repo()
    if (!r) return
    const mine = owner.value
    const next = await r.resync()
    if (owner.value === mine) status.value = next
  }

  /** Before the session goes: this device's subscription goes with it. */
  async function signOut(): Promise<void> {
    await repo()?.signOut().catch(() => undefined)
    owner.value = null
    status.value = 'loading'
    prompt.value = 'none'
  }

  // ---------------------------------------------------------------- prompt

  /** She sent a connect request or a message from this device. */
  function noteMoment() {
    follow()
    const id = owner.value
    if (!id || prompt.value !== 'none') return
    prompt.value = 'due'
    window.localStorage.setItem(promptKey(id), 'due')
  }

  /** "Nicht jetzt", or asked once from the card or the settings. */
  function settlePrompt() {
    const id = owner.value
    if (!id) return
    prompt.value = 'dismissed'
    window.localStorage.setItem(promptKey(id), 'dismissed')
  }

  /** The card shows: the moment came, it was not put away, and push is possible but off. */
  const promptVisible = computed(() => prompt.value === 'due' && status.value === 'off')

  /**
   * The offer on the wizard's done screen: push is possible but off here, and she has not answered
   * it (or the Inbox card) yet. The same memory as the prompt, so she is never asked twice.
   */
  const offerVisible = computed(() => configured.value && prompt.value !== 'dismissed' && status.value === 'off')

  /** The done screen in an iPhone's Safari: the app has to be on the home screen first (a line, no action). */
  const offerInstall = computed(() => configured.value && status.value === 'install')

  return {
    configured,
    status,
    busy,
    error,
    ios,
    promptVisible,
    offerVisible,
    offerInstall,
    refresh,
    enable,
    disable,
    resync,
    signOut,
    noteMoment,
    dismissPrompt: settlePrompt,
  }
})
