import { describe, expect, it } from 'vitest'
import {
  COMMUNITY_DESCRIPTION_MAX,
  createCommunities,
  descriptionValid,
  toCommunityRow,
  type CommunityRowData,
} from '@/data/communities'

/**
 * The data layer of communities (docs/plans/chat-list-and-communities.md, C1): the wire names and params of
 * `communities`, `community_public`, `join_community`, `set_group_notify` and `create_community`, the row mapping
 * (snake_case, photo signing) and the German sentences the refusals read. Plain Node with a mock client; the real
 * database is `communities.test.ts`.
 */

const CONV = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'

const wireRow = (over: Partial<CommunityRowData> = {}): CommunityRowData => ({
  conversation_id: CONV,
  title: 'Krimi-Freunde',
  description: 'Wer Krimis liebt, liest hier zusammen.',
  photo_path: null,
  member_count: 4,
  created_at: '2027-06-01T10:00:00+00:00',
  last_message_at: '2027-06-02T11:30:00+00:00',
  joined: false,
  ...over,
})

describe('a row of communities()/community_public() as the app\'s CommunityRow', () => {
  it('maps snake_case to the row\'s names and keeps a missing description and last message as null', () => {
    const row = toCommunityRow(wireRow({ description: null, last_message_at: null }), { photo: () => null })
    expect(row).toEqual({
      conversationId: CONV,
      title: 'Krimi-Freunde',
      description: null,
      photoPath: null,
      photoUrl: null,
      memberCount: 4,
      createdAt: '2027-06-01T10:00:00+00:00',
      lastMessageAt: null,
      joined: false,
    })
  })

  it('turns a picture path into its signed URL only when there is one', () => {
    const path = `${CONV}/photo-1700000000000.jpg`
    expect(toCommunityRow(wireRow({ photo_path: path }), { photo: (p) => `signed:${p}` }).photoUrl).toBe(`signed:${path}`)
    expect(toCommunityRow(wireRow({ photo_path: path }), { photo: () => null }).photoUrl).toBeNull()
  })
})

describe('descriptionValid mirrors the database\'s 1–200 characters', () => {
  it('refuses empty, whitespace-only and 201 characters, and allows 1 to 200', () => {
    expect(COMMUNITY_DESCRIPTION_MAX).toBe(200)
    expect(descriptionValid('')).toBe(false)
    expect(descriptionValid('   \n\t ')).toBe(false)
    expect(descriptionValid('a')).toBe(true)
    expect(descriptionValid('  Bücher zusammen lesen.  ')).toBe(true)
    expect(descriptionValid('x'.repeat(200))).toBe(true)
    expect(descriptionValid('x'.repeat(201))).toBe(false)
  })
})

describe('the RPCs a community\'s calls make', () => {
  function mockClient(handlers: Record<string, (args?: unknown) => unknown>) {
    const calls: Array<{ name: string; args?: unknown }> = []
    const client = {
      rpc: async (name: string, args?: unknown) => {
        calls.push({ name, args })
        const handler = handlers[name]
        if (!handler) throw new Error(`unexpected rpc ${name}`)
        return handler(args)
      },
      storage: {
        from: (bucket: string) => ({
          createSignedUrls: async (paths: string[], seconds: number) => ({
            data: paths.map((path) => ({ path, signedUrl: `https://signed.test/${bucket}/${path}?s=${seconds}`, error: null })),
            error: null,
          }),
        }),
      },
    }
    return { client: client as never, calls }
  }

  it('communities() reads the list and signs a picture\'s face in the same call', async () => {
    const path = `${CONV}/photo-1700000000000.jpg`
    const { client, calls } = mockClient({
      communities: () => ({
        data: [wireRow({ joined: true, photo_path: path }), wireRow({ conversation_id: OTHER, title: 'Ohne Bild' })],
        error: null,
      }),
    })
    const result = await createCommunities(client).communities()
    expect(calls).toEqual([{ name: 'communities', args: undefined }])
    expect(result.error).toBeNull()
    expect(result.data).toHaveLength(2)
    expect(result.data![0]).toMatchObject({
      conversationId: CONV,
      joined: true,
      photoPath: path,
      photoUrl: `https://signed.test/chat-group-photos/${CONV}/photo-1700000000000-256.jpg?s=900`,
    })
    expect(result.data![1]).toMatchObject({ conversationId: OTHER, photoPath: null, photoUrl: null })
  })

  it('communities() reads an empty answer as an empty list', async () => {
    const { client } = mockClient({ communities: () => ({ data: null, error: null }) })
    expect(await createCommunities(client).communities()).toEqual({ data: [], error: null })
  })

  it('communityPublic() passes p_conversation and maps the first row, or null when there is none', async () => {
    const { client, calls } = mockClient({ community_public: () => ({ data: [wireRow({ joined: true })], error: null }) })
    const one = await createCommunities(client).communityPublic(CONV)
    expect(calls).toEqual([{ name: 'community_public', args: { p_conversation: CONV } }])
    expect(one.error).toBeNull()
    expect(one.data).toMatchObject({ conversationId: CONV, title: 'Krimi-Freunde', joined: true })

    const { client: empty } = mockClient({ community_public: () => ({ data: [], error: null }) })
    expect(await createCommunities(empty).communityPublic(OTHER)).toEqual({ data: null, error: null })
  })

  it('joinCommunity() calls join_community with p_conversation and resolves to null', async () => {
    const { client, calls } = mockClient({ join_community: () => ({ data: null, error: null }) })
    expect(await createCommunities(client).joinCommunity(CONV)).toEqual({ data: null, error: null })
    expect(calls).toEqual([{ name: 'join_community', args: { p_conversation: CONV } }])
  })

  it('setGroupNotify() calls set_group_notify with p_conversation and p_notify', async () => {
    const { client, calls } = mockClient({ set_group_notify: () => ({ data: null, error: null }) })
    expect(await createCommunities(client).setGroupNotify(CONV, true)).toEqual({ data: null, error: null })
    expect(await createCommunities(client).setGroupNotify(CONV, false)).toEqual({ data: null, error: null })
    expect(calls).toEqual([
      { name: 'set_group_notify', args: { p_conversation: CONV, p_notify: true } },
      { name: 'set_group_notify', args: { p_conversation: CONV, p_notify: false } },
    ])
  })

  it('createCommunity() passes the four arguments and resolves to the new conversation id', async () => {
    const { client, calls } = mockClient({ create_community: () => ({ data: CONV, error: null }) })
    const input = { title: 'Neu', description: 'Beschreibung', members: [OTHER], clientId: '33333333-3333-4333-8333-333333333333' }
    expect(await createCommunities(client).createCommunity(input)).toEqual({ data: { conversationId: CONV }, error: null })
    expect(calls).toEqual([
      {
        name: 'create_community',
        args: { p_title: 'Neu', p_description: 'Beschreibung', p_members: [OTHER], p_client_id: input.clientId },
      },
    ])
  })

  it('createCommunity() refuses a non-string answer as „Diese Gruppe gibt es nicht mehr.“', async () => {
    const { client } = mockClient({ create_community: () => ({ data: null, error: null }) })
    expect(await createCommunities(client).createCommunity({ title: 'Neu', description: 'Text', members: [], clientId: 'x' })).toEqual({
      data: null,
      error: 'Diese Gruppe gibt es nicht mehr.',
    })
  })
})

