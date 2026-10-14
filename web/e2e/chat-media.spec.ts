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
 * KLIPY is stubbed here (no live calls; `stubKlipy`): the phone asks api.klipy.com and loads
 * static.klipy.com itself, so the stub answers both, and a sent GIF is KLIPY's address in the
 * message (no copy in our storage), so the rest (send_gif, the other side, the inbox) is the
 * real thing. One journey carries both; the scaling and
 * the EXIF stripping as functions are tests/chat-media.test.ts, here the stored object
 * is looked at (SPEC.md §7: a photo's EXIF never leaves the device). The Feed's photo post (wave F3) is the last step:
 * the same file input, canvas and upload, a friend sees it in her Feed (the storage policy and the signed URL) and
 * opens it in the viewer.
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

/**
 * KLIPY, stubbed (no live calls in the flows): `api.klipy.com` answers the picker's searches
 * in KLIPY's own shape (as recorded in tests/fixtures/klipy-*.json), and `static.klipy.com`
 * serves a fixture GIF for every preview and every sent GIF, on both sides. What the phone
 * asked is recorded (the key in the path stays out of it).
 */
async function stubKlipy(page: Page) {
  const asked: Array<{ what: string; params: URLSearchParams; body?: unknown }> = []
  await page.route('https://static*.klipy.com/**', (route: Route) =>
    route.fulfill({ status: 200, contentType: 'image/gif', body: GIF, headers: { 'access-control-allow-origin': '*' } }),
  )
  await page.route('https://api.klipy.com/**', async (route: Route) => {
    const req = route.request()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const url = new URL(req.url())
    const [, , , key, , action, slug] = url.pathname.split('/')
    expect(key).toBe('e2e-stub-key')
    if (action === 'share') {
      asked.push({ what: `share:${slug}`, params: url.searchParams, body: req.postDataJSON() })
      return route.fulfill({ status: 200, json: { result: true }, headers: cors })
    }
    const q = url.searchParams.get('q')
    asked.push({ what: url.pathname.endsWith('/search') ? `search:${q}` : 'trending', params: url.searchParams })
    const word = (q ?? 'trend').replace(/\W/g, '')
    const rendition = (size: string, width: number, height: number) => ({
      webp: { url: `https://static.klipy.com/ii/e2e/${word}-${size}.webp`, width, height, size: 1000 },
    })
    const items = Array.from({ length: 6 }, (_, i) => ({
      id: 1000 + i,
      slug: `${word}${i}`,
      title: `${word} ${i}`,
      file: {
        sm: rendition(`sm${i}`, 200, 120 + (i % 3) * 40),
        md: rendition(`md${i}`, 480, 288 + (i % 3) * 96),
      },
      tags: [],
      type: 'gif',
    }))
    return route.fulfill({
      status: 200,
      json: { result: true, data: { data: items, current_page: 1, per_page: 12, has_next: true, meta: {} } },
      headers: cors,
    })
  })
  return asked
}

test('a photo from the gallery and a GIF from the picker arrive on both sides, and the inbox says "GIF"; a Feed photo post goes the same way', async ({ browser }) => {
  const { ida, berit, conversation } = await pair()
  const a = await contextFor(browser, ida)
  const b = await contextFor(browser, berit)
  try {
    const asked = await stubKlipy(a.page)
    await stubKlipy(b.page)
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

    // A GIF from the picker: KLIPY's attribution, search, then it is sent.
    await a.page.getByTestId('chat.gifButton').click()
    const picker = a.page.getByTestId('chat.gifPicker')
    await expect(picker.getByTestId('chat.gifSearch')).toHaveAttribute('placeholder', 'Search KLIPY')
    await expect(picker.getByTestId('chat.klipyMark')).toHaveText('Powered by KLIPY')
    await expect(picker.getByTestId('chat.gif')).toHaveCount(6)
    // It opens on bookish GIFs (BookTok: one KLIPY search), not on trending; a chip shows another feed.
    const feed = (name: string) => picker.locator(`[data-testid="chat.gifFeed"][data-feed="${name}"]`)
    await expect(feed('booktok')).toHaveAttribute('aria-checked', 'true')
    await expect(picker.getByTestId('chat.gif').first()).toHaveAttribute('data-gif-id', 'booktok0')
    const names = () => asked.map((x) => x.what)
    expect(names()).toContain('search:booktok')
    expect(names()).not.toContain('trending')
    // The strictest filter and German on every call; the key is the path's, nothing of hers is.
    const first = asked.find((x) => x.what === 'search:booktok')!.params
    expect(first.get('content_filter')).toBe('high')
    expect(first.get('locale')).toBe('de')
    expect(first.get('customer_id')).toMatch(/^[0-9a-f]{64}$/)
    expect(first.get('customer_id')).not.toContain(ida.id)
    await feed('trending').click()
    await expect(feed('trending')).toHaveAttribute('aria-checked', 'true')
    await expect(picker.getByTestId('chat.gif').first()).toHaveAttribute('data-gif-id', 'trend0')
    expect(names()).toContain('trending')
    // Back to BookTok: its first page is kept for the picker, so no call and its grid is there at once.
    const bookTokCalls = names().filter((x) => x === 'search:booktok').length
    await feed('booktok').click()
    await expect(feed('booktok')).toHaveAttribute('aria-checked', 'true')
    await expect(picker.getByTestId('chat.gif').first()).toHaveAttribute('data-gif-id', 'booktok0')
    expect(names().filter((x) => x === 'search:booktok')).toHaveLength(bookTokCalls)
    await feed('trending').click()
    await picker.getByTestId('chat.gifSearch').fill('Freude')
    await expect(picker.getByTestId('chat.gif').first()).toHaveAttribute('data-gif-id', 'Freude0')
    await expect(feed('trending')).toHaveAttribute('aria-checked', 'false')
    // Typing waits for a pause: one search for the word, not one per letter.
    expect(names().filter((x) => x.startsWith('search:Fr')).length).toBeLessThanOrEqual(2)
    await picker.getByTestId('chat.gif').first().click()
    await expect(picker).toHaveCount(0)
    await expect(media(a.page)).toHaveCount(3)
    await expect(media(b.page)).toHaveCount(3)
    await expect(media(b.page).last()).toHaveAttribute('data-media-kind', 'gif')
    await expect(media(b.page).last()).toHaveAttribute('data-loaded', 'true')
    await expect(media(a.page).last()).toHaveAttribute('data-loaded', 'true')
    // KLIPY's address is what the message holds: no copy in our storage, and KLIPY is told it was sent.
    const [gif] = await sql<{ media_path: string | null; media_url: string; media_width: number }>(
      `select media_path, media_url, media_width from public.messages
        where conversation_id = $1 and kind = 'media' and media_kind = 'gif'`,
      [conversation],
    )
    expect(gif).toEqual({ media_path: null, media_url: 'https://static.klipy.com/ii/e2e/Freude-md0.webp', media_width: 480 })
    await expect.poll(() => names().filter((x) => x.startsWith('share:'))).toEqual(['share:Freude0'])
    expect(asked.find((x) => x.what === 'share:Freude0')!.body).toMatchObject({ q: 'Freude' })

    // The GIF as the last message reads "GIF" in her inbox.
    await b.page.goto('/friends')
    await expect(
      b.page.getByTestId('inbox.conversation').filter({ hasText: ida.name }).getByTestId('inbox.conversationPreview'),
    ).toContainText('GIF')

    // The Feed's photo post is the same pipeline (wave F3): Ida shares the photo with EXIF for her friends, Berit sees it
    // in her Feed, opens it whole and the stored object has no metadata. (Which Vitest or pgTAP test could not guard
    // this: none — the canvas, the upload, the storage policy and the signed URL meet only in two real browsers.)
    await a.page.goto('/feed')
    await a.page.getByTestId('feed.compose').click()
    await a.page.getByTestId('feed.kind.image').click()
    await a.page.getByTestId('feed.photoInput').setInputFiles({
      name: 'sessel.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from(await tinyJpeg().arrayBuffer()),
    })
    await expect(a.page.getByTestId('feed.composerPhoto')).toHaveCount(1)
    await a.page.getByTestId('feed.visibility.friends').click()
    await a.page.getByTestId('feed.composerText').fill('Mein Lesesessel')
    await a.page.getByTestId('feed.composer.action').click()
    await expect(a.page.getByTestId('feed.composer')).toHaveCount(0)

    await b.page.goto('/feed')
    const card = b.page.getByTestId('feed.post').filter({ hasText: 'Mein Lesesessel' })
    await expect(card.getByTestId('feed.image')).toHaveCount(1)
    await expect(card.locator('[data-testid="feed.image"] img')).toBeVisible()
    await expect.poll(() => card.locator('[data-testid="feed.image"] img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    await card.getByTestId('feed.image').click()
    await expect(b.page.getByTestId('feed.viewerImage')).toBeVisible()
    await b.page.getByTestId('feed.viewerClose').click()
    await expect(b.page.getByTestId('feed.viewer')).toHaveCount(0)

    const [posted] = await sql<{ path: string; visibility: string }>(
      `select i.path, p.visibility from public.feed_post_images i join public.feed_posts p on p.id = i.post_id where p.author_id = $1`,
      [ida.id],
    )
    expect(posted!.visibility).toBe('friends')
    const { data: feedObject } = await berit.client.storage.from('feed-media').download(posted!.path)
    expect(hasMetadata(new Uint8Array(await feedObject!.arrayBuffer()))).toBe(false)
  } finally {
    await a.context.close()
    await b.context.close()
  }
})
