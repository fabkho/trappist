import type { SupabaseClient } from '@supabase/supabase-js'
import { done, failed, loaded, refusedWith, type Done, type Loaded } from './result'
import { berlinDay, translateProfileError } from './profile'

// -------------------------------------------------------------------- types

/**
 * Everything the database holds about her (#21), as `export_my_data()` returns
 * it: format `trappist-export-1`. Timestamps are ISO strings. Other members
 * appear only by id and name (connections, conversations, blocks); a number
 * another member shared with her is left out (`body: null`), reports are not
 * part of it, and a request of hers that was declined reads `requested`.
 */
export type DataExport = {
  format: 'trappist-export-1'
  exported_at: string
  account: {
    id: string
    email: string
    role: 'member' | 'admin'
    /** She is the host (Gastgeberin). */
    is_host: boolean
    /** An admin who hid her profile from members (Einstellungen, "Für Mitglieder sichtbar" off). */
    hidden: boolean
    /** „In Vorschlägen erscheinen“ (Einstellungen): false = she is in nobody's suggestions. */
    in_suggestions: boolean
    created_at: string
    terms_accepted_at: string
    invite: { code: string; label: string | null } | null
  }
  profile: {
    name: string | null
    /** Her own date of birth, ISO `YYYY-MM-DD`. */
    birth_date: string | null
    city: string | null
    lat: number | null
    lng: number | null
    genres: string[]
    genre_other: string | null
    bio: string | null
    avatar_path: string | null
    wizard_step: string | null
    completed_at: string | null
    created_at: string
    updated_at: string
  }
  books: Array<{
    kind: 'top' | 'hate'
    position: number
    title: string
    author: string | null
    created_at: string
    updated_at: string
  }>
  weekends: Array<{ title: string; starts_on: string; ends_on: string; location: string | null }>
  connections: Array<{
    member_id: string
    member_name: string | null
    state: 'requested' | 'incoming' | 'connected' | 'declined'
    requested_by_me: boolean
    created_at: string
    responded_at: string | null
  }>
  conversations: Array<{
    conversation_id: string
    /** Null when the other member deleted her account. */
    member_id: string | null
    member_name: string | null
    created_at: string
    messages: Array<{
      from_me: boolean
      kind: 'text' | 'phone_share' | 'system'
      /** Null for a number another member shared with her. */
      body: string | null
      created_at: string
      read_at: string | null
    }>
  }>
  phone: string | null
  blocks: Array<{ member_id: string; member_name: string | null; created_at: string }>
  notification_prefs: { requests: boolean; messages: boolean; accepts: boolean; updated_at: string | null }
  /** The devices she gets push notifications on (#18): when added, last confirmed, which browser. Never the address or keys. */
  push_devices: Array<{ created_at: string; last_used_at: string; user_agent: string | null }>
}

/** The export, ready to offer as a download: the document, its text and a file name. */
export type ExportFile = {
  data: DataExport
  /** Pretty-printed JSON, what goes into the file. */
  json: string
  /** `bookretreats-daten-YYYY-MM-DD.json`, the day in Germany. */
  filename: string
  mimeType: 'application/json'
}

// ------------------------------------------------------------- German errors

const RULES: Array<{ match: string; sentence: string }> = [
  {
    match: 'account_last_admin',
    sentence:
      'Du bist die einzige Organisatorin. Mach zuerst eine andere zur Admin, dann kannst du dein Konto löschen.',
  },
  // Only an admin may hide her profile; the switch is shown to admins only.
  { match: 'admin_only', sentence: 'Ausblenden kann sich nur die Orga.' },
  {
    match: 'host_cannot_hide',
    sentence: 'Als Gastgeberin bleibst du für alle sichtbar: Mitglieder müssen dich erreichen können.',
  },
]

/** German sentence for a refusal from the account functions. */
export function translateAccountError(message: string): string {
  const m = message.toLowerCase()
  return RULES.find((r) => m.includes(r.match))?.sentence ?? translateProfileError(message)
}

/** The keys `translateAccountError` knows, for tests and parity docs. */
export const ACCOUNT_ERROR_KEYS = RULES.map((r) => r.match)

// ----------------------------------------------------------------- helpers

/** The export's file name for a day: `bookretreats-daten-2026-12-01.json`, the date in Germany. */
export function exportFilename(at: Date = new Date()): string {
  const day = berlinDay(at)
  return `bookretreats-daten-${day}.json`
}

// ----------------------------------------------------------------- the calls

/**
 * Her account itself (spec 4.5, #21): deleting it, exporting her data and, for
 * an admin, hiding her profile from members.
 * Framework-free like `createProfile`; the database holds every rule.
 */
