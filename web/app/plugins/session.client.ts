import { useSessionStore } from '~/stores/session'

/**
 * Restores the session before the first route resolves, so a member who is
 * already signed in never sees the sign-in screen flash past, and keeps the
 * store in step with Supabase afterwards — a token that expires or a sign-out
 * in another tab ends up on the sign-in screen either way.
 */
export default defineNuxtPlugin(async (nuxtApp) => {
  const session = useSessionStore()
  await session.restore()

  useBackend()?.auth.onAuthStateChange((event, next) => {
    session.adopt(next?.user ?? null)
    if (event === 'SIGNED_OUT') {
      nuxtApp.runWithContext(() => navigateTo('/sign-in'))
    }
  })
})
