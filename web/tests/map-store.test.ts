import { afterEach, describe, expect, it, vi } from 'vitest'
import { useMapStore } from '@/stores/map'
import { completeMember, signUpMember } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'

/**
 * The map tab's store (stores/map.ts): what it does when the members cannot be
 * read, and when nobody else is on the map. The weekend filter and the lonely
 * rule themselves are pure (map-helpers.test.ts); who is on the map for whom is
 * the database's (members.test.ts).
 */
describe('the map store', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    closeApp()
  })

  it('says a first load failed, and a second one brings the members ("Erneut laden")', async () => {
    const ida = await signUpMember('Ida Karte')
    await completeMember(ida)
    launchApp(newDevice(), { backend: ida.client })

    const real = ida.client.rpc.bind(ida.client)
    let failing = true
    const refused = { data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } }
    vi.spyOn(ida.client, 'rpc').mockImplementation(((fn: string, args?: object) =>
      fn === 'map_members' && failing ? { then: (resolve: (v: typeof refused) => unknown) => resolve(refused) } : real(fn, args as never)) as never)

    const map = useMapStore()
    await map.open(ida.id)
    expect(map.status).toBe('error')
    expect(map.error).toBe('Keine Verbindung. Bitte versuch es noch einmal, wenn du wieder online bist.')
    expect(map.members).toEqual([])

    failing = false
    await map.load()
    expect(map.status).toBe('ready')
    expect(map.error).toBeNull()
    expect(map.me).toMatchObject({ id: ida.id, isMe: true })
  })

  it('keeps the members it has when a later read fails', async () => {
    const ida = await signUpMember('Ida Bleibt')
    await completeMember(ida)
    launchApp(newDevice(), { backend: ida.client })
    const map = useMapStore()
    await map.open(ida.id)
    expect(map.members.length).toBeGreaterThan(0)

    const refused = { data: null, error: { message: 'TypeError: Failed to fetch', details: '', hint: '', code: '' } }
    vi.spyOn(ida.client, 'rpc').mockReturnValue({ then: (resolve: (v: typeof refused) => unknown) => resolve(refused) } as never)
    await map.load()
    expect(map.status).toBe('ready')
    expect(map.members.length).toBeGreaterThan(0)
  })

  it('is lonely when nobody else is on the map, and still has her own face', async () => {
    const ida = await signUpMember('Ida Allein')
    await completeMember(ida)
    launchApp(newDevice(), { backend: ida.client })

    // `map_members` with only her own row left, as for the first member of a new group.
    const real = ida.client.rpc.bind(ida.client)
    vi.spyOn(ida.client, 'rpc').mockImplementation(((fn: string, args?: object) =>
      fn === 'map_members'
        ? Promise.resolve(real(fn, args as never)).then((r) => ({
            ...r,
            data: (r.data as { is_me: boolean }[]).filter((m) => m.is_me),
          }))
        : real(fn, args as never)) as never)

    const map = useMapStore()
    await map.open(ida.id)
    expect(map.status).toBe('ready')
    expect(map.lonely).toBe(true)
    expect(map.visible.map((m) => m.id)).toEqual([ida.id])
  })

  it('puts her own weekend first and names it hers, for the chip that carries the mark', async () => {
    const ida = await signUpMember('Ida Eigenes')
    const { weekendId } = await completeMember(ida)
    launchApp(newDevice(), { backend: ida.client })
    const map = useMapStore()
    await map.open(ida.id)

    expect(map.own).toEqual([weekendId])
    expect(map.chips[0]?.id).toBe(weekendId)
  })
})
