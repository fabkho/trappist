import { randomUUID } from 'node:crypto'
import { beforeAll, describe, expect, it } from 'vitest'
import { createChat, newClientId } from '@/data/chat'
import { createCommunities } from '@/data/communities'
import { GROUP_PHOTO_BUCKET, groupFacePath, newGroupPhotoPath } from '@/data/groupPhoto'
import { createGroups } from '@/data/groups'
import { createSafety } from '@/data/safety'
import { makeGroup } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'

/**
 * Communities against the real stack (docs/plans/chat-list-and-communities.md, C1): discovery, the preview, joining
 * (idempotent, left reactivated, removed refused), leaving, the notifications opt-in, creating (validation, idempotent
 * client id, a private group's client id refused as a conflict) and `group_info`'s new fields. The rules (caps, rate
 * limits, visibility) are pgTAP's `communities_test.sql`; this proves the client reads and writes what they allow.
 */

async function member(name: string): Promise<Member> {
  const m = await signUpMember(name)
  await completeMember(m)
  return m
}

describe('a community, created and read by its members and by a stranger', () => {
  let ida: Member
  let berit: Member
  let dora: Member
  let id: string

  beforeAll(async () => {
    ida = await member('Ida Community')
    berit = await member('Berit Community')
    dora = await member('Dora Community')
    const created = await createCommunities(ida.client).createCommunity({
      title: 'Krimi-Freunde',
      description: 'Krimis zusammen lesen.',
      members: [berit.id],
      clientId: randomUUID(),
    })
    if (created.error !== null) throw new Error(`Fixture community failed: ${created.error}`)
    id = created.data!.conversationId
  })

  it('lists the community in discovery: the creator and the initial member joined, the stranger not', async () => {
    const mine = (await createCommunities(ida.client).communities()).data!.find((row) => row.conversationId === id)!
    expect(mine).toMatchObject({
      conversationId: id,
      title: 'Krimi-Freunde',
      description: 'Krimis zusammen lesen.',
      photoPath: null,
      photoUrl: null,
      memberCount: 2,
      joined: true,
    })
    // The creation writes a system line, so the community already has a last message; the stranger sees the count 2.
    expect(mine.lastMessageAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    expect(mine.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)

    const strangers = (await createCommunities(dora.client).communities()).data!.find((row) => row.conversationId === id)!
    expect(strangers).toMatchObject({ joined: false, memberCount: 2, title: 'Krimi-Freunde', description: 'Krimis zusammen lesen.' })
  })

  it('carries the new group_info fields: visibility and description for both, notify by membership', async () => {
    const creator = await createGroups(ida.client).info(id)
    expect(creator.error).toBeNull()
    expect(creator.data).toMatchObject({ visibility: 'public', description: 'Krimis zusammen lesen.', notify: true, role: 'admin', name: 'Krimi-Freunde' })

    const initial = await createGroups(berit.client).info(id)
    expect(initial.data).toMatchObject({ visibility: 'public', description: 'Krimis zusammen lesen.', notify: false, role: 'member' })

    // A private group keeps the old defaults, and refuses a non-member.
    const group = await makeGroup(ida, [berit, dora], 'Nur privat')
    expect((await createGroups(ida.client).info(group)).data).toMatchObject({ visibility: 'private', description: null, notify: true })
    expect((await createGroups(dora.client).info(group)).data).toMatchObject({ visibility: 'private', description: null, notify: true })
    expect((await createGroups(ida.client).info(randomUUID())).error).toBe('Diese Gruppe gibt es nicht mehr.')
  })

  it('previews a public community for a non-member, and nothing for a private group', async () => {
    const preview = await createCommunities(dora.client).communityPublic(id)
    expect(preview.error).toBeNull()
    expect(preview.data).toMatchObject({
      conversationId: id,
      title: 'Krimi-Freunde',
      description: 'Krimis zusammen lesen.',
      memberCount: 2,
      joined: false,
    })

    const asMember = await createCommunities(berit.client).communityPublic(id)
    expect(asMember.data).toMatchObject({ conversationId: id, joined: true })

    const group = await makeGroup(ida, [berit, dora], 'Privat ohne Vorschau')
    const none = await createCommunities(dora.client).communityPublic(group)
    expect(none).toEqual({ data: null, error: null })
    expect(await createCommunities(dora.client).communityPublic(randomUUID())).toEqual({ data: null, error: null })
  })
})

describe('joining, leaving and coming back', () => {
  let ida: Member
  let berit: Member
  let clara: Member
  let dora: Member
  let id: string

  beforeAll(async () => {
    ida = await member('Ida Beitritt')
    berit = await member('Berit Beitritt')
    clara = await member('Clara Beitritt')
    dora = await member('Dora Beitritt')
    const created = await createCommunities(ida.client).createCommunity({
      title: 'Offen für alle',
      description: 'Jede darf dazu.',
      members: [],
      clientId: randomUUID(),
    })
    if (created.error !== null) throw new Error(`Fixture community failed: ${created.error}`)
    id = created.data!.conversationId
  })

  const rowFor = async (who: Member) =>
    (await createCommunities(who.client).communities()).data!.find((row) => row.conversationId === id)!

  it('joins: the stranger becomes a member, the count rises, notify starts off', async () => {
    expect(await createCommunities(dora.client).joinCommunity(id)).toEqual({ data: null, error: null })
    expect(await rowFor(dora)).toMatchObject({ joined: true, memberCount: 2 })
    expect((await rowFor(ida)).memberCount).toBe(2)
    expect((await createGroups(dora.client).info(id)).data).toMatchObject({ notify: false, visibility: 'public', description: 'Jede darf dazu.' })
  })

  it('is idempotent for an active member: no second row, no second count', async () => {
    expect(await createCommunities(dora.client).joinCommunity(id)).toEqual({ data: null, error: null })
    expect(await rowFor(dora)).toMatchObject({ joined: true, memberCount: 2 })
  })

  it('leaves and comes back (the row is reactivated, notify off again)', async () => {
    expect((await createGroups(dora.client).leave(id)).error).toBeNull()
    expect(await rowFor(dora)).toMatchObject({ joined: false, memberCount: 1 })

    expect(await createCommunities(dora.client).joinCommunity(id)).toEqual({ data: null, error: null })
    expect(await rowFor(dora)).toMatchObject({ joined: true, memberCount: 2 })
    expect((await createGroups(dora.client).info(id)).data).toMatchObject({ notify: false })
  })

  it('refuses a member an admin removed, in the sentence, and refuses a private group', async () => {
    expect((await createGroups(ida.client).removeMember(id, dora.id)).error).toBeNull()
    expect(await rowFor(dora)).toMatchObject({ joined: false, memberCount: 1 })
    expect(await createCommunities(dora.client).joinCommunity(id)).toEqual({
      data: null,
      error: 'Du wurdest aus dieser Community entfernt. Ein Admin muss dich erneut hinzufügen.',
    })

    const group = await makeGroup(ida, [berit, clara], 'Keine Community')
    expect((await rowFor(berit)).joined).toBe(false)
    expect(await createCommunities(berit.client).joinCommunity(group)).toEqual({ data: null, error: 'Diese Gruppe gibt es nicht mehr.' })
  })
})

describe('the order of discovery', () => {
  it('puts the joined ones first, then the one with a newer last message, created communities below', async () => {
    const [ida, clara, dora] = [await member('Ida Ordnung'), await member('Clara Ordnung'), await member('Dora Ordnung')]
    const first = (await createCommunities(ida.client).createCommunity({ title: 'Alpha', description: 'Erste.', members: [], clientId: randomUUID() })).data!
      .conversationId
    const second = (await createCommunities(ida.client).createCommunity({ title: 'Beta', description: 'Zweite.', members: [], clientId: randomUUID() })).data!
      .conversationId
    // One line in the first one: it has a last message, the second one has none.
    // Clara is not a member: join both so she may write in the first.
    expect(await createCommunities(clara.client).joinCommunity(first)).toEqual({ data: null, error: null })
    expect(await createCommunities(clara.client).joinCommunity(second)).toEqual({ data: null, error: null })
    expect((await createChat(clara.client).send(first, 'Hallo Alpha', newClientId())).error).toBeNull()

    // Dora joined neither: the one with a message comes first.
    const mineOf = (rows: { conversationId: string }[]) => rows.filter((r) => r.conversationId === first || r.conversationId === second).map((r) => r.conversationId)
    const unjoined = mineOf((await createCommunities(dora.client).communities()).data!)
    expect(unjoined).toEqual([first, second])

    // Dora joins the quiet one: joined first, whatever the activity.
    expect(await createCommunities(dora.client).joinCommunity(second)).toEqual({ data: null, error: null })
    const joined = mineOf((await createCommunities(dora.client).communities()).data!)
    expect(joined).toEqual([second, first])
    expect(dora.id).toBeTruthy()
  })
})

describe('the notifications opt-in', () => {
  it('writes her own notify row; a non-member is refused', async () => {
    const [ida, dora, clara] = [await member('Ida Hinweis'), await member('Dora Hinweis'), await member('Clara Hinweis')]
    const id = (await createCommunities(ida.client).createCommunity({ title: 'Mit Hinweis', description: 'Opt-in testen.', members: [], clientId: randomUUID() })).data!
      .conversationId
    expect(await createCommunities(dora.client).joinCommunity(id)).toEqual({ data: null, error: null })
    expect((await createGroups(dora.client).info(id)).data!.notify).toBe(false)

    expect(await createCommunities(dora.client).setGroupNotify(id, true)).toEqual({ data: null, error: null })
    expect((await createGroups(dora.client).info(id)).data!.notify).toBe(true)
    expect((await createGroups(ida.client).info(id)).data!.notify).toBe(true)

    expect(await createCommunities(dora.client).setGroupNotify(id, false)).toEqual({ data: null, error: null })
    expect((await createGroups(dora.client).info(id)).data!.notify).toBe(false)
    expect((await createGroups(ida.client).info(id)).data!.notify).toBe(true)

    expect(await createCommunities(clara.client).setGroupNotify(id, true)).toEqual({ data: null, error: 'Diese Gruppe gibt es nicht mehr.' })
  })
})

describe('creating a community', () => {
  let ida: Member
  let berit: Member
  let clara: Member

  beforeAll(async () => {
    ida = await member('Ida Erstellen')
    berit = await member('Berit Erstellen')
    clara = await member('Clara Erstellen')
  })

  const create = (over: Partial<{ title: string; description: string; members: string[]; clientId: string }> = {}) =>
    createCommunities(ida.client).createCommunity({
      title: 'Neu',
      description: 'Eine Beschreibung.',
      members: [],
      clientId: randomUUID(),
      ...over,
    })

  it('refuses a title outside 1–60 and a description outside 1–200, in the community\'s sentences', async () => {
    expect((await create({ title: '   ' })).error).toBe('Gib der Community einen Titel mit höchstens 60 Zeichen.')
    expect((await create({ title: 'x'.repeat(61) })).error).toBe('Gib der Community einen Titel mit höchstens 60 Zeichen.')
    expect((await create({ description: '   ' })).error).toBe('Gib eine Beschreibung mit 1 bis 200 Zeichen an.')
    expect((await create({ description: 'x'.repeat(201) })).error).toBe('Gib eine Beschreibung mit 1 bis 200 Zeichen an.')
  })

  it('trims the title and the description, trims nobody from the members and lets 0 others start it', async () => {
    const created = await create({ title: '  Leer starten  ', description: '  Ganz allein.  ', members: [] })
    expect(created.error).toBeNull()
    const info = await createGroups(ida.client).info(created.data!.conversationId)
    expect(info.data).toMatchObject({ name: 'Leer starten', description: 'Ganz allein.', visibility: 'public', notify: true, role: 'admin', memberCount: 1 })
  })

  it('is idempotent on the client id: a retry meets the same community', async () => {
    const clientId = randomUUID()
    const first = await create({ title: 'Einmalig', description: 'Nur eins.', clientId })
    expect(first.error).toBeNull()
    const again = await create({ title: 'Einmalig', description: 'Nur eins.', clientId })
    expect(again).toEqual(first)
    // A new client id is a new community.
    const other = await create({ title: 'Einmalig', description: 'Nur eins.', clientId: randomUUID() })
    expect(other.error).toBeNull()
    expect(other.data!.conversationId).not.toBe(first.data!.conversationId)
  })

  it('refuses a private group\'s client id as a conflict, never returning that group', async () => {
    const shared = randomUUID()
    expect((await ida.client.rpc('create_group', { p_title: 'Privat geteilt', p_members: [berit.id, clara.id], p_client_id: shared })).error).toBeNull()
    expect(await create({ title: 'Kollision', description: 'Prüft den Schlüssel.', clientId: shared })).toEqual({
      data: null,
      error: 'Das hat nicht geklappt. Bitte versuch es noch einmal.',
    })
  })

  it('refuses a member she may not add (a blocked one), in the sentence, adding nobody', async () => {
    const [other, blocked] = [await member('Ida Blockiert'), await member('Bea Blockiert')]
    expect(await createSafety(other.client).block(blocked.id)).toEqual({ error: null })
    expect(
      await createCommunities(other.client).createCommunity({
        title: 'Mit Blockierter',
        description: 'Geht nicht.',
        members: [blocked.id],
        clientId: randomUUID(),
      }),
    ).toEqual({ data: null, error: 'Dieses Mitglied kannst du gerade nicht hinzufügen.' })
  })
})

describe('a community\'s picture in discovery and the preview', () => {
  it('a non-member signs the face of a public community\'s picture', async () => {
    const [ida, dora] = [await member('Ida Bild'), await member('Dora Bild')]
    const id = (await createCommunities(ida.client).createCommunity({ title: 'Mit Bild', description: 'Zeigt ein Bild.', members: [], clientId: randomUUID() }))
      .data!.conversationId
    const path = newGroupPhotoPath(id, 1_700_000_000_000)
    const face = groupFacePath(path)!
    const bytes = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })
    const storage = ida.client.storage.from(GROUP_PHOTO_BUCKET)
    expect((await storage.upload(path, bytes, { contentType: 'image/jpeg', upsert: false })).error).toBeNull()
    expect((await storage.upload(face, bytes, { contentType: 'image/jpeg', upsert: false })).error).toBeNull()
    expect((await ida.client.rpc('set_group_photo', { p_conversation: id, p_path: path })).error).toBeNull()

    const row = (await createCommunities(dora.client).communities()).data!.find((r) => r.conversationId === id)!
    expect(row.photoPath).toBe(path)
    expect(row.photoUrl).toMatch(/^http/)
    const preview = await createCommunities(dora.client).communityPublic(id)
    expect(preview.data).toMatchObject({ photoPath: path })
    expect(preview.data!.photoUrl).toMatch(/^http/)
  })
})
