import 'react-native-url-polyfill/auto'
import { AppState } from 'react-native'
import { env } from './env'
import { createSupabaseClient } from './createSupabaseClient'
import { secureStorage } from './secureStorage'

export const supabase = createSupabaseClient(env.supabaseUrl, env.supabaseAnonKey, secureStorage)

/**
 * Refresh only while the app is in front. Left running in the background the
 * timer fires against a suspended socket and burns the refresh token.
 */
AppState.addEventListener('change', (state) => {
  if (state === 'active') supabase.auth.startAutoRefresh()
  else supabase.auth.stopAutoRefresh()
})
