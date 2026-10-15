import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createChat, imageType, toMessage } from '@/data/chat'
import { fitWithin, hasMetadata, PHOTO_MAX_EDGE, stripJpegMetadata } from '@/data/chatPhoto'
import { createInbox } from '@/data/inbox'
import { useChatStore } from '@/stores/chat'
import { connectMembers } from './support/conversation'
import { completeMember, signUpMember, type Member } from './support/member'
import { closeApp, launchApp, newDevice } from './support/nuxt'
import { tinyJpeg } from './support/photo'
import { sql } from './support/stack'

/**
 * Photos in the chat through the data layer the screens use: a photo is
 * uploaded into the sender's folder of the conversation (private bucket
 * `chat-media`) and posted with `sendMedia`; the other member reads it through
 * a short-lived URL, a stranger cannot; the inbox names it. The phone-side
 * preparation (≤ 1600 px, re-encoded, no EXIF) is checked by its pure parts
 * here and on a real upload in web/e2e/chat-media.spec.ts.
 */

describe('preparing a photo (pure parts)', () => {
  it('scales the long edge down to 1600 px, never up', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: PHOTO_MAX_EDGE, height: 1200 })
    expect(fitWithin(3024, 4032)).toEqual({ width: 1200, height: PHOTO_MAX_EDGE })
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
  })

  it('tells EXIF from a clean file', async () => {
    const withExif = new Uint8Array(await tinyJpeg().arrayBuffer())
    expect(hasMetadata(withExif)).toBe(true)
    // The same picture without its APP1 (EXIF) segment, as a canvas re-encodes it.
    const app1 = withExif.indexOf(0xe1, 2) - 1
    const length = (withExif[app1 + 2]! << 8) | withExif[app1 + 3]!
    const clean = new Uint8Array([...withExif.slice(0, app1), ...withExif.slice(app1 + 2 + length)])
    expect(hasMetadata(clean)).toBe(false)
  })

  it('strips what an encoder writes of its own (EXIF, Photoshop), keeps the picture', async () => {
    const original = new Uint8Array(await tinyJpeg().arrayBuffer())
    const stripped = stripJpegMetadata(original)
    expect(hasMetadata(stripped)).toBe(false)
    expect([...stripped.slice(0, 2)]).toEqual([0xff, 0xd8])
    // The image data (from the start of scan on) is untouched.
    const sos = (b: Uint8Array) => b.findIndex((v, i) => v === 0xff && b[i + 1] === 0xda)
    expect(Buffer.from(stripped.slice(sos(stripped)))).toEqual(Buffer.from(original.slice(sos(original))))
    expect(stripped.length).toBeLessThan(original.length)
    expect(stripJpegMetadata(new Uint8Array([1, 2, 3]))).toEqual(new Uint8Array([1, 2, 3]))
  })

  it('reads an image type from its first bytes', () => {
    expect(imageType(new TextEncoder().encode('GIF89a......'))).toBe('image/gif')
    expect(imageType(new TextEncoder().encode('RIFF....WEBP'))).toBe('image/webp')
    expect(imageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')
  })
})

