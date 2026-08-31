import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/** The storage supabase-js persists a session into. */
export type SessionStorage = {
  getItem: (key: string) => Promise<string | null> | string | null
  setItem: (key: string, value: string) => Promise<void> | void
  removeItem: (key: string) => Promise<void> | void
}

/**
 * One place for the auth options, so the tests can build a client that behaves
 * like the app's without restating its configuration. The app passes the
 * keychain adapter; the tests pass an in-memory one.
 */
export function createSupabaseClient(
  url: string,
  anonKey: string,
  storage: SessionStorage,
): SupabaseClient {
  return createClient(url, anonKey, {
    auth: {
      storage,
      autoRefreshToken: true,
      persistSession: true,
      // No URL to read a session from in a native app; leaving this on makes
      // supabase-js poke at window.location.
      detectSessionInUrl: false,
    },
  })
}
