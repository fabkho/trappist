import { beforeAll, describe, expect, it } from 'vitest'
import { ACCOUNT_ERROR_KEYS, createAccount, exportFilename, translateAccountError } from '@/data/account'
import { DELETED_MEMBER_NAME, createChat, isFromDeletedMember, newClientId, translateChatError } from '@/data/chat'
import { createInbox } from '@/data/inbox'
import { createMembers } from '@/data/members'
import { createProfile, translateProfileError } from '@/data/profile'
import { completeMember, signUpMember, type Member } from './support/member'
import { connectMembers } from './support/conversation'
import { tinyJpeg } from './support/photo'
import { sql } from './support/stack'

/**
 * Her account itself (#21) through the data layer the settings use: deleting
 * it (the photo through the Storage API, then the database, then this
 * device's session) and exporting her data as a file. Fresh members only:
 * every test deletes or reads somebody of its own. The rules are covered in
 * full by supabase/tests/account_deletion_test.sql and data_export_test.sql.
 */

describe('deleting her account', () => {
  let ida: Member
  let berit: Member
  let conversation: string
  let idaText: string
  let idaPhone: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Testerin')
    berit = await signUpMember('Berit Beispiel')
    for (const m of [ida, berit]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
    const chat = createChat(ida.client)
    idaText = (await chat.send(conversation, 'Bis bald, Berit!', newClientId())).data!.id
    await chat.setPhone('0151 23456789')
    idaPhone = (await chat.sharePhone(conversation, newClientId())).data!.id
    await createChat(berit.client).send(conversation, 'Bis bald!', newClientId())
    const uploaded = await createProfile(ida.client).uploadAvatar(tinyJpeg())
    if (uploaded.error) throw new Error(uploaded.error)
  })

  it('removes her, her photo and her session', async () => {
    expect(await createAccount(ida.client).deleteAccount()).toEqual({ error: null })

    expect((await ida.client.auth.getSession()).data.session).toBeNull()
    expect(await sql('select 1 from auth.users where id = $1', [ida.id])).toEqual([])
    expect(await sql('select 1 from public.profiles where id = $1', [ida.id])).toEqual([])
    expect(
      await sql(
        "select name from storage.objects where bucket_id = 'avatars' and (storage.foldername(name))[1] = $1",
        [ida.id],
      ),
    ).toEqual([])

    const map = await createMembers(berit.client).listMapMembers()
    expect(map.data!.some((m) => m.id === ida.id)).toBe(false)
  })

  it('leaves Berit their conversation, read-only, Ida’s lines from “Gelöschtes Mitglied”', async () => {
    const inbox = await createInbox(berit.client).inbox()
    expect(inbox.data!.conversations.find((c) => c.conversationId === conversation)).toMatchObject({
      memberId: null,
      name: DELETED_MEMBER_NAME,
      avatarUrl: null,
      departed: true,
    })

    const chat = createChat(berit.client)
    expect((await chat.info(conversation)).data).toEqual({
      kind: 'direct',
      conversationId: conversation,
      memberId: null,
      name: 'Gelöschtes Mitglied',
      avatarUrl: null,
      departed: true,
      isHost: false,
    })
    const page = (await chat.messages(conversation)).data!.messages
    const text = page.find((m) => m.id === idaText)!
    expect(text).toMatchObject({ senderId: null, kind: 'text', body: 'Bis bald, Berit!' })
    expect(isFromDeletedMember(text)).toBe(true)
    expect(page.find((m) => m.id === idaPhone)).toMatchObject({ senderId: null, kind: 'phone_share', body: '' })
    expect(page.find((m) => m.body === 'Bis bald!')).toMatchObject({ senderId: berit.id })
    expect(isFromDeletedMember(page.find((m) => m.kind === 'system')!)).toBe(false)

    expect(await chat.send(conversation, 'Ida?', newClientId())).toEqual({
      data: null,
      error: translateChatError('message_conversation_unavailable'),
    })
    expect((await chat.markRead(conversation)).error).toBeNull()
  })

  it('needs her signed in', async () => {
    const result = await createAccount(ida.client).deleteAccount()
    expect(result.error).toBe(translateProfileError('not_signed_in'))
  })
})

describe('exporting her data', () => {
  let carla: Member
  let dora: Member

  beforeAll(async () => {
    carla = await signUpMember('Carla Clever')
    dora = await signUpMember('Dora Dichterin')
    for (const m of [carla, dora]) await completeMember(m)
    const conversation = await connectMembers(carla, dora)
    await createChat(carla.client).send(conversation, 'Hallo Dora', newClientId())
    const doras = createChat(dora.client)
    await doras.setPhone('0170 7654321')
    await doras.sharePhone(conversation, newClientId())
  })

  it('is one JSON file of her own rows, nobody else’s number in it', async () => {
    const file = await createAccount(carla.client).exportData()
    expect(file.error).toBeNull()
    const { data, json, filename, mimeType } = file.data!
    expect(filename).toMatch(/^bookretreats-daten-\d{4}-\d{2}-\d{2}\.json$/)
    expect(mimeType).toBe('application/json')
    expect(JSON.parse(json)).toEqual(data)

    expect(data.format).toBe('trappist-export-1')
    expect(data.account).toMatchObject({ id: carla.id, email: carla.email, role: 'member' })
    expect(data.profile.name).toBe('Carla Clever')
    expect(data.books.map((b) => b.title)).toEqual(['Middlemarch', 'Stoner', 'Die Wand'])
    expect(data.connections).toEqual([
      expect.objectContaining({ member_id: dora.id, member_name: 'Dora Dichterin', state: 'connected' }),
    ])
    const [conversation] = data.conversations
    expect(conversation.member_name).toBe('Dora Dichterin')
    expect(conversation.messages.map((m) => [m.from_me, m.kind, m.body])).toEqual([
      [false, 'system', 'connected'],
      [true, 'text', 'Hallo Dora'],
      [false, 'phone_share', null],
    ])
    expect(json).not.toContain('+491707654321')
    expect(json).not.toContain(dora.email)
  })

  it('names the file by the day in Germany', () => {
    expect(exportFilename(new Date('2026-12-31T23:30:00Z'))).toBe('bookretreats-daten-2027-01-01.json')
    expect(exportFilename(new Date('2026-06-15T12:00:00Z'))).toBe('bookretreats-daten-2026-06-15.json')
  })
})

describe('the words', () => {
  it('has a sentence for every key', () => {
    for (const key of ACCOUNT_ERROR_KEYS) {
      expect(translateAccountError(`ERROR: ${key}`)).not.toBe(translateAccountError('something else'))
    }
  })
})
