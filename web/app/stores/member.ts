import { defineStore } from 'pinia'
import { createConnections, type Connection } from '~/data/connections'
import { createMatching, type Reason } from '~/data/matching'
import { createMembers, MEMBER_UNAVAILABLE, type MemberProfile } from '~/data/members'
import type { Loaded } from '~/data/result'
import { usePushStore } from '~/stores/push'

export type MemberStatus = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error'

const NONE: Connection = { state: 'none', id: null }

/** How long a refusal stays over the action area when nobody taps it away. */
const ERROR_MS = 8000

/**
 * The member in the profile sheet (#12) and where the signed-in member stands
 * with her (#14): who is shown, her profile, the connect state and the
 * actions on it.
 *
 * The actions are optimistic where that is safe: the state flips the moment
 * she taps, and goes back with the database's German sentence when it refuses
 * (the rate limit, a request that was answered in the meantime). After a
 * refusal about the pair the state is read again, because the button was out
 * of date. Everything the screens call is here; the components only render.
 */
export const useMemberStore = defineStore('member', () => {
  const id = ref<string | null>(null)
  const status = ref<MemberStatus>('idle')
  const profile = ref<MemberProfile | null>(null)
  /** The sentence for a profile that could not be loaded (`unavailable`, `error`). */
  const error = ref<string | null>(null)
  /**
   * „Was euch verbindet“ (`shared_with()`): null while unread, when there is nothing to say
   * about her (the host, herself) or when it could not be read (the card simply stays away);
   * `[]` when they share nothing yet.
   */
  const shared = ref<Reason[] | null>(null)

  const connection = ref<Connection>({ ...NONE })
  /** False until the first read of the state: the action area shows a quiet placeholder. */
  const connectionReady = ref(false)
  /** The sentence for the last refused action, shown over the action area. */
  const actionError = ref<string | null>(null)
  /** "Anfrage zurückziehen?" is asked, in the place of the hint. */
  const confirmingWithdraw = ref(false)
  /** An action is on its way; a second tap is ignored until it lands. */
  const busy = ref(false)

  // A newer `open` or `reset` makes every older answer stale.
  let generation = 0
  let inflight: Promise<void> | null = null
  let errorTimer: ReturnType<typeof setTimeout> | undefined

  function apis() {
    const client = useBackend()
    return client
      ? { members: createMembers(client), connections: createConnections(client), matching: createMatching(client) }
      : null
  }

  function say(sentence: string | null) {
    clearTimeout(errorTimer)
    actionError.value = sentence
    if (sentence) errorTimer = setTimeout(() => (actionError.value = null), ERROR_MS)
  }

  /** Forget the member shown, e.g. when the sheet has closed. */
  function reset() {
    generation++
    clearTimeout(errorTimer)
    id.value = null
    status.value = 'idle'
    profile.value = null
    error.value = null
    shared.value = null
    connection.value = { ...NONE }
    connectionReady.value = false
    actionError.value = null
    confirmingWithdraw.value = false
    busy.value = false
    inflight = null
  }

  /** Show `memberId`: her profile and the connect state, read side by side. */
  async function open(memberId: string): Promise<void> {
    reset()
    const mine = generation
    id.value = memberId
    status.value = 'loading'
    const api = apis()
    if (!api) {
      status.value = 'error'
      error.value = 'no backend configured'
      return
    }
    const [shown, state, common] = await Promise.all([
      api.members.getMemberProfile(memberId),
      api.connections.state(memberId),
      api.matching.sharedWith(memberId),
    ])
    if (mine !== generation) return
    if (shown.error) {
      status.value = shown.error === MEMBER_UNAVAILABLE ? 'unavailable' : 'error'
      error.value = shown.error
      return
    }
    profile.value = shown.data
    // What they share is a nicety: a failed read leaves the card out rather than the sheet.
    shared.value = common.error === null ? common.data : null
    status.value = 'ready'
    if (state.error) say(state.error)
    else {
      connection.value = state.data
      connectionReady.value = true
    }
  }

  /** Read the state again from the database, the only source of truth. */
  async function refreshState(): Promise<void> {
    const mine = generation
    const memberId = id.value
    const api = apis()
    if (!api || !memberId) return
    const state = await api.connections.state(memberId)
    if (mine !== generation || state.error) return
    connection.value = state.data
    connectionReady.value = true
  }

  /**
   * Flip to `next` at once, send `call`, and on a refusal go back to what was
   * there with the database's sentence, then read the state again.
   */
  function act(next: Connection, call: (a: NonNullable<ReturnType<typeof apis>>) => Promise<Loaded<Connection>>) {
    const api = apis()
    if (!api || busy.value) return
    const mine = generation
    const before = connection.value
    say(null)
    confirmingWithdraw.value = false
    connection.value = next
    busy.value = true
    const run = (async () => {
      const result = await call(api)
      if (mine !== generation) return
      busy.value = false
      if (result.error) {
        connection.value = before
        say(result.error)
        await refreshState()
        return
      }
      connection.value = result.data
    })()
    inflight = run
    return run
  }

  /** "Verbinden" */
  function connect() {
    const memberId = id.value
    if (!memberId || connection.value.state !== 'none') return
    return act({ state: 'requested', id: null }, async (a) => {
      const result = await a.connections.request(memberId)
      // A request that went out is the moment to offer push notifications (#18).
      if (result.error === null) usePushStore().noteMoment()
      return result
    })
  }

  /** The first tap on "Angefragt": ask before the request is taken back. */
  async function askWithdraw(): Promise<void> {
    if (connection.value.state !== 'requested') return
    // A request that is still on its way has no id to withdraw by yet.
    await inflight
    if (connection.value.state === 'requested' && connection.value.id) confirmingWithdraw.value = true
  }

  function keepRequest() {
    confirmingWithdraw.value = false
  }

  /** "Zurückziehen", after the question. */
  function withdraw() {
    const { state, id: connectionId } = connection.value
    if (state !== 'requested' || !connectionId) return
    return act({ ...NONE }, (a) => a.connections.withdraw(connectionId))
  }

  /** "Annehmen" / "Ablehnen" on a request she was sent. */
  function respond(accept: boolean) {
    const { state, id: connectionId } = connection.value
    if (state !== 'incoming' || !connectionId) return
    // A decline reads `none` to her; accepting reads `connected` with the same id.
    const next: Connection = accept ? { state: 'connected', id: connectionId } : { ...NONE }
    return act(next, (a) => a.connections.respond(connectionId, accept))
  }

  return {
    id,
    status,
    profile,
    error,
    shared,
    connection,
    connectionReady,
    actionError,
    confirmingWithdraw,
    busy,
    open,
    reset,
    refreshState,
    connect,
    askWithdraw,
    keepRequest,
    withdraw,
    respond,
    dismissError: () => say(null),
  }
})
