import type { SupabaseClient } from '@supabase/supabase-js'
import { failed, loaded, type Loaded } from './result'
import { translateProfileError } from './profile'

// -------------------------------------------------------------------- types

/**
 * Where the signed-in member stands with another member (spec 4.4), as the
 * database tells it to her (`connection_state()`):
 *
 * - `none` — nothing between them: "Verbinden".
 * - `requested` — she asked, no answer yet: "Angefragt" (tap to withdraw).
 * - `incoming` — the other one asked her: "Annehmen" / "Ablehnen".
 * - `connected` — accepted: "Nachricht" (M3's conversations hang off this).
 *
 * There is no `declined`: a decline is never shown. The member who asked keeps
 * seeing `requested`; the member who declined sees `none` and may ask herself.
 */
export const CONNECTION_STATES = ['none', 'requested', 'incoming', 'connected'] as const
export type ConnectionState = (typeof CONNECTION_STATES)[number]

/**
 * A state and the id to act on it with: withdraw (`requested`), answer
 * (`incoming`), later the conversation (`connected`). Null for `none`.
 */
export type Connection = { state: ConnectionState; id: string | null }

/**
 * The most requests one member may send in 24 hours (spec 7). The database counts. An admin and
 * the host have no limit: `connection_rate_limited` never arrives for them.
 */
export const CONNECTION_REQUESTS_PER_DAY = 20

// ------------------------------------------------------------- German errors

/**
 * Every refusal the connection functions raise, keyed by the database's
 * exception message. Anything else (no connection, an expired session) is the
 * profile layer's sentence, so a member reads the same words everywhere.
 */
const RULES: Array<{ match: string; sentence: string }> = [
  { match: 'connection_self', sentence: 'Mit dir selbst kannst du dich nicht verbinden.' },
  {
    match: 'connection_profile_incomplete',
    sentence: 'Verbinden kannst du dich, sobald dein Profil vollständig ist.',
  },
  { match: 'connection_member_unavailable', sentence: 'Dieses Mitglied ist gerade nicht zu erreichen.' },
  {
    // An admin who hid her profile: her request would come from nobody anyone can open.
    match: 'connection_requester_hidden',
    sentence: 'Du bist für Mitglieder ausgeblendet. Mach dich in den Einstellungen sichtbar, um jemanden anzufragen.',
  },
  { match: 'connection_already_requested', sentence: 'Deine Anfrage ist schon unterwegs.' },
  { match: 'connection_already_connected', sentence: 'Ihr seid schon verbunden.' },
  {
    match: 'connection_incoming_pending',
    sentence: 'Sie hat dich schon angefragt. Du kannst ihre Anfrage annehmen.',
  },
  {
    match: 'connection_rate_limited',
    sentence:
      'Du hast in den letzten 24 Stunden schon 20 Anfragen geschickt. Bitte versuch es später noch einmal.',
  },
  { match: 'connection_not_found', sentence: 'Diese Anfrage gibt es nicht mehr.' },
  { match: 'connection_not_pending', sentence: 'Diese Anfrage ist schon beantwortet.' },
  { match: 'connection_answer_required', sentence: 'Bitte nimm die Anfrage an oder lehne sie ab.' },
]

/** German sentence for a refusal from the connection functions. */
export function translateConnectionError(message: string): string {
  const m = message.toLowerCase()
  return RULES.find((r) => m.includes(r.match))?.sentence ?? translateProfileError(message)
}

// ----------------------------------------------------------------- the calls

const none = (): Connection => ({ state: 'none', id: null })

/**
 * Connect requests from the profile sheet (spec 4.4, #14). Framework-free like
 * `createProfile`. Every rule (who may ask whom, twenty a day, who may answer,
 * that a decline stays hidden) is the database's; this sends, reads back the
 * new state and turns refusals into German. Every call resolves to the state
 * the button should show next, or a sentence; after a refusal about the pair
 * (already asked, asked by her, already connected) ask `state()` again.
 */
export function createConnections(client: SupabaseClient) {
  return {
    /** Where she stands with `memberId`. Always one state; `none` for anybody unknown. */
    async state(memberId: string): Promise<Loaded<Connection>> {
      const { data, error } = await client
        .rpc('connection_state', { p_other: memberId })
        .single<{ state: ConnectionState; connection_id: string | null }>()
      if (error || !data) return failed(translateConnectionError(error?.message ?? ''))
      return loaded({ state: data.state, id: data.connection_id })
    },

    /** "Verbinden": asks `memberId`. Resolves to `requested` with the new id. */
    async request(memberId: string): Promise<Loaded<Connection>> {
      const { data, error } = await client.rpc('request_connection', { p_addressee: memberId })
      if (error) return failed(translateConnectionError(error.message))
      return loaded({ state: 'requested', id: data as string })
    },

    /**
     * "Annehmen" / "Ablehnen" a request she received. Accepting resolves to
     * `connected` (same id); declining to `none`.
     */
    async respond(connectionId: string, accept: boolean): Promise<Loaded<Connection>> {
      const { data, error } = await client.rpc('respond_connection', {
        p_id: connectionId,
        p_accept: accept,
      })
      if (error) return failed(translateConnectionError(error.message))
      return loaded(data === 'connected' ? { state: 'connected', id: connectionId } : none())
    },

    /** Takes back a request she sent ("Angefragt" → confirm). Resolves to `none`. */
    async withdraw(connectionId: string): Promise<Loaded<Connection>> {
      const { error } = await client.rpc('withdraw_connection', { p_id: connectionId })
      if (error) return failed(translateConnectionError(error.message))
      return loaded(none())
    },
  }
}

export type Connections = ReturnType<typeof createConnections>