describe('the refusals as German sentences', () => {
  const failedWith = (name: string, message: string, code = 'check_violation') => {
    const client = {
      rpc: async () => ({ data: null, error: { message, code } }),
      storage: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) },
    } as never
    return client
  }

  it('reads every refusal of join_community', async () => {
    const join = async (message: string) => (await createCommunities(failedWith('join_community', message)).joinCommunity(CONV)).error
    expect(await join('group_removed')).toBe('Du wurdest aus dieser Community entfernt. Ein Admin muss dich erneut hinzufügen.')
    expect(await join('group_too_many')).toBe('Eine Community hat höchstens 200 Mitglieder.')
    expect(await join('group_full')).toBe('Diese Community ist voll.')
    expect(await join('group_rate_limited')).toBe('Du bist heute schon zu vielen Communities beigetreten. Versuch es morgen wieder.')
    expect(await join('group_unavailable')).toBe('Diese Gruppe gibt es nicht mehr.')
    expect(await join('group_member_hidden')).toBe('Dieses Mitglied kannst du gerade nicht hinzufügen.')
    expect(await join('not_signed_in')).toBe('Bitte melde dich noch einmal an.')
    expect(await join('group_not_allowed')).toBe('Vervollständige zuerst dein Profil, dann kannst du Gruppen nutzen.')
    for (const key of ['group_removed', 'group_too_many', 'group_full', 'group_rate_limited', 'group_unavailable', 'group_member_hidden', 'not_signed_in', 'group_not_allowed']) {
      expect(await join(key)).toMatch(/[a-zäöü]/i)
    }
  })

  it('reads every refusal of create_community', async () => {
    const create = async (message: string) =>
      (await createCommunities(failedWith('create_community', message)).createCommunity({ title: 'T', description: 'D', members: [], clientId: 'c' })).error
    expect(await create('group_title_invalid')).toBe('Gib der Community einen Titel mit höchstens 60 Zeichen.')
    expect(await create('group_description_invalid')).toBe('Gib eine Beschreibung mit 1 bis 200 Zeichen an.')
    expect(await create('group_client_id_conflict')).toBe('Das hat nicht geklappt. Bitte versuch es noch einmal.')
    expect(await create('group_client_id_required')).toBe('Das hat nicht geklappt. Bitte versuch es noch einmal.')
    expect(await create('group_rate_limited')).toBe('Du hast heute schon drei Communities erstellt. Versuch es morgen wieder.')
    expect(await create('group_too_many')).toBe('Eine Community hat höchstens 200 Mitglieder.')
    expect(await create('group_full')).toBe('Diese Community ist voll.')
    expect(await create('group_not_connected')).toBe('Dieses Mitglied kannst du gerade nicht hinzufügen.')
    expect(await create('group_member_hidden')).toBe('Dieses Mitglied kannst du gerade nicht hinzufügen.')
    expect(await create('not_signed_in')).toBe('Bitte melde dich noch einmal an.')
    expect(await create('group_not_allowed')).toBe('Vervollständige zuerst dein Profil, dann kannst du Gruppen nutzen.')
  })

  it('reads the refusals of communities()/community_public()/set_group_notify()', async () => {
    expect((await createCommunities(failedWith('communities', 'group_not_allowed')).communities()).error).toBe(
      'Vervollständige zuerst dein Profil, dann kannst du Gruppen nutzen.',
    )
    expect((await createCommunities(failedWith('community_public', 'not_signed_in')).communityPublic(CONV)).error).toBe(
      'Bitte melde dich noch einmal an.',
    )
    expect((await createCommunities(failedWith('set_group_notify', 'group_unavailable')).setGroupNotify(CONV, false)).error).toBe(
      'Diese Gruppe gibt es nicht mehr.',
    )
  })
})
