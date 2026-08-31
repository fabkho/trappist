import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'

type AuthResult = { error: string | null }

type SessionValue = {
  session: Session | null
  isLoading: boolean
  /** Existing member: send a code, never create an account. */
  requestSignInCode: (email: string) => Promise<AuthResult>
  /** New member: validate the invite, then create the account and send a code. */
  requestSignUpCode: (args: { email: string; name: string; inviteCode: string }) => Promise<AuthResult>
  verifyCode: (email: string, code: string) => Promise<AuthResult>
  signOut: () => Promise<void>
}

const SessionContext = createContext<SessionValue | null>(null)

export function useSession() {
  const value = useContext(SessionContext)
  if (!value) throw new Error('useSession must be used inside <SessionProvider>')
  return value
}

/**
 * German messages for the failures a member can actually hit. The invite ones
 * are raised by the signup trigger (supabase/migrations) and arrive verbatim.
 */
function translateAuthError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invite_code_required')) return 'Bitte gib deinen Einladungscode ein.'
  if (m.includes('invite_code_invalid')) return 'Diesen Einladungscode kennen wir nicht.'
  if (m.includes('invite_code_expired')) return 'Dieser Einladungscode ist abgelaufen.'
  if (m.includes('invite_code_exhausted')) return 'Dieser Einladungscode wurde bereits verwendet.'
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) {
    return 'Zu dieser E-Mail gibt es noch kein Konto. Registriere dich mit deinem Einladungscode.'
  }
  // GoTrue reports a mistyped code and a stale one identically (otp_expired),
  // deliberately, so the endpoint cannot be used to test codes. The wording has
  // to cover both without implying the wrong one.
  if (m.includes('expired') || (m.includes('invalid') && m.includes('token'))) {
    return 'Der Code stimmt nicht oder ist nicht mehr gültig. Fordere einen neuen an.'
  }
  if (m.includes('rate limit') || m.includes('too many requests')) {
    return 'Zu viele Versuche. Bitte warte einen Moment.'
  }
  return 'Da ist etwas schiefgegangen. Bitte versuch es noch einmal.'
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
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

      async requestSignInCode(email) {
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          // Signing in must never quietly create an account: without an invite
          // code the trigger would reject it anyway, but this gives the person
          // a sentence that makes sense instead of a database error.
          options: { shouldCreateUser: false },
        })
        return { error: error ? translateAuthError(error.message) : null }
      },

      async requestSignUpCode({ email, name, inviteCode }) {
        const code = inviteCode.trim()

        // Pre-flight so a wrong code fails against the field that caused it.
        // The trigger still enforces this when the account is created.
        const { data: valid, error: rpcError } = await supabase.rpc('invite_code_valid', {
          p_code: code,
        })
        if (rpcError) return { error: translateAuthError(rpcError.message) }
        if (!valid) return { error: 'Diesen Einladungscode kennen wir nicht.' }

        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: { shouldCreateUser: true, data: { name: name.trim(), invite_code: code } },
        })
        return { error: error ? translateAuthError(error.message) : null }
      },

      async verifyCode(email, code) {
        const { error } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: code.trim(),
          type: 'email',
        })
        return { error: error ? translateAuthError(error.message) : null }
      },

      async signOut() {
        await supabase.auth.signOut()
      },
    }),
    [session, isLoading],
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}
