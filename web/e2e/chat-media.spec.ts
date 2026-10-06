import { mkdirSync } from 'node:fs'
import { expect, test, type Browser, type BrowserContext, type Page, type Route } from '@playwright/test'
import { hasMetadata } from '../app/data/chatPhoto'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember, type Member } from '../tests/support/member'
import { tinyJpeg } from '../tests/support/photo'
import { sql } from '../tests/support/stack'
import { signInWithSession } from './support/session'
import { sampleGif } from './support/gif'
import { landscapePng } from './support/wizard'

/**
 * Photos and GIFs in the chat (docs/parity.md, "Chat"): two members of the
 * test's own, each in her own browser context. A photo from the "gallery" (a
 * file input, as the phone's picker hands it over) is scaled, re-encoded
 * without EXIF, uploaded and shown on both sides; a GIF from the picker too.
 * The function `gifs` is stubbed here (no GIPHY key locally): it answers the
 * picker's searches and previews, and for "send" stores a fixture GIF in the
 * sender's folder the way the function does, so the rest (send_media, the
 * other side, the inbox) is the real thing. With `MEDIA_SHOTS=<dir>` the flows
 * leave screenshots there.
 */

const SHOTS = process.env.MEDIA_SHOTS

async function shot(page: Page, name: string) {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

const GIF = sampleGif()

type Pair = { ida: Member; berit: Member; conversation: string }

async function pair(): Promise<Pair> {
  const [ida, berit] = await Promise.all([signUpMember('Ida Bilder'), signUpMember('Berit Schaut')])
  await Promise.all([completeMember(ida), completeMember(berit)])
  const conversation = await connectMembers(ida, berit)
  return { ida, berit, conversation }
}

async function contextFor(browser: Browser, member: Member): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ ...test.info().project.use })
  const page = await context.newPage()
  await signInWithSession(page, member)
  return { context, page }
}

async function openChat(page: Page, conversation: string, name: string) {
  await page.goto(`/inbox/${conversation}`)
  await expect(page.getByTestId('chat.screen')).toHaveAttribute('data-status', 'ready')
  await expect(page.getByTestId('chat.name')).toHaveText(name)
}

/** The stubbed function `gifs`: searches, previews and storing as the real one answers them. */
async function stubGifs(page: Page, sender: Member, conversation: string) {
  const asked: string[] = []
  await page.route('**/functions/v1/gifs**', async (route: Route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
    const url = new URL(req.url())
    if (req.method() === 'GET' && url.searchParams.get('preview')) {
      return route.fulfill({ status: 200, contentType: 'application/octet-stream', body: GIF, headers: { 'access-control-allow-origin': '*' } })
    }
    const body = req.postDataJSON() as { action: string; q?: string; id?: string; conversation?: string }
    asked.push(body.action === 'search' ? `search:${body.q}` : body.action)
    if (body.action === 'send') {
      expect(body.conversation).toBe(conversation)
      // What the function does: our copy in her folder of the conversation.
      const path = `${conversation}/${sender.id}/${crypto.randomUUID()}.gif`
      const { error } = await sender.client.storage.from('chat-media').upload(path, GIF, { contentType: 'image/gif' })
      if (error) throw error
      return route.fulfill({ status: 200, json: { path, width: 160, height: 120 }, headers: { 'access-control-allow-origin': '*' } })
    }
    const q = body.action === 'search' ? (body.q ?? '') : 'trend'
    const items = Array.from({ length: 6 }, (_, i) => ({ id: `${q.replace(/\W/g, '')}${i}`, width: 200, height: 120 + (i % 3) * 40 }))
    return route.fulfill({ status: 200, json: { items, next: 6 }, headers: { 'access-control-allow-origin': '*' } })
  })
  return asked
}

