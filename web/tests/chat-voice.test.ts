import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { createChat } from '@/data/chat'
import { createInbox } from '@/data/inbox'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { sql } from './support/stack'

/**
 * Voice messages through the data layer the screens use (r6): a recording is uploaded into the sender's
 * folder of the conversation (private bucket `chat-media`, under the extension of its real type) and
 * posted with `sendMedia({ kind: 'voice' })` (`send_voice`); the other member reads it through a short-lived
 * URL and gets its length and waveform with the message, a stranger gets nothing; the inbox names it.
 * Playing and recording are the browser's: web/e2e/chat-voice*.spec.ts.
 */

const M4A = () => new Blob([readFileSync(new URL('./fixtures/voice.m4a', import.meta.url))], { type: 'audio/mp4;codecs=mp4a.40.2' })
const WEBM = () => new Blob([readFileSync(new URL('./fixtures/voice.webm', import.meta.url))], { type: 'audio/webm;codecs=opus' })

describe('a voice message in the chat', () => {
  let ida: Member
  let berit: Member
  let nora: Member
  let conversation: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Stimme')
    berit = await signUpMember('Berit Stimme')
    nora = await signUpMember('Nora Stimme')
    for (const m of [ida, berit, nora]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
  })

  it('is uploaded under the extension of its type and posted; the other member plays it from a URL', async () => {
    const chat = createChat(ida.client)
    const uploaded = await chat.uploadVoice(conversation, M4A())
    expect(uploaded.error).toBeNull()
    const path = uploaded.data!
    expect(path).toMatch(new RegExp(`^${conversation}/${ida.id}/[0-9a-f-]{36}\\.m4a$`))

    const peaks = [8, 30, 100, 64, 12]
    const sent = await chat.sendMedia(conversation, { kind: 'voice', path, durationMs: 2_000, peaks }, crypto.randomUUID())
    expect(sent.error).toBeNull()
    expect(sent.data).toMatchObject({
      kind: 'media',
      body: '',
      media: { kind: 'voice', path, url: null, durationMs: 2_000, peaks },
    })

    const page = await createChat(berit.client).messages(conversation)
    const hers = page.data!.messages.find((m) => m.media?.path === path)
    expect(hers?.senderId).toBe(ida.id)
    expect(hers?.media).toMatchObject({ kind: 'voice', durationMs: 2_000, peaks })

    const urls = await createChat(berit.client).mediaUrls([path])
    expect(urls.data![path]).toMatch(/\/storage\/v1\/object\/sign\/chat-media\//)
    const response = await fetch(urls.data![path]!)
    expect(response.headers.get('content-type')).toContain('audio/mp4')
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(1000)

    const inbox = await createInbox(berit.client).inbox()
    expect(inbox.data!.conversations.find((c) => c.conversationId === conversation)?.lastMessage?.preview).toBe('Sprachnachricht')
  })

  it('takes a webm too, with no waveform, and stores its real type', async () => {
    const chat = createChat(berit.client)
    const path = (await chat.uploadVoice(conversation, WEBM())).data!
    expect(path).toMatch(/\.webm$/)
    const sent = await chat.sendMedia(conversation, { kind: 'voice', path, durationMs: 119_999, peaks: [] }, crypto.randomUUID())
    expect(sent.data?.media).toMatchObject({ kind: 'voice', durationMs: 119_999, peaks: null })
    const [object] = await sql<{ mimetype: string }>(
      `select metadata ->> 'mimetype' as mimetype from storage.objects where bucket_id = 'chat-media' and name = $1`,
      [path],
    )
    expect(object?.mimetype).toBe('audio/webm')
  })

  it('is the same message when its send is repeated (a lost answer)', async () => {
    const chat = createChat(ida.client)
    const path = (await chat.uploadVoice(conversation, M4A())).data!
    const clientId = crypto.randomUUID()
    const first = await chat.sendMedia(conversation, { kind: 'voice', path, durationMs: 1_500, peaks: [10] }, clientId)
    const again = await chat.sendMedia(conversation, { kind: 'voice', path, durationMs: 1_500, peaks: [10] }, clientId)
    expect(again.data?.id).toBe(first.data?.id)
  })

  it('is not readable by a stranger, and she can neither upload nor post it', async () => {
    const path = (await createChat(ida.client).uploadVoice(conversation, M4A())).data!
    const urls = await createChat(nora.client).mediaUrls([path])
    expect(urls.data?.[path]).toBeUndefined()
    expect((await nora.client.storage.from('chat-media').download(path)).data).toBeNull()
    expect((await createChat(nora.client).uploadVoice(conversation, M4A())).error).not.toBeNull()
    expect(
      (await createChat(nora.client).sendMedia(conversation, { kind: 'voice', path, durationMs: 1_000, peaks: [] }, crypto.randomUUID()))
        .error,
    ).toBe('Die Sprachnachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.')
  })

  it('refuses what is not a recording, too long, or not there, in German', async () => {
    const chat = createChat(berit.client)
    expect((await chat.uploadVoice(conversation, new Blob(['x'], { type: 'audio/mpeg' }))).error).toBe(
      'Dieses Aufnahmeformat können wir nicht verschicken.',
    )
    const path = (await chat.uploadVoice(conversation, M4A())).data!
    expect(
      (await chat.sendMedia(conversation, { kind: 'voice', path, durationMs: 120_001, peaks: [] }, crypto.randomUUID())).error,
    ).toBe('Die Sprachnachricht konnte nicht gesendet werden. Bitte versuch es noch einmal.')
    const missing = `${conversation}/${berit.id}/${crypto.randomUUID()}.m4a`
    expect(
      (await chat.sendMedia(conversation, { kind: 'voice', path: missing, durationMs: 1_000, peaks: [] }, crypto.randomUUID())).error,
    ).toBe('Die Sprachnachricht ist nicht angekommen. Bitte versuch es noch einmal.')
  })

  it('goes with her account: her recordings are listed for the deletion', async () => {
    const { data } = await ida.client.rpc('my_chat_media')
    expect((data as string[]).filter((p) => p.endsWith('.m4a')).length).toBeGreaterThanOrEqual(2)
  })
})
