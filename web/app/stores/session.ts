import type { User } from '@supabase/supabase-js'
import { defineStore } from 'pinia'
import { inviteCodeFromQuery } from '~/data/admin'
import { createAuth, translateAuthError, type Auth } from '~/data/auth'
import { useProfileStore } from '~/stores/profile'
import { usePushStore } from '~/stores/push'
import { useRealtimeStore } from '~/stores/realtime'
import { clearPreviewCache } from '~/data/previewImages'
import { clearMediaCache } from '~/utils/storageCache'

export type SessionStatus = 'loading' | 'signedOut' | 'signedIn'

/** An address a code has been mailed to, and which screen asked for it. */
export type PendingCode = {
  email: string
  flow: 'signIn' | 'signUp'
  sentAt: number
}

const PENDING_KEY = 'trappist.pendingSignIn'

/**
 * The code of an invite link (`/sign-in?code=STILLE26`, the QR on a weekend's
 * handout). Per tab and session: it only has to survive the step from the
 * address to the signup screen, and a reload in between.
 */
const INVITE_KEY = 'trappist.inviteCode'

// otp_expiry in supabase/config.toml. After that the stored address only leads
// to a code that no longer works, so it is dropped rather than restored.
const PENDING_TTL_MS = 60 * 60 * 1000

/**
 * Who is signed in, and which code is in the air. The screens read this and
 * call its actions; nothing below the store knows about Vue, and nothing above
 * it knows about Supabase.
 */
