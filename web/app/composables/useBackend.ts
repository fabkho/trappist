import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseClient } from '@/data/createSupabaseClient'

let client: SupabaseClient | null = null

/**
 * The one Supabase client. Repositories and stores take it from here; pages
 * and components never call it directly. Null when the config is incomplete,
 * which the root page reports.
 */
export function useBackend(): SupabaseClient | null {
  if (client) return client
  const parsed = parseAppConfig(useRuntimeConfig().public)
  if (!parsed.ok) return null
  client = createSupabaseClient(parsed.config.supabaseUrl, parsed.config.supabaseAnonKey)
  return client
}
