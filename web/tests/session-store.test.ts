import { afterEach, describe, expect, it } from 'vitest'
import { useSessionStore } from '@/stores/session'
import { signUpMember } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { emailCooldown, newClient, uniqueEmail } from './support/stack'

/**
 * The address a code was mailed to outlives the app (stores/session.ts): iOS
 * kills an installed app while the member reads the code in Mail and relaunches
 * it at the start URL, and she must find the verify screen with her address on
 * it, not an empty form. A relaunch here is a new Pinia over the same device
 * storage; the mail is the real one.
 */
describe('the pending address', () => {
  afterEach(closeApp)

  it('survives the app being relaunched, and the code can still be used', async () => {
    const member = await signUpMember('Ida Neustart', undefined, { mailed: true })
    const device = newDevice()

    launchApp(device, { backend: newClient() })
    await emailCooldown()
    expect(await useSessionStore().submitEmail(member.email)).toBe('verify')

    // Killed and started again: nothing carried over but the device's storage.
    launchApp(device, { backend: newClient() })
    const relaunched = useSessionStore()
    expect(relaunched.pending).toBeNull()
    await relaunched.restore()
    expect(relaunched.pending).toMatchObject({ email: member.email, flow: 'signIn' })
    expect(relaunched.status).toBe('signedOut')
  })

  it('is forgotten after an hour (the code in the mail no longer works), and when unreadable', async () => {
    const device = newDevice()
    launchApp(device)

    device.localStorage.setItem(
      'trappist.pendingSignIn',
      JSON.stringify({ email: uniqueEmail('late'), flow: 'signIn', sentAt: Date.now() - 61 * 60 * 1000 }),
    )
    const session = useSessionStore()
    await session.restore()
    expect(session.pending).toBeNull()
    expect(device.localStorage.getItem('trappist.pendingSignIn')).toBeNull()

    device.localStorage.setItem('trappist.pendingSignIn', '{not json')
    await session.restore()
    expect(session.pending).toBeNull()
    expect(device.localStorage.getItem('trappist.pendingSignIn')).toBeNull()
  })

  it('goes with "Andere E-Mail"', async () => {
    const member = await signUpMember('Ida Andere', undefined, { mailed: true })
    const device = newDevice()
    launchApp(device, { backend: newClient() })
    const session = useSessionStore()
    await emailCooldown()
    await session.submitEmail(member.email)
    expect(device.localStorage.getItem('trappist.pendingSignIn')).toContain(member.email)

    session.changeEmail()
    expect(session.pending).toBeNull()
    expect(device.localStorage.getItem('trappist.pendingSignIn')).toBeNull()
  })
})