export const useSessionStore = defineStore('session', () => {
  const status = ref<SessionStatus>('loading')
  const user = ref<User | null>(null)
  const pending = ref<PendingCode | null>(null)
  const error = ref<string | null>(null)
  const busy = ref(false)

  // The address the signup screen is working on. Not persisted: unlike a
  // mailed code, nothing has been sent yet, so a relaunch starts over.
  const signUpEmail = ref<string | null>(null)

  /** The code an invite link brought, for the signup screen's invite field. */
  const inviteFromLink = ref<string | null>(null)

  /**
   * The sign-in screen hands over its query. A link with a code remembers it
   * (sessionStorage), so the signup step can prefill it if the address turns
   * out to be new; a known address signs in and never sees it.
   */
  function rememberInviteFrom(query: Record<string, unknown>) {
    const code = inviteCodeFromQuery(query)
    if (code) {
      inviteFromLink.value = code
      if (import.meta.client) window.sessionStorage.setItem(INVITE_KEY, code)
    }
  }

  /** What the signup screen starts its invite field with (still editable). */
  function rememberedInvite(): string | null {
    if (inviteFromLink.value) return inviteFromLink.value
    if (!import.meta.client) return null
    return inviteCodeFromQuery({ code: window.sessionStorage.getItem(INVITE_KEY) ?? '' })
  }

  function forgetInvite() {
    inviteFromLink.value = null
    if (import.meta.client) window.sessionStorage.removeItem(INVITE_KEY)
  }

  function auth(): Auth | null {
    const client = useBackend()
    return client ? createAuth(client) : null
  }

  /**
   * One place for the busy flag, the cleared error and the double-tap guard, so
   * no screen has to remember them. A build without its Supabase config falls
   * out here; the sign-in screen shows the config problem instead of the form,
   * so this is the belt to that screen's braces.
   */
  async function run<T>(action: (auth: Auth) => Promise<T>): Promise<T | null> {
    if (busy.value) return null
    const client = auth()
    if (!client) {
      error.value = translateAuthError('no backend configured')
      return null
    }
    busy.value = true
    error.value = null
    try {
      return await action(client)
    } finally {
      busy.value = false
    }
  }

  function readPending(): PendingCode | null {
    if (!import.meta.client) return null
    const raw = window.localStorage.getItem(PENDING_KEY)
    if (!raw) return null
    try {
      const stored = JSON.parse(raw) as PendingCode
      if (!stored?.email || Date.now() - stored.sentAt > PENDING_TTL_MS) {
        window.localStorage.removeItem(PENDING_KEY)
        return null
      }
      return stored
    } catch {
      window.localStorage.removeItem(PENDING_KEY)
      return null
    }
  }

  /**
   * iOS kills an installed app while the member is in Mail reading the code and
   * relaunches it at the start URL. The address therefore has to outlive the
   * process, or she comes back to an empty form.
   */
  function setPending(next: PendingCode) {
    pending.value = next
    if (import.meta.client) window.localStorage.setItem(PENDING_KEY, JSON.stringify(next))
  }

  function clearPending() {
    pending.value = null
    if (import.meta.client) window.localStorage.removeItem(PENDING_KEY)
  }

  /** The one way the signed-in state changes, wherever the news comes from. */
  function adopt(next: User | null) {
    // Signing out, or someone else signing in on this phone: whatever the
    // profile store holds belongs to the previous member and must not be shown
    // (or gate-checked) for the next one.
    if (!next || next.id !== user.value?.id) useProfileStore().reset()
    user.value = next
    status.value = next ? 'signedIn' : 'signedOut'
    if (next) clearPending()
  }

  /** Run by the session plugin before the first route resolves. */
  async function restore() {
    pending.value = readPending()
    const client = useBackend()
    if (!client) {
      status.value = 'signedOut'
      return
    }
    const { data } = await client.auth.getSession()
    adopt(data.session?.user ?? null)
  }

  /** The entry screen: the address alone decides which screen comes next. */
  async function submitEmail(email: string): Promise<'verify' | 'signUp' | null> {
    const address = email.trim()
    return await run(async (client) => {
      const result = await client.requestCode(address)
      if (result.kind === 'error') {
        error.value = result.message
        return null
      }
      if (result.kind === 'unknownEmail') {
        signUpEmail.value = address
        return 'signUp'
      }
      setPending({ email: address, flow: 'signIn', sentAt: Date.now() })
      return 'verify'
    })
  }

  async function submitSignUp(input: {
    inviteCode: string
    acceptedTerms: boolean
  }): Promise<'verify' | null> {
    const address = signUpEmail.value
    if (!address) return null
    return await run(async (client) => {
      const { error: message } = await client.requestSignUpCode({ email: address, ...input })
      if (message) {
        error.value = message
        return null
      }
      setPending({ email: address, flow: 'signUp', sentAt: Date.now() })
      // The account exists now (its code is in the mail): the link has done its job.
      forgetInvite()
      return 'verify'
    })
  }

  async function verify(code: string): Promise<boolean> {
    const address = pending.value?.email
    if (!address) return false
    const verified = await run(async (client) => {
      const { error: message } = await client.verifyCode(address, code)
      if (message) {
        error.value = message
        return false
      }
      signUpEmail.value = null
      const { data } = await useBackend()!.auth.getUser()
      adopt(data.user ?? null)
      return true
    })
    return verified ?? false
  }

  /**
   * Both flows resend the same way: asking for the first signup code already
   * created the account, so from the verify screen on there is only signing in.
   */
  async function resend(): Promise<boolean> {
    const current = pending.value
    if (!current) return false
    const sent = await run(async (client) => {
      const result = await client.requestCode(current.email)
      if (result.kind !== 'sent') {
        error.value =
          result.kind === 'error' ? result.message : translateAuthError('unknown email on resend')
        return false
      }
      setPending({ ...current, sentAt: Date.now() })
      return true
    })
    return sent ?? false
  }

  /** "Andere E-Mail": the code in the mailbox is abandoned, not used. */
  function changeEmail() {
    clearPending()
    signUpEmail.value = null
    error.value = null
  }

  async function signOut() {
    // This device's push subscription goes first, while her session may still delete it (#18).
    await usePushStore().signOut()
    await useRealtimeStore().stop()
    await auth()?.signOut()
    // What the worker kept of her conversations and of the Feed is nobody else's
    // (app/utils/storageCache.ts): a second member on the same phone must not be
    // handed the pictures out of its cache.
    await clearMediaCache(globalThis.caches)
    // The covers and posters she searched for (data/previewImages.ts) likewise.
    await clearPreviewCache(globalThis.caches)
    adopt(null)
  }

  return {
    status,
    user,
    pending,
    signUpEmail,
    inviteFromLink,
    error,
    busy,
    rememberInviteFrom,
    rememberedInvite,
    forgetInvite,
    adopt,
    restore,
    submitEmail,
    submitSignUp,
    verify,
    resend,
    changeEmail,
    signOut,
  }
})