describe('a photo in the chat', () => {
  let ida: Member
  let berit: Member
  let nora: Member
  let conversation: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Bild')
    berit = await signUpMember('Berit Bild')
    nora = await signUpMember('Nora Bild')
    for (const m of [ida, berit, nora]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
  })

  it('is uploaded into her folder and posted; the other member sees it', async () => {
    const chat = createChat(ida.client)
    const uploaded = await chat.uploadPhoto(conversation, tinyJpeg())
    expect(uploaded.error).toBeNull()
    const path = uploaded.data!
    expect(path).toMatch(new RegExp(`^${conversation}/${ida.id}/[0-9a-f-]{36}\\.jpg$`))

    const sent = await chat.sendMedia(conversation, { kind: 'image', path, width: 2, height: 2 }, crypto.randomUUID())
    expect(sent.error).toBeNull()
    expect(sent.data).toMatchObject({ kind: 'media', body: '', media: { kind: 'image', path, width: 2, height: 2 } })

    const page = await createChat(berit.client).messages(conversation)
    const mine = page.data!.messages.find((m) => m.media?.path === path)
    expect(mine?.senderId).toBe(ida.id)

    const urls = await createChat(berit.client).mediaUrls([path])
    expect(urls.data![path]).toMatch(/\/storage\/v1\/object\/sign\/chat-media\//)
    const bytes = new Uint8Array(await (await fetch(urls.data![path]!)).arrayBuffer())
    expect([...bytes.slice(0, 3)]).toEqual([0xff, 0xd8, 0xff])

    const inbox = await createInbox(berit.client).inbox()
    expect(inbox.data!.conversations.find((c) => c.conversationId === conversation)?.lastMessage?.preview).toBe('Foto')
  })

  it('is not readable by a stranger, and she cannot post it', async () => {
    const uploaded = await createChat(ida.client).uploadPhoto(conversation, tinyJpeg())
    const path = uploaded.data!
    const urls = await createChat(nora.client).mediaUrls([path])
    expect(urls.data?.[path]).toBeUndefined()
    const { data: listed } = await nora.client.storage.from('chat-media').download(path)
    expect(listed).toBeNull()
    expect((await createChat(nora.client).uploadPhoto(conversation, tinyJpeg())).error).not.toBeNull()
    expect(
      (await createChat(nora.client).sendMedia(conversation, { kind: 'image', path, width: 2, height: 2 }, crypto.randomUUID()))
        .error,
    ).toBe('Das Bild konnte nicht gesendet werden. Bitte versuch es noch einmal.')
  })

  it('refuses a picture that is not there, or not hers, in German', async () => {
    const chat = createChat(berit.client)
    const missing = `${conversation}/${berit.id}/${crypto.randomUUID()}.jpg`
    expect((await chat.sendMedia(conversation, { kind: 'image', path: missing, width: 2, height: 2 }, crypto.randomUUID())).error).toBe(
      'Das Bild ist nicht angekommen. Bitte versuch es noch einmal.',
    )
    const idas = (await createChat(ida.client).uploadPhoto(conversation, tinyJpeg())).data!
    expect((await chat.sendMedia(conversation, { kind: 'image', path: idas, width: 2, height: 2 }, crypto.randomUUID())).error).toBe(
      'Das Bild konnte nicht gesendet werden. Bitte versuch es noch einmal.',
    )
  })

  it('reads a picture row as the app\'s message, and a deleted member\'s as removed', () => {
    expect(
      toMessage({
        id: 'm',
        conversation_id: 'c',
        sender_id: null,
        kind: 'media',
        body: '',
        client_id: 'x',
        created_at: '2026-10-06T10:00:00Z',
        read_at: null,
        media_kind: 'gif',
        media_path: null,
        media_width: 200,
        media_height: 150,
      }).media,
    ).toEqual({ kind: 'gif', path: null, url: null, width: 200, height: 150, durationMs: null, peaks: null })
    // A GIF from KLIPY keeps its address and has no path.
    expect(
      toMessage({
        id: 'm',
        conversation_id: 'c',
        sender_id: 's',
        kind: 'media',
        body: '',
        client_id: 'x',
        created_at: '2026-10-06T10:00:00Z',
        read_at: null,
        media_kind: 'gif',
        media_path: null,
        media_url: 'https://static.klipy.com/ii/a/b.webp',
        media_width: 498,
        media_height: 278,
      }).media,
    ).toEqual({
      kind: 'gif',
      path: null,
      url: 'https://static.klipy.com/ii/a/b.webp',
      width: 498,
      height: 278,
      durationMs: null,
      peaks: null,
    })
  })

  it('goes with her account: her objects are listed for the deletion', async () => {
    const { data } = await ida.client.rpc('my_chat_media')
    expect((data as string[]).length).toBeGreaterThanOrEqual(3)
    const [row] = await sql<{ n: number }>(
      `select count(*)::int as n from storage.objects where bucket_id = 'chat-media' and split_part(name, '/', 2) = $1`,
      [ida.id],
    )
    expect(row!.n).toBe((data as string[]).length)
  })
})

describe('a chat picture whose signed URL ran out', () => {
  let ida: Member
  let berit: Member
  let conversation: string
  let path: string

  beforeAll(async () => {
    ida = await signUpMember('Ida Nachsigniert')
    berit = await signUpMember('Berit Nachsigniert')
    for (const m of [ida, berit]) await completeMember(m)
    conversation = await connectMembers(ida, berit)
    path = (await createChat(ida.client).uploadPhoto(conversation, tinyJpeg())).data!
    await createChat(ida.client).sendMedia(conversation, { kind: 'image', path, width: 2, height: 2 }, crypto.randomUUID())
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    closeApp()
  })

  /** The thread of the member who reads the picture, and the item it draws it in (with its URL already there). */
  async function opened() {
    launchApp(newDevice(), { backend: berit.client })
    const chat = useChatStore()
    await chat.open(conversation)
    const item = () => chat.items.find((i) => i.media?.path === path)!
    await vi.waitFor(() => expect(item().media!.url).toBeTruthy())
    return { chat, item }
  }

  /** A URL older than the retry window: a failed load means it ran out, not that the file is gone. */
  function aged() {
    const base = Date.now()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(base + 10_000)
  }

  it('signs it again, and the item the viewer holds is rebuilt with the new URL', async () => {
    const { chat, item } = await opened()
    const before = item()
    const first = before.media!.url
    expect(first).toMatch(/object\/sign\/chat-media\//)

    aged()
    chat.mediaFailed(path)
    // The URL it could not load is dropped and signed again, so the picture is empty for a moment
    // (the token of a URL signed in the same second is the same one, so that is what to look at).
    expect(item().media!.url).toBeNull()
    await vi.waitFor(() => expect(item().media!.url).toMatch(/object\/sign\/chat-media\//))
    expect(item().media!.unavailable).toBe(false)
    // `store.items` rebuilds its objects, so the page's viewer has to look the item up by key again
    // (pages/friends/[id].vue); holding the object it was opened with would keep the dead URL.
    expect(item()).not.toBe(before)
  })

  it('says „nicht verfügbar“ for a picture that was signed a moment ago and refuses anyway', async () => {
    const { chat, item } = await opened()
    chat.mediaFailed(path)
    expect(item().media!.url).toBeNull()
    expect(item().media!.unavailable).toBe(true)
  })

  it('says „nicht verfügbar“ when signing itself fails, instead of an empty box', async () => {
    const { chat, item } = await opened()
    aged()
    vi.spyOn(berit.client.storage, 'from').mockReturnValue({
      createSignedUrls: async () => ({ data: null, error: { message: 'boom' } }),
    } as never)

    chat.mediaFailed(path)
    await vi.waitFor(() => expect(item().media!.unavailable).toBe(true))
    expect(item().media!.url).toBeNull()
  })
})
