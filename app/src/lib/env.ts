/**
 * Public Supabase config. Both values are safe to ship — the anon key only ever
 * grants what RLS allows. Set them in app/.env (see app/.env.example).
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY

if (!url || !anonKey) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY. ' +
      'Copy app/.env.example to app/.env and fill it in, then restart the dev server.',
  )
}

export const env = { supabaseUrl: url, supabaseAnonKey: anonKey } as const
