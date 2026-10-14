import { ACCOUNT_BANNED } from '~/data/auth'
import { FEED_ENABLED } from '~/data/flags'
import { useOptionsStore } from '~/stores/options'
import { useOrgaStore } from '~/stores/orga'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'
import { useWizardStore } from '~/stores/wizard'

/** The only screens a signed-out member may see (spec 6). */
const AUTH_ROUTES = ['/sign-in', '/sign-up', '/verify']

/** Open to everyone: Datenschutz, Nutzungsbedingungen, Impressum. */
const PUBLIC_PREFIX = '/rechtliches/'

/** Where an unfinished profile is sent: the wizard resumes itself from there. */
const WIZARD = '/profil/assistent'

/** The Orga tab (spec 4.6): admins only. */
const isOrgaRoute = (path: string) => path === '/orga' || path.startsWith('/orga/')

/**
 * Everything but the auth screens is behind the code (spec 6), and for a signed
 * in member there is a second step, the profile gate (spec 4.1 U5, #5):
 *
 * - Signing in, and `/`, lead somewhere depending on the profile: unfinished →
 *   the wizard, finished → Karte.
 * - `/karte` and `/friends` are not redirected for an unfinished profile; they
 *   draw their locked state (`ShellGate`), so she sees what she is missing.
 *   Mein Profil, Einstellungen and the wizard are open to everyone signed in.
 *
 * The profile is loaded once per session here (`ensureLoaded`); the gate reads
 * the store, so when the wizard's `load()` flips `isComplete` the locked
 * screens open without a reload.
 *
 * The Orga tab (spec 4.6, #23): her role (`my_role()`) is read once per session
 * next to the profile. `/orga/**` is for admins only — anyone else lands on
 * Karte (the database refuses them anyway) — and never behind the profile gate:
 * an admin without a profile (the owner's own account) works there, and her way
 * in (`/`, signing in) is the Orga tab instead of the wizard.
 *
 * A banned member (#25): her old token is refused on every request, the
 * profile with it. She is signed out here, and the sign-in screen says why.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  // The Feed is switched off until its full release (data/flags.ts).
  if (!FEED_ENABLED && (to.path === '/feed' || to.path.startsWith('/feed/'))) {
    return navigateTo('/karte', { replace: true })
  }
  // `/sign-in/?code=X` (a host that adds a trailing slash) is `/sign-in?code=X`: drop the slash
  // and keep the query, so an invite link's code is never lost on the way to the gate below.
  if (to.path.length > 1 && to.path.endsWith('/')) {
    return navigateTo({ path: to.path.replace(/\/+$/, ''), query: to.query, hash: to.hash }, { replace: true })
  }

  // The legal pages (#22) are for everyone, signed in or not: the privacy policy
  // is read before there is an account. They need nothing loaded (and open offline).
  if (to.path.startsWith(PUBLIC_PREFIX)) return

  const session = useSessionStore()
  const isAuthRoute = AUTH_ROUTES.includes(to.path)

  if (session.status === 'signedIn') {
    // Every way in lands here first, a relaunch at /karte included, so the gate
    // always has a profile to read. One that cannot be loaded is no reason to
    // lock her out: Karte shows the error with a retry.
    const profile = useProfileStore()
    const orga = useOrgaStore()
    // The genres, drinks and hobbies (the Orga's lists) with their labels: at once from the
    // device when it has them, read fresh behind; the first time, waited for with the profile.
    await Promise.all([profile.ensureLoaded(), orga.ensureRole(), useOptionsStore().ensureLoaded()])

    if (profile.error === ACCOUNT_BANNED) {
      await session.signOut()
      session.error = ACCOUNT_BANNED
      return navigateTo('/sign-in', { replace: true })
    }

    // Wizard answers still waiting on this device (a reload, a killed app)
    // are sent from here on, whichever screen she opens.
    useWizardStore().attach()

    if (isOrgaRoute(to.path)) {
      if (!orga.isAdmin) return navigateTo('/karte', { replace: true })
      return
    }

    if (!isAuthRoute && to.path !== '/') return
    const unfinished = profile.profile != null && !profile.isComplete
    if (unfinished && orga.isAdmin) return navigateTo('/orga', { replace: true })
    return navigateTo(unfinished ? WIZARD : '/karte', { replace: true })
  }

  // A code is in the air and the app was relaunched at the start URL: carry on
  // where the mail left off instead of asking for the address again.
  if (!isAuthRoute) return navigateTo(session.pending ? '/verify' : '/sign-in')

  if (to.path === '/verify' && !session.pending) return navigateTo('/sign-in')
  if (to.path === '/sign-up' && !session.signUpEmail) return navigateTo('/sign-in')
})
