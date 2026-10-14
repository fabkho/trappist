import { afterEach, describe, expect, it } from 'vitest'
import { useSessionStore } from '@/stores/session'
import { completeMember, signUpMember } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { newClient, sql } from './support/stack'

/**
 * The route guard (middleware/auth.global.ts) decides every address: who may see
 * what, and where a member goes instead. Called here with a route, as Nuxt does;
 * what it returns is the redirect, or nothing when the route stands.
 */

type Route = { path: string; query?: Record<string, string>; hash?: string }
type Guard = (to: Route) => Promise<{ to: unknown; options?: unknown } | undefined>

async function guard(): Promise<Guard> {
  return (await import('@/middleware/auth.global')).default as unknown as Guard
}

const route = (path: string, query: Record<string, string> = {}): Route => ({ path, query, hash: '' })

describe('a signed-out visitor', () => {
  afterEach(closeApp)

  it('sees the three sign-in screens and the legal pages, and nothing else', async () => {
    launchApp(newDevice())
    const session = useSessionStore()
    await session.restore()
    const run = await guard()

    expect(await run(route('/sign-in'))).toBeUndefined()
    expect(await run(route('/rechtliches/datenschutz'))).toBeUndefined()
    for (const path of ['/', '/karte', '/inbox', '/profil', '/orga']) {
      expect(await run(route(path)), path).toMatchObject({ to: '/sign-in' })
    }
  })

  it('goes back to the address from a code screen nobody asked for', async () => {
    launchApp(newDevice())
    await useSessionStore().restore()
    const run = await guard()
    expect(await run(route('/verify'))).toMatchObject({ to: '/sign-in' })
    expect(await run(route('/sign-up'))).toMatchObject({ to: '/sign-in' })
  })

  it('carries on at the code when the app is relaunched with a code in the air', async () => {
    const device = newDevice()
    device.localStorage.setItem(
      'trappist.pendingSignIn',
      JSON.stringify({ email: 'ida@trappist.test', flow: 'signIn', sentAt: Date.now() }),
    )
    launchApp(device)
    await useSessionStore().restore()
    const run = await guard()
    expect(await run(route('/'))).toMatchObject({ to: '/verify' })
    expect(await run(route('/verify'))).toBeUndefined()
  })

  it('keeps an invite link\'s code when the host adds a trailing slash (Cloudflare Pages does for folders)', async () => {
    launchApp(newDevice())
    await useSessionStore().restore()
    const run = await guard()
    expect(await run({ path: '/sign-in/', query: { code: 'STILLE26' }, hash: '' })).toEqual({
      to: { path: '/sign-in', query: { code: 'STILLE26' }, hash: '' },
      options: { replace: true },
    })
    expect(await run({ path: '/sign-in///', query: {}, hash: '#x' })).toMatchObject({ to: { path: '/sign-in', hash: '#x' } })
  })
})

describe('a signed-in member', () => {
  afterEach(closeApp)

  async function signedIn(complete: boolean) {
    const member = await signUpMember(complete ? 'Ida Fertig' : 'Ida Anfang')
    if (complete) await completeMember(member)
    launchApp(newDevice(), { backend: member.client })
    const session = useSessionStore()
    session.adopt((await member.client.auth.getUser()).data.user)
    return guard()
  }

  it('with a finished profile lands on Karte from the start URL, and has no Orga', async () => {
    const run = await signedIn(true)
    expect(await run(route('/'))).toMatchObject({ to: '/karte' })
    expect(await run(route('/sign-in'))).toMatchObject({ to: '/karte' })
    expect(await run(route('/karte'))).toBeUndefined()
    expect(await run(route('/inbox'))).toBeUndefined()
    // /orga leads her to Karte: she is not an admin.
    expect(await run(route('/orga'))).toMatchObject({ to: '/karte' })
    expect(await run(route('/orga/mitglieder'))).toMatchObject({ to: '/karte' })
  })

  it('with an unfinished profile is sent to the wizard, and still sees the locked Karte and Inbox', async () => {
    const run = await signedIn(false)
    expect(await run(route('/'))).toMatchObject({ to: '/profil/assistent' })
    expect(await run(route('/sign-in'))).toMatchObject({ to: '/profil/assistent' })
    // The tabs draw their locked state themselves; Mein Profil and Einstellungen are open.
    for (const path of ['/karte', '/inbox', '/profil', '/profil/einstellungen']) {
      expect(await run(route(path)), path).toBeUndefined()
    }
  })
})

describe('an admin', () => {
  afterEach(closeApp)

  async function adminSignedIn(complete: boolean) {
    const member = await signUpMember(complete ? 'Olga Fertig' : 'Olga Anfang')
    if (complete) await completeMember(member)
    // Made an admin the way the README says: server-side, no token.
    await sql(`update public.accounts set role = 'admin' where id = $1`, [member.id])
    launchApp(newDevice(), { backend: member.client })
    useSessionStore().adopt((await member.client.auth.getUser()).data.user)
    return guard()
  }

  it('without a finished profile opens on the Übersicht, not the wizard, and the Orga is hers', async () => {
    const run = await adminSignedIn(false)
    expect(await run(route('/'))).toMatchObject({ to: '/orga' })
    expect(await run(route('/sign-in'))).toMatchObject({ to: '/orga' })
    // The Orga is never behind the profile gate.
    expect(await run(route('/orga'))).toBeUndefined()
    expect(await run(route('/orga/protokoll'))).toBeUndefined()
    // Karte and Inbox draw their locked state themselves, as for anyone without a profile.
    expect(await run(route('/karte'))).toBeUndefined()
  })

  it('with a finished profile lands on Karte, and may open the Orga', async () => {
    const run = await adminSignedIn(true)
    expect(await run(route('/'))).toMatchObject({ to: '/karte' })
    expect(await run(route('/orga'))).toBeUndefined()
    expect(await run(route('/orga/mitglieder'))).toBeUndefined()
  })
})

