import type { SupabaseClient } from '@supabase/supabase-js'
// Relative, like stack.ts, so the Playwright suite can build a member too.
import { createProfile, type Book, type BookInput, type Genre } from '../../app/data/profile'
import type { SessionStorage } from '../../app/data/createSupabaseClient'
import {
  adminClient,
  createInviteCode,
  createWeekend,
  newClient,
  sql,
  uniqueEmail,
} from './stack'

export type Member = {
  email: string
  name: string
  id: string
  client: SupabaseClient
}

/**
 * A signed-up, signed-in member, without a mail: the invite and the accepted
 * terms go into the signup's metadata as the app sends them, the database checks
 * them when the account is created and admits her when the address is confirmed,
 * but the code comes from the admin API (`generateLink`) instead of Mailpit, and
 * her client verifies it as the app does (`verifyOtp`). That saves the mail, the
 * polling for it and GoTrue's mail cooldown; she can ask for a code straight
 * away. The member's own path (invite code, mailed code, typed back in) is
 * walked by signup.test.ts and, for signing in, sign-in.test.ts.
 */
export async function signUpMember(
  name = 'Ida Testerin',
  storage?: SessionStorage,
  { weekendId = null }: { weekendId?: string | null } = {},
): Promise<Member> {
  const email = uniqueEmail('member')
  const client = storage ? newClient(storage) : newClient()

  // A code without a weekend unless one is asked for: then the code links her to it.
  const inviteCode = await createInviteCode({ maxUses: 1, weekendId })
  const link = await adminClient().auth.admin.generateLink({
    type: 'magiclink',
    email,
    options: { data: { invite_code: inviteCode, terms_accepted: true } },
  })
  if (link.error) throw new Error(`Fixture signup failed: ${link.error.message}`)
  const verified = await client.auth.verifyOtp({
    token_hash: link.data.properties.hashed_token,
    type: 'email',
  })
  if (verified.error) throw new Error(`Fixture verification failed: ${verified.error.message}`)

  const { data } = await client.auth.getUser()
  if (!data.user) throw new Error('Fixture signup produced no user')

  // Signup no longer asks for a name — the profile wizard does (#7). The
  // fixture writes it the way the wizard will, so tests about what members see
  // of each other have a named member to look at.
  const { error } = await client.from('profiles').update({ name }).eq('id', data.user.id)
  if (error) throw new Error(`Fixture could not name the member: ${error.message}`)

  return { email, name, id: data.user.id, client }
}

/** Links her to a weekend the way a member gets one later: that weekend's code, redeemed. */
async function redeemWeekend(profile: ReturnType<typeof createProfile>, weekendId: string) {
  const code = await createInviteCode({ maxUses: 1, weekendId })
  const result = await profile.redeemInvite(code)
  return { error: result.error }
}

/** The date of birth `completeMember` writes. */
export const FIXTURE_BIRTH_DATE = '1990-06-15'

/** Freiburg im Breisgau's centre, as Photon reports it. */
export const FREIBURG = { name: 'Freiburg im Breisgau', lat: 47.9960901, lng: 7.8494005 }

/** Greifswald's centre, as the search reports it: the second place of the fixtures that have one. */
export const GREIFSWALD = { name: 'Greifswald', lat: 54.0969, lng: 13.3821 }

/** What `completeMember` filled in, for tests that assert on how it shows. */
export type CompletedProfile = {
  weekendId: string
  weekendTitle: string
  /** The number members know the weekend by. */
  weekendVolume: number
  /** ISO; members see only the age it makes. */
  birthDate: string
  city: string
  genres: Genre[]
  top: Book[]
  hate: Book[]
  bio: string | null
}

/**
 * Walks a member through the required half of the wizard the way the screens
 * will, through the data layer, and completes her profile. Her weekend comes
 * the way a member's does: a weekend's invite code, redeemed from her profile
 * (the fixture's signup code has none). Tests about what
 * complete members see of each other start here; the fixture failing is the
 * wizard's happy path failing. `extras` also fills the optional parts
 * ("Nicht meins", "Über mich"); the photo stays out, tests that need one call
 * `uploadAvatar` themselves.
 */
export async function completeMember(
  member: Member,
  extras: { hate?: BookInput[]; bio?: string; genres?: Genre[]; genreOther?: string } = {},
): Promise<CompletedProfile> {
  const profile = createProfile(member.client)
  const weekendId = await createWeekend()
  const top = [
    { title: 'Middlemarch', author: 'George Eliot', cover: null },
    { title: 'Stoner', author: 'John Williams', cover: null },
    { title: 'Die Wand', author: 'Marlen Haushofer', cover: null },
  ]
  const hate = extras.hate ?? []
  const genres = extras.genres ?? ['klassiker']
  const steps = [
    await profile.saveAboutYou({ name: member.name, birthDate: FIXTURE_BIRTH_DATE, city: FREIBURG }),
    await redeemWeekend(profile, weekendId),
    await profile.setGenres(genres, extras.genreOther),
    await profile.setBooks('top', top),
    ...(hate.length ? [await profile.setBooks('hate', hate)] : []),
    ...(extras.bio ? [await profile.setBio(extras.bio)] : []),
  ]
  const failedStep = steps.find((s) => s.error)
  if (failedStep) throw new Error(`Fixture could not fill the profile: ${failedStep.error}`)
  const { error } = await profile.completeProfile()
  if (error) throw new Error(`Fixture could not complete the profile: ${error}`)

  const [weekend] = await sql<{ title: string; volume: number }>('select title, volume from public.weekends where id = $1', [
    weekendId,
  ])
  return {
    weekendId,
    weekendTitle: weekend.title,
    weekendVolume: weekend.volume,
    birthDate: FIXTURE_BIRTH_DATE,
    city: FREIBURG.name,
    genres,
    top,
    hate: hate.map((b) => ({ title: b.title, author: b.author ?? null, cover: null })),
    bio: extras.bio ?? null,
  }
}
