import type { SupabaseClient } from '@supabase/supabase-js'

export type AuthResult = { error: string | null }

/**
 * What asking for a code can come back as. An address nobody has an account
 * for is not a failure — it is the branch into signup (spec 4.1 U1), so it
 * carries no error sentence.
 */
export type CodeRequest =
  | { kind: 'sent' }
  | { kind: 'unknownEmail' }
  | { kind: 'error'; message: string }

// Only the privacy policy for now; Trappist's own terms of use arrive with its
// legal pages (#22) and join the checkbox then.
const TERMS_REQUIRED = 'Bitte stimm der Datenschutzerklärung zu.'

// A banned account (spec 4.6): GoTrue refuses the code and every refresh, the
// database every request she still makes with an old token.
export const ACCOUNT_BANNED = 'Dein Konto ist gesperrt. Wende dich bitte an die Organisatorin.'

// What the signup gate (supabase/migrations) refusing at verify time reads like
// to the member. The code was live when she asked for it and is not any more:
// the invite is consumed when the address is proved, so somebody else can have
// taken the last slot while the mail sat unread, or it can have expired.
const INVITE_GONE_AT_VERIFY =
  'Dieser Einladungscode ist inzwischen nicht mehr gültig. Frag die Organisatorin nach einem neuen.'

/**
 * German messages for the failures a member can actually hit. The invite and
 * terms ones are raised by the signup gate and reach us through PostgREST
 * verbatim.
 */
export function translateAuthError(message: string): string {
  const m = message.toLowerCase()
  if (m.includes('invite_code_required')) return 'Bitte gib deinen Einladungscode ein.'
  if (m.includes('invite_code_invalid')) return 'Diesen Einladungscode kennen wir nicht.'
  if (m.includes('invite_code_expired')) return 'Dieser Einladungscode ist abgelaufen.'
  if (m.includes('invite_code_exhausted')) return 'Dieser Einladungscode wurde bereits verwendet.'
  // Withdrawn by the organizer: refused like an expired one.
  if (m.includes('invite_code_revoked')) return 'Dieser Einladungscode gilt nicht mehr.'
  // A banned account (GoTrue's user_banned: "User is banned", "Invalid Refresh
  // Token: User Banned") or her old token refused by the database.
  if (m.includes('user_banned') || m.includes('user is banned') || m.includes('user banned') ||
      m.includes('account_banned')) {
    return ACCOUNT_BANNED
  }
  if (m.includes('terms_required')) return TERMS_REQUIRED

  // GoTrue does not pass a trigger's message on: it answers `unexpected_failure`
  // with a wording of its own, one per place where the gate can refuse. Both of
  // them mean the invite gate and nothing else — it is the only thing hanging
  // off those two writes — so they are translated into what happened rather
  // than into "something went wrong".
  if (m.includes('error confirming user')) return INVITE_GONE_AT_VERIFY
  // At signup the form has already pre-flighted the code, so this is the narrow
  // race where it goes stale in between; same wording as the pre-flight's, which
  // deliberately does not say which way a code failed.
  if (m.includes('database error saving new user')) return 'Diesen Einladungscode kennen wir nicht.'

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
 * How GoTrue words "I will not create an account for this address" when
 * `shouldCreateUser` is false. The screens turn it into the signup step rather
 * than into a sentence, so it is recognised rather than translated.
 */
function isUnknownEmail(message: string): boolean {
  const m = message.toLowerCase()
  return m.includes('signups not allowed') || m.includes('signup is disabled')
}

/**
 * The four things the app asks of Supabase Auth, with the German wording and
 * the invite pre-flight that belong to them.
 *
 * Kept framework-free so the rules can be exercised against a real local stack
 * (web/tests) without rendering anything: the session store owns state, this
 * owns the calls.
 */
export function createAuth(client: SupabaseClient) {
  return {
    /**
     * The entry screen, and the resend button on both flows: mail a code to an
     * address that already has an account, never create one. Once a signup has
     * asked for its first code the account exists, so resending is this call in
     * either flow.
     */
    async requestCode(email: string): Promise<CodeRequest> {
      const { error } = await client.auth.signInWithOtp({
        email: email.trim(),
        // Signing in must never quietly create an account: the invite code is
        // the only door in, and an unknown address is answered with the signup
        // step instead of an error.
        options: { shouldCreateUser: false },
      })
      if (!error) return { kind: 'sent' }
      if (isUnknownEmail(error.message)) return { kind: 'unknownEmail' }
      return { kind: 'error', message: translateAuthError(error.message) }
    },

    /** New member: validate the invite, then create the account and send a code. */
    async requestSignUpCode({
      email,
      inviteCode,
      acceptedTerms,
    }: {
      email: string
      inviteCode: string
      acceptedTerms: boolean
    }): Promise<AuthResult> {
      const code = inviteCode.trim()

      // The database refuses this too (spec 4.1 U3); catching it here keeps the
      // account from being created a moment before the trigger rolls it back.
      if (!acceptedTerms) return { error: TERMS_REQUIRED }

      // Pre-flight so a wrong code fails against the field that caused it.
      // The trigger still enforces this when the account is created.
      const { data: valid, error: rpcError } = await client.rpc('invite_code_valid', {
        p_code: code,
      })
      if (rpcError) return { error: translateAuthError(rpcError.message) }
      if (!valid) return { error: 'Diesen Einladungscode kennen wir nicht.' }

      const { error } = await client.auth.signInWithOtp({
        email: email.trim(),
        // The name is the profile wizard's business (#7); signup carries only
        // what the database gates on.
        options: { shouldCreateUser: true, data: { invite_code: code, terms_accepted: true } },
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
