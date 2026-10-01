import type { SupabaseClient } from '@supabase/supabase-js'

export type AuthResult = { error: string | null }

/**
 * German messages for the failures a member can actually hit. The invite ones
 * are raised by the signup trigger (supabase/migrations) and arrive verbatim.
 */
export function translateAuthError(message: string): string {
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
  // The last one is GoTrue's wording for "you asked for another mail too soon"
  // (over_email_send_rate_limit), which the resend button on the verify screen
  // walks into every time it is tapped twice.
  if (
    m.includes('rate limit') ||
    m.includes('too many requests') ||
    m.includes('for security purposes')
  ) {
    return 'Zu viele Versuche. Bitte warte einen Moment.'
  }
  return 'Da ist etwas schiefgegangen. Bitte versuch es noch einmal.'
}

/**
 * The four things the app asks of Supabase Auth, with the German wording and
 * the invite pre-flight that belong to them.
 *
 * Kept apart from the React context so the rules can be exercised against a
 * real local stack (app/tests) without rendering anything: the provider owns
 * session state, this owns the calls.
 */
export function createAuth(client: SupabaseClient) {
  return {
    /** Existing member: send a code, never create an account. */
    async requestSignInCode(email: string): Promise<AuthResult> {
      const { error } = await client.auth.signInWithOtp({
        email: email.trim(),
        // Signing in must never quietly create an account: without an invite
        // code the trigger would reject it anyway, but this gives the person
        // a sentence that makes sense instead of a database error.
        options: { shouldCreateUser: false },
      })
      return { error: error ? translateAuthError(error.message) : null }
    },

    /** New member: validate the invite, then create the account and send a code. */
    async requestSignUpCode({
      email,
      name,
      inviteCode,
    }: {
      email: string
      name: string
      inviteCode: string
    }): Promise<AuthResult> {
      const code = inviteCode.trim()

      // Pre-flight so a wrong code fails against the field that caused it.
      // The trigger still enforces this when the account is created.
      const { data: valid, error: rpcError } = await client.rpc('invite_code_valid', {
        p_code: code,
      })
      if (rpcError) return { error: translateAuthError(rpcError.message) }
      if (!valid) return { error: 'Diesen Einladungscode kennen wir nicht.' }

      const { error } = await client.auth.signInWithOtp({
        email: email.trim(),
        options: { shouldCreateUser: true, data: { name: name.trim(), invite_code: code } },
      })
      return { error: error ? translateAuthError(error.message) : null }
    },

    async verifyCode(email: string, code: string): Promise<AuthResult> {
      const { error } = await client.auth.verifyOtp({
        email: email.trim(),
        token: code.trim(),
        type: 'email',
      })
      return { error: error ? translateAuthError(error.message) : null }
    },

    async signOut(): Promise<void> {
      await client.auth.signOut()
    },
  }
}

export type Auth = ReturnType<typeof createAuth>
