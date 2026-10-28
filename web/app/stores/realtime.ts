import { defineStore } from 'pinia'
import {
  COLD_START_RESYNC_MS,
  subscribeToMember,
  type ChannelStatus,
  type MemberChannel,
  type RealtimeEvent,
} from '~/data/realtime'

/** The events the store hands on: the channel's twelve, and `resync` (read the tables again). */
export type LiveEvents = {
  'message.new': Extract<RealtimeEvent, { type: 'message.new' }>
  'message.read': Extract<RealtimeEvent, { type: 'message.read' }>
  'message.reaction': Extract<RealtimeEvent, { type: 'message.reaction' }>
  'inbox.changed': Extract<RealtimeEvent, { type: 'inbox.changed' }>
  'group.changed': Extract<RealtimeEvent, { type: 'group.changed' }>
  'group.invitation': Extract<RealtimeEvent, { type: 'group.invitation' }>
  'chapter.message.new': Extract<RealtimeEvent, { type: 'chapter.message.new' }>
  'chapter.message.read': Extract<RealtimeEvent, { type: 'chapter.message.read' }>
  'chapter.message.reaction': Extract<RealtimeEvent, { type: 'chapter.message.reaction' }>
  'buddy_read.changed': Extract<RealtimeEvent, { type: 'buddy_read.changed' }>
  'message.hidden': Extract<RealtimeEvent, { type: 'message.hidden' }>
  'feed.new': Extract<RealtimeEvent, { type: 'feed.new' }>
  'feed.comment': Extract<RealtimeEvent, { type: 'feed.comment' }>
  /**
   * Something may have been missed (the channel dropped and is back, the app
   * was in the background, the device came back online, the cold start of
   * `data/realtime.ts`): reload what is on screen from the tables.
   */
  resync: { type: 'resync' }
}
export type LiveEventType = keyof LiveEvents
export type LiveHandler<K extends LiveEventType> = (event: LiveEvents[K]) => void

/** `idle`: nobody signed in (or not started yet); otherwise the channel's own status. */
export type LiveStatus = 'idle' | ChannelStatus

/**
 * The member's one live channel per session (`member:<her id>`, #15, #16): the
 * inbox, the tab dot and an open chat all listen here, nobody subscribes on
 * their own. Started by `plugins/realtime.client.ts` whenever somebody is
 * signed in (app start, sign-in), stopped on sign-out (`stores/session.ts`).
 *
 * Consumers subscribe to typed events and get a function that unsubscribes:
 *
 * ```ts
 * const off = useRealtimeStore().on('message.new', ({ message }) => …)
 * ```
 *
 * The device going offline, coming back, or the app returning from the
 * background: supabase-js rejoins a dropped channel by itself, but an iOS PWA
 * that was suspended may sit on a dead socket that still says `live`. So on
 * `online` and on becoming visible again a channel that is not live is
 * replaced by a fresh one, and `resync` is sent either way: the tables are the
 * source of truth for whatever was missed.
 */
export const useRealtimeStore = defineStore('realtime', () => {
  const status = ref<LiveStatus>('idle')
  /** Whose channel this is. */
  const memberId = ref<string | null>(null)
  /** The device's own word on the network (`navigator.onLine` and its events). */
  const online = ref(import.meta.client ? navigator.onLine : true)

  let channel: MemberChannel | null = null
  /** A newer start or stop makes an older channel's callbacks stale. */
  let generation = 0
  const handlers = new Map<LiveEventType, Set<(event: never) => void>>()

  function emit(event: LiveEvents[LiveEventType]) {
    for (const handler of handlers.get(event.type) ?? []) {
      try {
        ;(handler as (event: LiveEvents[LiveEventType]) => void)(event)
      } catch (error) {
        // One listener failing must not keep the event from the others.
        console.error(error)
      }
    }
  }

  /** Listen to one kind of event; returns the function that stops listening. */
  function on<K extends LiveEventType>(type: K, handler: LiveHandler<K>): () => void {
    let set = handlers.get(type)
    if (!set) handlers.set(type, (set = new Set()))
    set.add(handler as (event: never) => void)
    return () => set.delete(handler as (event: never) => void)
  }

  function open(id: string) {
    const client = useBackend()
    if (!client) return
    const mine = ++generation
    memberId.value = id
    status.value = 'connecting'
    channel = subscribeToMember(client, id, {
      onEvent: (event) => {
        if (mine === generation) emit(event)
      },
      onStatus: (next) => {
        if (mine === generation) status.value = next
      },
      onResync: (reason) => {
        if (mine !== generation) return
        // A channel the app replaced on a return to the foreground was read for right away (`revive`); its cold
        // start would read everything a second time three seconds later (r10: the database's load).
        if (reason === 'coldStart' && Date.now() - revivedAt < COLD_START_RESYNC_MS + 2_000) return
        emit({ type: 'resync' })
      },
    })
    return channel
  }

  /**
   * Leaves the current channel and resolves once it is gone: supabase-js hands
   * back the same channel for the same topic while the old one is still
   * there, so a new join has to wait for the leave.
   */
  function close(): Promise<void> {
    generation++
    const current = channel
    channel = null
    return current ? current.unsubscribe().catch(() => {}) : Promise.resolve()
  }

  /** Joins `id`'s channel (harmless when it is already hers and alive). */
  async function start(id: string) {
    listen()
    if (memberId.value === id && channel && status.value !== 'refused' && status.value !== 'closed') return
    memberId.value = id
    const mine = generation + 1
    await close()
    // Signed out or somebody else in the meantime.
    if (generation !== mine || memberId.value !== id) return
    open(id)
  }

  /** Leaves the channel: sign-out, or somebody else signing in. */
  async function stop() {
    memberId.value = null
    status.value = 'idle'
    await close()
  }

  /**
   * Back online, or back from the background: a channel that is not live is
   * replaced, and once it is live everybody reads what they may have missed.
   * `online` and `visibilitychange` often come together: one revival at a time.
   */
  let reviving = false
  /** When `revive` last read for a fresh channel: that channel's cold-start resync is then not needed. */
  let revivedAt = 0
  async function revive() {
    const id = memberId.value
    if (!id || reviving) return
    if (status.value === 'live') {
      emit({ type: 'resync' })
      return
    }
    reviving = true
    try {
      const mine = generation + 1
      await close()
      if (generation !== mine || memberId.value !== id) return
      const fresh = open(id)
      if (fresh && (await fresh.ready) && channel === fresh) {
        revivedAt = Date.now()
        emit({ type: 'resync' })
      }
    } finally {
      reviving = false
    }
  }

  let listening = false
  let hiddenAt: number | null = null
  function listen() {
    if (listening || !import.meta.client) return
    listening = true
    window.addEventListener('online', () => {
      online.value = true
      void revive()
    })
    window.addEventListener('offline', () => (online.value = false))
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
        return
      }
      // A glance away (a notification pulled down) changes nothing worth a reload.
      const away = hiddenAt === null ? 0 : Date.now() - hiddenAt
      hiddenAt = null
      if (away > 2_000 || status.value !== 'live') void revive()
    })
  }

  return { status, memberId, online, on, start, stop }
})
