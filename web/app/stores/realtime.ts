import { defineStore } from 'pinia'
import { createLiveConnection, type LiveStatus } from '#layers/chat/app/utils/liveChannel'
import { subscribeToMember, type RealtimeEvent } from '~/data/realtime'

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

export type { LiveStatus }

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

  /** The mechanics (join, generation guard, revival) are the chat layer's; this wires them to the browser and to the refs. */
  const connection = createLiveConnection<RealtimeEvent>({
    open: (id, handlers) => {
      const client = useBackend()
      return client ? subscribeToMember(client, id, handlers) : null
    },
    now: () => Date.now(),
    env: {
      isOnline: () => (import.meta.client ? navigator.onLine : true),
      listen: (events) => {
        if (!import.meta.client) return
        window.addEventListener('online', events.online)
        window.addEventListener('offline', events.offline)
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') events.hidden()
          else events.visible()
        })
      },
    },
    onChange: (next) => {
      status.value = next.status
      memberId.value = next.memberId
      online.value = next.online
    },
  })

  /** Listen to one kind of event; returns the function that stops listening. */
  function on<K extends LiveEventType>(type: K, handler: LiveHandler<K>): () => void {
    return connection.on(type, handler as (event: LiveEvents[LiveEventType]) => void)
  }

  /** Joins `id`'s channel (harmless when it is already hers and alive). */
  const start = (id: string) => connection.start(id)

  /** Leaves the channel: sign-out, or somebody else signing in. */
  const stop = () => connection.stop()

  return { status, memberId, online, on, start, stop }
})
