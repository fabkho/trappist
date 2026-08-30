import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

type AuthResult = { error: string | null }

/**
 * Signup can succeed without producing a session: when email confirmation is
 * enabled the account exists but stays dormant until the link is clicked. The
 * caller has to render that, otherwise a successful signup looks like nothing
 * happened.
 */
type SignUpResult = AuthResult & { needsConfirmation: boolean }

type SessionValue = {
  session: Session | null
  isLoading: boolean
  signIn: (email: string, password: string) => Promise<AuthResult>
  signUp: (args: { email: string; password: string; name: string; inviteCode: string }) => Promise<SignUpResult>
  resendConfirmation: (email: string) => Promise<AuthResult>
  signOut: () => Promise<void>
  requestPasswordReset: (email: string) => Promise<AuthResult>
}

const SessionContext = createContext<SessionValue | null>(null)

export function useSession() {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession must be used inside <SessionProvider>')
  return value
}

/**
 * German-facing messages for the failures a member can actually hit. The invite
 * codes come back from the signup trigger (supabase/migrations), which raises
 * them as bare identifiers.
 */
function translateAuthError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invite_code_required')) return 'Bitte gib deinen Einladungscode ein.'
  if (m.includes('invite_code_invalid')) return 'Diesen Einladungscode kennen wir nicht.'
  if (m.includes('invite_code_expired')) return 'Dieser Einladungscode ist abgelaufen.'
  if (m.includes('invite_code_exhausted')) return 'Dieser Einladungscode wurde bereits verwendet.'
  if (m.includes('invalid login credentials')) return 'E-Mail oder Passwort stimmt nicht.'
  if (m.includes('email not confirmed')) return 'Bitte bestätige zuerst deine E-Mail-Adresse.'
  if (m.includes('user already registered')) return 'Für diese E-Mail gibt es schon ein Konto.'
  if (m.includes('password should be at least')) return 'Das Passwort braucht mindestens 8 Zeichen.'
  if (m.includes('email rate limit') || m.includes('too many requests')) {
    return 'Zu viele Versuche. Bitte warte einen Moment.'
  }
  // The trigger rolls the signup back, which surfaces as a generic database error.
  if (m.includes('database error saving new user')) return 'Der Einladungscode konnte nicht eingelöst werden.'
  return 'Da ist etwas schiefgegangen. Bitte versuch es noch einmal.'
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    // Restore whatever is in the keychain before the first render decides which
    // half of the app to show.
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setIsLoading(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => sub.subscription.unsubscribe()
  }, [])

  const value = useMemo<SessionValue>(
    () => ({
      session,
      isLoading,

      async signIn(email, password) {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })
        return { error: error ? translateAuthError(error.message) : null }
      },

      async signUp({ email, password, name, inviteCode }) {
        const code = inviteCode.trim()

        // Pre-flight so a wrong code fails fast with a precise message instead
        // of as a rolled-back signup. The trigger still enforces it for real.
        const { data: valid, error: rpcError } = await supabase.rpc('invite_code_valid', {
          p_code: code,
        })
        if (rpcError) return { error: translateAuthError(rpcError.message), needsConfirmation: false }
        if (!valid) return { error: 'Diesen Einladungscode kennen wir nicht.', needsConfirmation: false }

        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { name: name.trim(), invite_code: code } },
        })
        if (error) return { error: translateAuthError(error.message), needsConfirmation: false }

        // Supabase does not fail on a duplicate address -- it returns a user
        // with no identities, so that signup cannot be used to discover who
        // already has an account. For the person typing, that is still "you
        // already have one".
        if (data.user && data.user.identities?.length === 0) {
          return {
            error: 'Für diese E-Mail gibt es schon ein Konto. Melde dich an oder setze dein Passwort zurück.',
            needsConfirmation: false,
          }
        }

        return { error: null, needsConfirmation: data.session === null }
      },

      async resendConfirmation(email) {
        const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() })
        return { error: error ? translateAuthError(error.message) : null }
      },

      async signOut() {
        await supabase.auth.signOut()
      },

      async requestPasswordReset(email) {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim())
        return { error: error ? translateAuthError(error.message) : null }
      },
    }),
    [session, isLoading],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}