export function createAccount(client: SupabaseClient) {
  return {
    /**
     * Deletes her account for good, then signs this device out.
     *
     * 1. Her photo goes first, through the Storage API (the database may not
     *    delete storage objects itself; a row deleted in SQL would leave the
     *    file behind): everything in her `avatars/{id}/` folder, and her
     *    pictures in the chats (`my_chat_media()`: her photos and the GIFs
     *    stored for her in `chat-media`), and the photos of her Feed posts
     *    (`my_feed_media()`, bucket `feed-media`; her posts go with her, so
     *    their photos would only wait for the sweep). Her media messages stay
     *    for the other member as "Foto entfernt" / "GIF entfernt".
     * 2. `delete_my_account()`: her auth user and everything that hangs off it.
     *    Her messages stay for the members she wrote to, anonymised.
     * 3. A local sign-out: the session died with the user on the server.
     *
     * Refused only for the last admin (and when offline); then nothing is
     * deleted except the photo, and the profile no longer points at it.
     * On success supabase-js reports `SIGNED_OUT` like after "Abmelden".
     */
    async deleteAccount(): Promise<Done> {
      const { data: auth, error: userError } = await client.auth.getUser()
      if (!auth.user) {
        // No session on this device reads as signed out; anything else (offline) as itself.
        const signedOut = !userError || /session missing/i.test(userError.message)
        return refusedWith(translateAccountError(signedOut ? 'not_signed_in' : userError.message))
      }
      const id = auth.user.id

      const avatars = client.storage.from('avatars')
      const { data: objects, error: listError } = await avatars.list(id)
      if (listError) return refusedWith(translateAccountError(listError.message))
      const paths = (objects ?? []).map((o) => `${id}/${o.name}`)
      // An empty list (no photo ever) is nothing to remove: Storage refuses a delete without a name.
      const { error: removeError } = paths.length ? await avatars.remove(paths) : { error: null }
      if (removeError) return refusedWith(translateAccountError(removeError.message))

      const { data: media, error: mediaError } = await client.rpc('my_chat_media')
      if (mediaError) return refusedWith(translateAccountError(mediaError.message))
      const mediaPaths = (media as string[] | null) ?? []
      for (let i = 0; i < mediaPaths.length; i += 100) {
        const { error: chatError } = await client.storage.from('chat-media').remove(mediaPaths.slice(i, i + 100))
        if (chatError) return refusedWith(translateAccountError(chatError.message))
      }

      const { data: feedMedia, error: feedMediaError } = await client.rpc('my_feed_media')
      if (feedMediaError) return refusedWith(translateAccountError(feedMediaError.message))
      const feedPaths = (feedMedia as string[] | null) ?? []
      for (let i = 0; i < feedPaths.length; i += 100) {
        const { error: feedError } = await client.storage.from('feed-media').remove(feedPaths.slice(i, i + 100))
        if (feedError) return refusedWith(translateAccountError(feedError.message))
      }

      const { error } = await client.rpc('delete_my_account')
      if (error) {
        // The photo is gone; the profile must not keep pointing at it.
        await client.from('profiles').update({ avatar_path: null }).eq('id', id)
        return refusedWith(translateAccountError(error.message))
      }

      await client.auth.signOut({ scope: 'local' })
      return done()
    },

    /**
     * Whether she hid her profile from members (an admin only; always false
     * for everyone else). Read from her own account row.
     */
    async getHidden(): Promise<Loaded<boolean>> {
      const { data: auth } = await client.auth.getSession()
      const id = auth.session?.user.id
      if (!id) return failed(translateAccountError('not_signed_in'))
      const { data, error } = await client
        .from('accounts')
        .select('hidden')
        .eq('id', id)
        .maybeSingle<{ hidden: boolean }>()
      if (error) return failed(translateAccountError(error.message))
      return loaded(data?.hidden === true)
    },

    /**
     * Hides her profile from members (`true`) or shows it again (`false`),
     * for an admin only (Einstellungen, "Für Mitglieder sichtbar"). Hidden,
     * she is off the map, her sheet does not open and nobody can ask her to
     * connect; her conversations stay. Resolves to the flag as stored.
     */
    async setHidden(hidden: boolean): Promise<Loaded<boolean>> {
      const { data, error } = await client.rpc('set_profile_hidden', { p_hidden: hidden })
      if (error || typeof data !== 'boolean') return failed(translateAccountError(error?.message ?? ''))
      return loaded(data)
    },

    /**
     * Everything the database holds about her as one JSON document, ready to
     * download ("Meine Daten exportieren"). There is no mail yet, so the app
     * hands her the file: `new Blob([file.json], { type: file.mimeType })`
     * under `file.filename`.
     */
    async exportData(): Promise<Loaded<ExportFile>> {
      const { data, error } = await client.rpc('export_my_data')
      if (error || !data) return failed(translateAccountError(error?.message ?? ''))
      const document = data as DataExport
      return loaded({
        data: document,
        json: JSON.stringify(document, null, 2),
        filename: exportFilename(new Date(document.exported_at)),
        mimeType: 'application/json',
      })
    },
  }
}

export type Account = ReturnType<typeof createAccount>
