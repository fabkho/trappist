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
 * other side, the inbox) is the real thing. One journey carries both; the scaling and
 * the EXIF stripping as functions are tests/chat-media.test.ts, here the stored object
 * is looked at (SPEC.md §7: a photo's EXIF never leaves the device).
 */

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
  await page.goto(`/friends/${conversation}`)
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
    const body = req.postDataJSON() as { action: string; q?: string; topic?: string; id?: string; conversation?: string }
    asked.push(body.action === 'search' ? `search:${body.q}` : body.action === 'topic' ? `topic:${body.topic}` : body.action)
    if (body.action === 'send') {
      expect(body.conversation).toBe(conversation)
      // What the function does: our copy in her folder of the conversation.
      const path = `${conversation}/${sender.id}/${crypto.randomUUID()}.gif`
      const { error } = await sender.client.storage.from('chat-media').upload(path, GIF, { contentType: 'image/gif' })
      if (error) throw error
      return route.fulfill({ status: 200, json: { path, width: 160, height: 120 }, headers: { 'access-control-allow-origin': '*' } })
    }
    const q = body.action === 'search' ? (body.q ?? '') : body.action === 'topic' ? (body.topic ?? '') : 'trend'
    const items = Array.from({ length: 6 }, (_, i) => ({ id: `${q.replace(/\W/g, '')}${i}`, width: 200, height: 120 + (i % 3) * 40 }))
    return route.fulfill({ status: 200, json: { items, next: 6 }, headers: { 'access-control-allow-origin': '*' } })
  })
  return asked
}

test('a photo from the gallery and a GIF from the picker arrive on both sides, and the inbox says "GIF"', async ({ browser }) => {
  const { ida, berit, conversation } = await pair()
  const a = await contextFor(browser, ida)
  const b = await contextFor(browser, berit)
  try {
    const asked = await stubGifs(a.page, ida, conversation)
    await openChat(a.page, conversation, berit.name)
    await openChat(b.page, conversation, ida.name)
    const media = (page: Page) => page.getByTestId('chat.media')

    // A big landscape PNG: it arrives as a JPEG, 1600 px on the long edge, on both sides.
    await a.page.getByTestId('chat.photoInput').setInputFiles(landscapePng(2400, 1800))
    await expect(media(a.page).last()).toHaveAttribute('data-loaded', 'true')
    await expect(media(b.page).last()).toHaveAttribute('data-loaded', 'true')
    await expect(media(b.page).last()).toHaveAttribute('data-media-kind', 'image')
    const [row] = await sql<{ media_width: number; media_height: number; mime: string }>(
      `select m.media_width, m.media_height, o.metadata ->> 'mimetype' as mime
         from public.messages m join storage.objects o on o.bucket_id = 'chat-media' and o.name = m.media_path
        where m.conversation_id = $1 and m.kind = 'media'`,
      [conversation],
    )
    expect(row).toMatchObject({ media_width: 1600, media_height: 1200, mime: 'image/jpeg' })

    // A photo with EXIF (camera, place): the stored object has none.
    await a.page.getByTestId('chat.photoInput').setInputFiles({
      name: 'kamera.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from(await tinyJpeg().arrayBuffer()),
    })
    await expect(media(a.page)).toHaveCount(2)
    await expect(media(a.page).last()).toHaveAttribute('data-loaded', 'true')
    await expect
      .poll(async () => (await sql<{ n: number }>(
        `select count(*)::int as n from public.messages where conversation_id = $1 and kind = 'media'`, [conversation]))[0]!.n)
      .toBe(2)
    const [second] = await sql<{ media_path: string }>(
      `select media_path from public.messages where conversation_id = $1 and kind = 'media' order by created_at desc limit 1`,
      [conversation],
    )
    const { data: stored } = await berit.client.storage.from('chat-media').download(second!.media_path)
    const bytes = new Uint8Array(await stored!.arrayBuffer())
    expect(hasMetadata(new Uint8Array(await tinyJpeg().arrayBuffer()))).toBe(true)
    expect(hasMetadata(bytes)).toBe(false)

    // A tap on a photo: full screen, and back.
    await media(b.page).first().click()
    await expect(b.page.getByTestId('chat.viewerImage')).toBeVisible()
    await b.page.getByTestId('chat.viewerClose').click()
    await expect(b.page.getByTestId('chat.viewer')).toHaveCount(0)

    // A GIF from the picker: search, attribution, then it is sent.
    await a.page.getByTestId('chat.gifButton').click()
    const picker = a.page.getByTestId('chat.gifPicker')
    await expect(picker.getByTestId('chat.giphyMark')).toHaveAttribute('alt', 'Powered by GIPHY')
    await expect(picker.getByTestId('chat.gif')).toHaveCount(6)
    // It opens on bookish GIFs (BookTok), not on GIPHY's trending; a chip shows another feed.
    const feed = (name: string) => picker.locator(`[data-testid="chat.gifFeed"][data-feed="${name}"]`)
    await expect(feed('booktok')).toHaveAttribute('aria-checked', 'true')
    await expect(picker.getByTestId('chat.gif').first()).toHaveAttribute('data-gif-id', 'booktok0')
    expect(asked).toContain('topic:booktok')
    expect(asked).not.toContain('trending')
    await feed('trending').click()
    await expect(feed('trending')).toHaveAttribute('aria-checked', 'true')
    await expect(picker.getByTestId('chat.gif').first()).toHaveAttribute('data-gif-id', 'trend0')
    expect(asked).toContain('trending')
    await picker.getByTestId('chat.gifSearch').fill('Freude')
    await expect(picker.getByTestId('chat.gif').first()).toHaveAttribute('data-gif-id', 'Freude0')
    await expect(feed('trending')).toHaveAttribute('aria-checked', 'false')
    // Typing waits for a pause: one search for the word, not one per letter.
    expect(asked.filter((x) => x.startsWith('search:')).length).toBeLessThanOrEqual(2)
    await picker.getByTestId('chat.gif').first().click()
    await expect(picker).toHaveCount(0)
    await expect(media(a.page)).toHaveCount(3)
    await expect(media(b.page)).toHaveCount(3)
    await expect(media(b.page).last()).toHaveAttribute('data-media-kind', 'gif')
    await expect(media(b.page).last()).toHaveAttribute('data-loaded', 'true')
    expect(asked).toContain('send')

    // The GIF as the last message reads "GIF" in her inbox.
    await b.page.goto('/friends')
    await expect(
      b.page.getByTestId('inbox.conversation').filter({ hasText: ida.name }).getByTestId('inbox.conversationPreview'),
    ).toContainText('GIF')
  } finally {
    await a.context.close()
    await b.context.close()
  }
})
