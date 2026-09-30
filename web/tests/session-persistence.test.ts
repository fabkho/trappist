import { describe, expect, it } from 'vitest'
import { createAuth } from '@/data/auth'
import type { SessionStorage } from '@/data/createSupabaseClient'
import { signUpMember } from './support/member'
import { newClient } from './support/stack'

/**
 * In the browser the session lives in localStorage. This stands in for it with
 * the same three calls and a window into its keys, so the client configuration
 * itself is what is under test. What matters to a member is that closing the
 * tab or the installed app does not sign her out, and that signing out leaves
 * nothing behind on the device.
 */
function browserStorage(): SessionStorage & { keys: () => string[] } {
  const items = new Map<string, string>()
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value)
    },
    removeItem: (key) => {
      items.delete(key)
    },
    keys: () => [...items.keys()].sort(),
  }
}

describe('the session on the device', () => {
  it('survives closing and reopening the app', async () => {
    const storage = browserStorage()
    const member = await signUpMember('Ida Testerin', storage)
    expect(storage.keys().length).toBeGreaterThan(0)

    // A cold start: a new client over the same storage, nothing else carried over.
    const restarted = newClient(storage)
    const { data } = await restarted.auth.getSession()
    expect(data.session?.user.id).toBe(member.id)

    // And the restored token is usable, not just present.
    const { data: reread } = await restarted.auth.getUser()
    expect(reread.user?.email).toBe(member.email)
  })

  it('is gone from storage after signing out', async () => {
    const storage = browserStorage()
    const member = await signUpMember('Ida Testerin', storage)
    expect(storage.keys().length).toBeGreaterThan(0)

    await createAuth(member.client).signOut()

    expect(storage.keys()).toEqual([])

    const restarted = newClient(storage)
    const { data } = await restarted.auth.getSession()
    expect(data.session).toBeNull()
  })
})
