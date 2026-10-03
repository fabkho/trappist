import type { SupabaseClient } from '@supabase/supabase-js'
import { failed, loaded, type Loaded } from './result'
import { translateProfileError } from './profile'

// -------------------------------------------------------------------- types

/** The three switches (#21), read by Web Push (#18) before it sends anything. */
export const NOTIFICATION_KINDS = ['requests', 'messages', 'accepts'] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

/** What each switch is called in the settings, in this order. */
export const NOTIFICATION_LABELS: Record<NotificationKind, string> = {
  requests: 'Neue Anfragen',
  messages: 'Neue Nachrichten',
  accepts: 'Angenommene Anfragen',
}

/**
 * Her notification settings: each kind on (`true`) unless she turned it off.
 * `updatedAt` is null while she has never changed anything.
 */
export type NotificationPrefs = Record<NotificationKind, boolean> & { updatedAt: string | null }

type PrefsRow = { requests: boolean; messages: boolean; accepts: boolean; updated_at: string | null }

const toPrefs = (r: PrefsRow): NotificationPrefs => ({
  requests: r.requests,
  messages: r.messages,
  accepts: r.accepts,
  updatedAt: r.updated_at,
})

// ----------------------------------------------------------------- the calls

/**
 * The notification toggles in the settings (spec 4.5, #21). Framework-free
 * like `createProfile`. Private to her: nobody else reads them, not even an
 * admin. A toggle sends only its own switch, so two devices changing different
 * switches never undo each other.
 */
export function createNotificationPrefs(client: SupabaseClient) {
  return {
    /** Her settings; all on for a member who never changed them. */
    async get(): Promise<Loaded<NotificationPrefs>> {
      const { data, error } = await client.rpc('get_notification_prefs').single<PrefsRow>()
      if (error || !data) return failed(translateProfileError(error?.message ?? ''))
      return loaded(toPrefs(data))
    },

    /** Changes the switches given (the others stay); resolves to all of them as they are now. */
    async set(changes: Partial<Record<NotificationKind, boolean>>): Promise<Loaded<NotificationPrefs>> {
      const { data, error } = await client
        .rpc('set_notification_prefs', {
          p_requests: changes.requests ?? null,
          p_messages: changes.messages ?? null,
          p_accepts: changes.accepts ?? null,
        })
        .single<PrefsRow>()
      if (error || !data) return failed(translateProfileError(error?.message ?? ''))
      return loaded(toPrefs(data))
    },
  }
}

export type NotificationPrefsRepository = ReturnType<typeof createNotificationPrefs>
