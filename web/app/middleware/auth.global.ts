import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'
import { useWizardStore } from '~/stores/wizard'

/** The only screens a signed-out member may see (spec 6). */
const AUTH_ROUTES = ['/sign-in', '/sign-up', '/verify']

/** Open to everyone: Datenschutz, Nutzungsbedingungen, Impressum. */
const PUBLIC_PREFIX = '/rechtliches/'

/** Where an unfinished profile is sent: the wizard resumes itself from there. */
const WIZARD = '/profil/assistent'

/**
 * Everything but the auth screens is behind the code (spec 6), and for a signed
 * in member there is a second step, the profile gate (spec 4.1 U5, #5):
 *
 * - Signing in, and `/`, lead somewhere depending on the profile: unfinished →
 *   the wizard, finished → Karte.
 * - `/karte` and `/inbox` are not redirected for an unfinished profile; they
 *   draw their locked state (`ShellGate`), so she sees what she is missing.
 *   Mein Profil, Einstellungen and the wizard are open to everyone signed in.
 *
 * The profile is loaded once per session here (`ensureLoaded`); the gate reads
 * the store, so when the wizard's `load()` flips `isComplete` the locked
 * screens open without a reload.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  // Dev-only design prototypes (`/prototype/*`, absent from the build) are
  // static and open without a session.
  if (import.meta.dev && to.path.startsWith('/prototype')) return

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
    await profile.ensureLoaded()
    // Wizard answers still waiting on this device (a reload, a killed app)
    // are sent from here on, whichever screen she opens.
    useWizardStore().attach()

    if (!isAuthRoute && to.path !== '/') return
    const unfinished = profile.profile != null && !profile.isComplete
    return navigateTo(unfinished ? WIZARD : '/karte', { replace: true })
  }

  // A code is in the air and the app was relaunched at the start URL: carry on
  // where the mail left off instead of asking for the address again.
  if (!isAuthRoute) return navigateTo(session.pending ? '/verify' : '/sign-in')

  if (to.path === '/verify' && !session.pending) return navigateTo('/sign-in')
  if (to.path === '/sign-up' && !session.signUpEmail) return navigateTo('/sign-in')
})
