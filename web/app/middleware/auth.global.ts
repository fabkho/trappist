import { useSessionStore } from '~/stores/session'

/** The only screens a signed-out member may see (spec 6). */
const AUTH_ROUTES = ['/sign-in', '/sign-up', '/verify']

/**
 * Everything else is behind the code. The profile gate (map and inbox locked
 * until the wizard is finished, spec 4.1 U5) is a separate step and arrives
 * with the wizard (#5).
 */
export default defineNuxtRouteMiddleware((to) => {
  // The design playground only exists in the dev server (see nuxt.config.ts) and
  // has nothing behind it, so it stays reachable signed out.
  if (import.meta.dev && to.path.startsWith('/prototype')) return

  const session = useSessionStore()
  const isAuthRoute = AUTH_ROUTES.includes(to.path)

  if (session.status === 'signedIn') {
    return isAuthRoute ? navigateTo('/') : undefined
  }

  // A code is in the air and the app was relaunched at the start URL: carry on
  // where the mail left off instead of asking for the address again.
  if (!isAuthRoute) return navigateTo(session.pending ? '/verify' : '/sign-in')

  if (to.path === '/verify' && !session.pending) return navigateTo('/sign-in')
  if (to.path === '/sign-up' && !session.signUpEmail) return navigateTo('/sign-in')
})