test('a photo from the gallery: scaled, without EXIF, on both sides, full screen, "Foto" in the inbox', async ({ browser }) => {
  const { ida, berit, conversation } = await pair()
  const a = await contextFor(browser, ida)
  const b = await contextFor(browser, berit)
  await openChat(a.page, conversation, berit.name)
  await openChat(b.page, conversation, ida.name)

  await expect(a.page.getByTestId('chat.photo')).toBeVisible()
  await expect(a.page.getByTestId('chat.gifButton')).toBeVisible()
  await shot(a.page, 'composer')

  // A big landscape PNG: it arrives as a JPEG, 1600 px on the long edge.
  await a.page.getByTestId('chat.photoInput').setInputFiles(landscapePng(2400, 1800))
  const mine = a.page.getByTestId('chat.media').last()
  await expect(mine).toHaveAttribute('data-loaded', 'true')
  await expect.poll(async () => (await sql<{ n: number }>(
    `select count(*)::int as n from public.messages where conversation_id = $1 and kind = 'media'`, [conversation]))[0]!.n).toBe(1)
  const [row] = await sql<{ media_path: string; media_width: number; media_height: number; mime: string }>(
    `select m.media_path, m.media_width, m.media_height, o.metadata ->> 'mimetype' as mime
       from public.messages m join storage.objects o on o.bucket_id = 'chat-media' and o.name = m.media_path
      where m.conversation_id = $1 and m.kind = 'media'`,
    [conversation],
  )
  expect(row).toMatchObject({ media_width: 1600, media_height: 1200, mime: 'image/jpeg' })

  // She sees it too, live.
  const hers = b.page.getByTestId('chat.media').last()
  await expect(hers).toHaveAttribute('data-loaded', 'true')
  await expect(hers).toHaveAttribute('data-media-kind', 'image')

  // A photo with EXIF (camera, place): stored without it.
  await a.page.getByTestId('chat.photoInput').setInputFiles({
    name: 'kamera.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(await tinyJpeg().arrayBuffer()),
  })
  await expect(a.page.getByTestId('chat.media')).toHaveCount(2)
  await expect(a.page.getByTestId('chat.media').last()).toHaveAttribute('data-loaded', 'true')
  await expect.poll(async () => (await sql<{ n: number }>(
    `select count(*)::int as n from public.messages where conversation_id = $1 and kind = 'media'`, [conversation]))[0]!.n).toBe(2)
  const [second] = await sql<{ media_path: string }>(
    `select media_path from public.messages where conversation_id = $1 and kind = 'media' order by created_at desc limit 1`,
    [conversation],
  )
  const { data: stored } = await berit.client.storage.from('chat-media').download(second!.media_path)
  const bytes = new Uint8Array(await stored!.arrayBuffer())
  expect([...bytes.slice(0, 2)]).toEqual([0xff, 0xd8])
  expect(hasMetadata(new Uint8Array(await tinyJpeg().arrayBuffer()))).toBe(true)
  expect(hasMetadata(bytes)).toBe(false)

  // A tap on the landscape one: full screen, and back.
  await b.page.getByTestId('chat.media').first().click()
  await expect(b.page.getByTestId('chat.viewer')).toBeVisible()
  await expect(b.page.getByTestId('chat.viewerImage')).toBeVisible()
  await shot(b.page, 'viewer')
  await b.page.getByTestId('chat.viewerClose').click()
  await expect(b.page.getByTestId('chat.viewer')).toHaveCount(0)

  // A file that is no picture is refused before anything is sent.
  await a.page.getByTestId('chat.photoInput').setInputFiles({ name: 'notiz.txt', mimeType: 'text/plain', buffer: Buffer.from('hallo') })
  await expect(a.page.getByTestId('chat.mediaError')).toHaveText('Bitte wähle ein Foto (JPEG, PNG, WebP) oder ein GIF.')

  await b.page.goto('/inbox')
  await expect(
    b.page.getByTestId('inbox.conversation').filter({ hasText: ida.name }).getByTestId('inbox.conversationPreview'),
  ).toContainText('Foto')

  await a.context.close()
  await b.context.close()
})

test('a GIF from the picker: search, "Powered by GIPHY", on both sides, "GIF" in the inbox', async ({ browser }) => {
  const { ida, berit, conversation } = await pair()
  const a = await contextFor(browser, ida)
  const b = await contextFor(browser, berit)
  const asked = await stubGifs(a.page, ida, conversation)
  await openChat(a.page, conversation, berit.name)
  await openChat(b.page, conversation, ida.name)

  await a.page.getByTestId('chat.gifButton').click()
  const picker = a.page.getByTestId('chat.gifPicker')
  await expect(picker).toBeVisible()
  await expect(picker.getByTestId('chat.gifHeading')).toHaveText('Gerade beliebt')
  await expect(picker.getByTestId('chat.giphyMark')).toHaveAttribute('alt', 'Powered by GIPHY')
  await expect(picker.getByTestId('chat.gif')).toHaveCount(6)

  await picker.getByTestId('chat.gifSearch').fill('Freude')
  await expect(picker.getByTestId('chat.gifHeading')).toHaveText('Zu „Freude“')
  await expect(picker.getByTestId('chat.gif').first()).toHaveAttribute('data-gif-id', 'Freude0')
  await expect(picker.locator('img').first()).toBeVisible()
  // Typing waits for a pause: one search for the word, not one per letter.
  expect(asked.filter((x) => x.startsWith('search:')).length).toBeLessThanOrEqual(2)
  await shot(a.page, 'gif-picker')

  await picker.getByTestId('chat.gif').first().click()
  await expect(picker).toHaveCount(0)
  const mine = a.page.getByTestId('chat.media').last()
  await expect(mine).toHaveAttribute('data-media-kind', 'gif')
  await expect(mine).toHaveAttribute('data-loaded', 'true')
  const hers = b.page.getByTestId('chat.media').last()
  await expect(hers).toHaveAttribute('data-media-kind', 'gif')
  await expect(hers).toHaveAttribute('data-loaded', 'true')
  expect(asked).toContain('send')

  // And a photo next to it, for the picture of a thread with both.
  await a.page.getByTestId('chat.input').fill('Und ein Foto dazu:')
  await a.page.getByTestId('chat.send').click()
  await a.page.getByTestId('chat.photoInput').setInputFiles(landscapePng(1200, 900))
  await expect(b.page.getByTestId('chat.media')).toHaveCount(2)
  await expect(b.page.getByTestId('chat.media').last()).toHaveAttribute('data-loaded', 'true')
  await shot(b.page, 'thread')

  await b.page.goto('/inbox')
  await expect(
    b.page.getByTestId('inbox.conversation').filter({ hasText: ida.name }).getByTestId('inbox.conversationPreview'),
  ).toContainText('Foto')

  // The GIF alone as the last message reads "GIF".
  const { ida: eva, berit: frida, conversation: second } = await pair()
  const c = await contextFor(browser, eva)
  await stubGifs(c.page, eva, second)
  await openChat(c.page, second, frida.name)
  await c.page.getByTestId('chat.gifButton').click()
  await c.page.getByTestId('chat.gif').first().click()
  await expect(c.page.getByTestId('chat.media').last()).toHaveAttribute('data-loaded', 'true')
  await expect.poll(async () => (await sql<{ n: number }>(
    `select count(*)::int as n from public.messages where conversation_id = $1 and kind = 'media'`, [second]))[0]!.n).toBe(1)
  await c.page.goto('/inbox')
  await expect(c.page.getByTestId('inbox.conversation').filter({ hasText: frida.name }).getByTestId('inbox.conversationPreview')).toContainText('GIF')

  await a.context.close()
  await b.context.close()
  await c.context.close()
})
