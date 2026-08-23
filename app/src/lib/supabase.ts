import 'react-native-url-polyfill/auto'
import { AppState } from 'react-native'
import { createClient } from '@supabase/supabase-js'
import { env } from './env'
import { secureStorage } from './secureStorage'

export const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey, {
  auth: {
    storage: secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    // No URL to read a session from in a native app; leaving this on makes
    // supabase-js poke at window.location.
    detectSessionInUrl: false,
  },
})

/**
 * Refresh only while the app is in front. Left running in the background the
 * timer fires against a suspended socket and burns the refresh token.
 */
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh()
  else supabase.auth.stopAutoRefresh()
})
