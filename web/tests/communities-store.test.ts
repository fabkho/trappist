import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCommunities } from '@/data/communities'
import { createGroups } from '@/data/groups'
import { createSafety } from '@/data/safety'
import { useCommunitiesStore } from '@/stores/communities'
import { useCommunityNewStore } from '@/stores/communityNew'
import { useSessionStore } from '@/stores/session'
import { makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { sql } from './support/stack'

/**
 * The communities stores against the real stack (docs/plans/chat-list-and-communities.md, C1): discovery (load, the
 * loading/error states, retry, find), join and leave updating the row and reading the database's order again, the
 * notify opt-in, the preview; and the create sheet (picker load/retry, title/description/cap gates, empty start,
 * idempotent create, reset on close, the database's refusals as sentences). Who may is pgTAP's.
 */

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

async function makeCommunity(creator: Member, others: Member[], title: string, description: string): Promise<string> {
  const { data, error } = await createCommunities(creator.client).createCommunity({
    title,
    description,
    members: others.map((m) => m.id),
    clientId: randomUUID(),
  })
  if (error !== null) throw new Error(`Fixture community failed: ${error}`)
  return data!.conversationId
}

function launchAs(who: Member, backend: SupabaseClient = who.client) {
  launchApp(newDevice(), { backend })
  Object.assign(window, { setInterval, clearInterval })
  useSessionStore().user = { id: who.id } as never
  return { discovery: useCommunitiesStore(), flow: useCommunityNewStore() }
}

/** Waits until the sheet's list has answered (loaded or failed). */
async function settled(flow: ReturnType<typeof useCommunityNewStore>) {
  await vi.waitFor(() => expect(flow.optionsLoading).toBe(false))
}

/** A client whose RPC `name` fails once, then passes through to the real stack. */
function failOnce(who: Member, name: string): SupabaseClient {
  let failNext = true
  return new Proxy(who.client, {
    get(target, prop, receiver) {
      if (prop === 'rpc') {
        return (rpc: string, args?: unknown) => {
          if (rpc === name && failNext) {
            failNext = false
            return Promise.resolve({ data: null, error: { message: `${name}_failed`, code: 'XX000' }, count: null, status: 500, statusText: 'error' })
          }
          return (target.rpc as unknown as (n: string, a?: unknown) => unknown)(rpc, args)
        }
      }
      return Reflect.get(target, prop, receiver)
    },
  }) as SupabaseClient
}

describe('the discovery store', () => {
  afterEach(() => closeApp())

  it('loads with a loading state, keeps an error with a retry, then finds a row by conversation id', async () => {
    const ida = await member('Ida Liste')
    const id = await makeCommunity(ida, [], 'Liste', 'Wird gefunden.')
    const { discovery } = launchAs(ida, failOnce(ida, 'communities'))
    expect(discovery.status).toBe('idle')
    const reading = discovery.load()
    expect(discovery.status).toBe('loading')
    await reading
    expect(discovery.status).toBe('error')
    expect(discovery.error).toBe('Da ist etwas schiefgegangen. Bitte versuch es noch einmal.')
    expect(discovery.items).toEqual([])

    await discovery.reload()
    expect(discovery.status).toBe('ready')
    expect(discovery.error).toBeNull()
    expect(discovery.find(id)).toMatchObject({ conversationId: id, title: 'Liste', description: 'Wird gefunden.', joined: true, memberCount: 1 })
    expect(discovery.find(randomUUID())).toBeNull()
  })

  it('joins, updates the row and reads the exact order again; leaving marks it unjoined', async () => {
    const [ida, dora] = [await member('Ida Laden'), await member('Dora Laden')]
    const id = await makeCommunity(ida, [], 'Beitreten', 'Bitte beitreten.')
    const { discovery } = launchAs(dora)
    await discovery.load()
    expect(discovery.find(id)).toMatchObject({ joined: false, memberCount: 1, photoPath: null, photoUrl: null })

    expect(await discovery.join(id)).toBeNull()
    expect(discovery.actionError).toBeNull()
    expect(discovery.find(id)).toMatchObject({ joined: true, memberCount: 2 })
    // The database has her (the reload after the optimistic patch read the exact count).
    expect((await createCommunities(ida.client).communities()).data!.find((r) => r.conversationId === id)).toMatchObject({
      joined: true,
      memberCount: 2,
    })

    expect(await discovery.leave(id)).toBeNull()
    expect(discovery.actionError).toBeNull()
    expect(discovery.find(id)).toMatchObject({ joined: false, memberCount: 1 })
    // Leaving twice is refused in the group's sentence.
    expect(await discovery.leave(id)).toBe('Diese Gruppe gibt es nicht mehr.')
    expect(discovery.actionError).toBe('Diese Gruppe gibt es nicht mehr.')
  })

  it('refuses joining when an admin removed her, keeping the row unjoined', async () => {
    const [ida, dora] = [await member('Ida Entfernt'), await member('Dora Entfernt')]
    const id = await makeCommunity(ida, [dora], 'Mit Entfernung', 'Dora wird entfernt.')
    expect((await createGroups(ida.client).removeMember(id, dora.id)).error).toBeNull()
    const { discovery } = launchAs(dora)
    await discovery.load()
    expect(discovery.find(id)).toMatchObject({ joined: false, memberCount: 1 })
    expect(await discovery.join(id)).toBe('Du wurdest aus dieser Community entfernt. Ein Admin muss dich erneut hinzufügen.')
    expect(discovery.actionError).toBe('Du wurdest aus dieser Community entfernt. Ein Admin muss dich erneut hinzufügen.')
    expect(discovery.find(id)).toMatchObject({ joined: false, memberCount: 1 })
  })

  it('writes the notify opt-in through setNotify and keeps a refusal in actionError', async () => {
    const [ida, dora, clara] = [await member('Ida Hinweis'), await member('Dora Hinweis'), await member('Clara Hinweis')]
    const id = await makeCommunity(ida, [], 'Hinweise', 'Für die Hinweise.')
    const { discovery } = launchAs(dora)
    await discovery.load()
    expect(await discovery.join(id)).toBeNull()
    expect((await createGroups(dora.client).info(id)).data!.notify).toBe(false)
    expect(await discovery.setNotify(id, true)).toBeNull()
    expect((await createGroups(dora.client).info(id)).data!.notify).toBe(true)
    expect(await discovery.setNotify(id, false)).toBeNull()
    expect((await createGroups(dora.client).info(id)).data!.notify).toBe(false)
    closeApp()

    const { discovery: hers } = launchAs(clara)
    expect(await hers.setNotify(id, true)).toBe('Diese Gruppe gibt es nicht mehr.')
    expect(hers.actionError).toBe('Diese Gruppe gibt es nicht mehr.')
  })

  it('previews a public community for a non-member, and nothing for a private group', async () => {
    const [ida, dora] = [await member('Ida Vorschau'), await member('Dora Vorschau')]
    const id = await makeCommunity(ida, [], 'Vorschau', 'Vor dem Beitritt sichtbar.')
    const group = await makeGroup(ida, [dora, await member('Clara Vorschau')], 'Vorschau privat')
    const { discovery } = launchAs(dora)
    const preview = await discovery.preview(id)
    expect(preview.error).toBeNull()
    expect(preview.data).toMatchObject({ conversationId: id, title: 'Vorschau', description: 'Vor dem Beitritt sichtbar.', memberCount: 1, joined: false })
    expect(await discovery.preview(group)).toEqual({ data: null, error: null })
  })
})

describe('the create-community sheet', () => {
  afterEach(() => closeApp())

  it('loads the addable members when it opens, shows a retryable error, and leaves herself out', async () => {
    const [ida, berit] = [await member('Ida Picker'), await member('Berit Picker')]
    const { flow } = launchAs(ida, failOnce(ida, 'addable_members'))
    expect(flow.open).toBe(false)
    flow.show()
    expect(flow.open).toBe(true)
    expect(flow.optionsLoading).toBe(true)
    await settled(flow)
    expect(typeof flow.optionsError).toBe('string')
    expect(flow.options).toEqual([])

    flow.reload()
    await settled(flow)
    expect(flow.optionsError).toBeNull()
    const ids = flow.options.map((o) => o.id)
    expect(ids).toContain(berit.id)
    expect(ids).not.toContain(ida.id)
  })

  it('gates create on title, description and the cap, and allows an empty start', async () => {
    const ida = await member('Ida Gate')
    const { flow } = launchAs(ida)
    flow.show()
    await settled(flow)

    expect(flow.canCreate).toBe(false)
    flow.title = 'Buchclub'
    expect(flow.canCreate).toBe(false)
    flow.description = '   '
    expect(flow.canCreate).toBe(false)
    flow.description = 'Wir lesen zusammen.'
    expect(flow.canCreate).toBe(true)
    expect(flow.maxPicked).toBe(199)

    flow.picked = Array.from({ length: 199 }, () => randomUUID())
    expect(flow.canCreate).toBe(true)
    flow.picked = Array.from({ length: 200 }, () => randomUUID())
    expect(flow.canCreate).toBe(false)
    expect(await flow.create()).toBeNull()
    expect(flow.busy).toBe(false)

    flow.picked = []
    flow.title = 'x'.repeat(61)
    expect(flow.canCreate).toBe(false)
    flow.title = 'x'.repeat(60)
    expect(flow.canCreate).toBe(true)
    flow.description = 'y'.repeat(201)
    expect(flow.canCreate).toBe(false)
    flow.description = 'y'.repeat(200)
    expect(flow.canCreate).toBe(true)
  })

  it('creates with initial members, closes and resets; a retry in the same opening meets the same community', async () => {
    const [ida, berit] = [await member('Ida Erstellt'), await member('Berit Erstellt')]
    const { flow } = launchAs(ida)
    flow.show()
    await settled(flow)
    flow.title = '  Krimi-Club  '
    flow.description = '  Krimis zusammen lesen.  '
    flow.picked = [berit.id]
    const id = await flow.create()
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(flow.error).toBeNull()
    expect(flow.open).toBe(false)
    expect(flow.busy).toBe(false)
    expect(flow.title).toBe('')
    expect(flow.description).toBe('')
    expect(flow.picked).toEqual([])

    const info = await createGroups(ida.client).info(id!)
    expect(info.data).toMatchObject({ name: 'Krimi-Club', description: 'Krimis zusammen lesen.', visibility: 'public', role: 'admin', memberCount: 2, notify: true })
    expect((await createGroups(berit.client).info(id!)).data).toMatchObject({ role: 'member', notify: false, visibility: 'public' })

    // The same opening, the same client id: a lost answer asked again finds the same community.
    flow.open = true
    flow.title = 'Krimi-Club'
    flow.description = 'Krimis zusammen lesen.'
    expect(await flow.create()).toBe(id)
  })

  it('a new opening gets a new client id: two openings create two communities', async () => {
    const ida = await member('Ida Zwei')
    const { flow } = launchAs(ida)
    flow.show()
    await settled(flow)
    flow.title = 'Erste'
    flow.description = 'Erste Beschreibung.'
    const first = await flow.create()
    expect(first).toMatch(/^[0-9a-f-]{36}$/)

    flow.show()
    await settled(flow)
    expect(flow.open).toBe(true)
    flow.title = 'Zweite'
    flow.description = 'Zweite Beschreibung.'
    const second = await flow.create()
    expect(second).toMatch(/^[0-9a-f-]{36}$/)
    expect(second).not.toBe(first)
  })

  it('lets an Orga admin whose profile is hidden list and create a community with a visible member', async () => {
    const [owner, berit] = [await member('Orga Community'), await member('Berit Community')]
    await sql("update public.accounts set role = 'admin', hidden = true where id = $1", [owner.id])
    const { flow } = launchAs(owner)
    flow.show()
    await settled(flow)
    expect(flow.optionsError).toBeNull()
    expect(flow.options.map((o) => o.id)).toContain(berit.id)
    flow.title = 'Orga-Club'
    flow.description = 'Von der Orga erstellt.'
    flow.picked = [berit.id]
    expect(await flow.create()).toMatch(/^[0-9a-f-]{36}$/)
    expect(flow.error).toBeNull()
  })

  it('resets the form and the picture on close', async () => {
    const [ida, berit] = [await member('Ida Schliessen'), await member('Berit Schliessen')]
    const { flow } = launchAs(ida)
    flow.show()
    await settled(flow)
    flow.title = 'Entwurf'
    flow.description = 'Wird verworfen.'
    flow.picked = [berit.id]
    flow.setPhoto(new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }))
    expect(flow.photo).not.toBeNull()
    expect(flow.photoUrl).toMatch(/^blob:/)
    flow.hide()
    expect(flow.open).toBe(false)
    expect(flow.title).toBe('')
    expect(flow.description).toBe('')
    expect(flow.picked).toEqual([])
    expect(flow.photo).toBeNull()
    expect(flow.photoUrl).toBeNull()
  })

  it('shows the database\'s refusal in error and keeps the sheet open; the fourth community in a day is rate limited', async () => {
    const [ida, blocked] = [await member('Ida Abgelehnt'), await member('Bea Abgelehnt')]
    expect(await createSafety(ida.client).block(blocked.id)).toEqual({ error: null })
    const { flow } = launchAs(ida)
    flow.show()
    await settled(flow)
    flow.title = 'Mit Blockierter'
    flow.description = 'Geht nicht.'
    flow.picked = [blocked.id]
    expect(flow.canCreate).toBe(true)
    expect(await flow.create()).toBeNull()
    expect(flow.error).toBe('Dieses Mitglied kannst du gerade nicht hinzufügen.')
    expect(flow.open).toBe(true)
    expect(flow.busy).toBe(false)
    closeApp()

    const rate = await member('Ida Grenze')
    const { flow: limited } = launchAs(rate)
    for (const name of ['Eins', 'Zwei', 'Drei']) {
      limited.show()
      await settled(limited)
      limited.title = name
      limited.description = 'Beschreibung.'
      expect(await limited.create()).toMatch(/^[0-9a-f-]{36}$/)
      expect(limited.error).toBeNull()
    }
    limited.show()
    await settled(limited)
    limited.title = 'Vier'
    limited.description = 'Beschreibung.'
    expect(limited.canCreate).toBe(true)
    expect(await limited.create()).toBeNull()
    expect(limited.error).toBe('Du hast heute schon drei Communities erstellt. Versuch es morgen wieder.')
    expect(limited.open).toBe(true)
    expect(limited.busy).toBe(false)
  })
})
