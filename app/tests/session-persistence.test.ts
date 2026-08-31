import { beforeEach, describe, expect, it } from 'vitest'
import { createAuth } from '@/lib/auth'
import { secureStorage } from '@/lib/secureStorage'
import { signUpMember } from './support/member'
import { newClient } from './support/stack'
import { clearKeychain, keychainKeys } from './support/fake-secure-store'

/**
 * The keychain adapter, exercised for real: src/lib/secureStorage.ts runs
 * unchanged, only expo-secure-store is swapped for an in-memory keychain
 * (vitest.config.ts). What matters to a member is that closing the app does
 * not sign her out, and that signing out leaves nothing behind on the device.
 */
describe('the session on the device', () => {
  beforeEach(() => {
    clearKeychain()
  })

  it('survives closing and reopening the app', async () => {
    const member = await signUpMember('Ida Testerin', secureStorage)

    // A session is two JWTs plus user metadata; it lands in the keychain as a
    // count and its chunks, never as one oversized item (iOS rejects those).
    expect(keychainKeys().length).toBeGreaterThan(1)

    // A cold start: a new client over the same keychain, nothing else carried over.
    const restarted = newClient(secureStorage)
    const { data } = await restarted.auth.getSession()
    expect(data.session?.user.id).toBe(member.id)

    // And the restored token is usable, not just present.
    const { data: reread } = await restarted.auth.getUser()
    expect(reread.user?.email).toBe(member.email)
  })

  it('is gone from the keychain after signing out', async () => {
    const member = await signUpMember('Ida Testerin', secureStorage)
    expect(keychainKeys().length).toBeGreaterThan(0)

    await createAuth(member.client).signOut()

    expect(keychainKeys()).toEqual([])

    const restarted = newClient(secureStorage)
    const { data } = await restarted.auth.getSession()
    expect(data.session).toBeNull()
  })
})
