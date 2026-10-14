import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { devices, expect, test, type Page } from '@playwright/test'
import { createFeed, newPostId, type FeedImage } from '../app/data/feed'
import { connectMembers } from '../tests/support/conversation'
import { completeMember, signUpMember } from '../tests/support/member'
import { signInWithSession } from '../e2e/support/session'
import { sampleGif } from '../e2e/support/gif'

/**
 * Photo posts (wave F3): 390 × 844 in Papier and Blau into FEED_SHOTS — the cards with one, two, three and four
 * photos, the composer with photos, and the viewer with its morph half way. A script, not a test
 * (run: playwright test -c playwright.guide.config.ts feed-photos-shots).
 */
const OUT = process.env.FEED_SHOTS || '/tmp/feed-photos-shots'
mkdirSync(OUT, { recursive: true })

test.use({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', timezoneId: 'Europe/Berlin' })

async function setTheme(page: Page, theme: 'papier' | 'blau') {
  await page.addInitScript((t) => window.localStorage.setItem('bookretreats.theme', t), theme)
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(bytes: Buffer): number {
  let c = 0xffffffff
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}

type Rgb = [number, number, number]
/** A little scene made on the spot: a sky-to-ground gradient, a sun and a stack of books, in a palette. */
function scene(width: number, height: number, sky: Rgb, ground: Rgb, sun: Rgb, books: Rgb[]): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height)
  const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1)
    for (let x = 0; x < width; x++) {
      let px = mix(sky, ground, y / height)
      const inSun = (x - width * 0.72) ** 2 + (y - height * 0.3) ** 2 < (height * 0.13) ** 2
      if (inSun) px = sun
      const bx = x - width * 0.14
      const by = y - height * 0.55
      if (bx > 0 && bx < width * 0.4) {
        const level = Math.floor(by / (height * 0.1))
        if (level >= 0 && level < books.length) px = books[level]!
      }
      raw[row + 1 + x * 3] = px[0]
      raw[row + 2 + x * 3] = px[1]
      raw[row + 3 + x * 3] = px[2]
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 2
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

const SCENES: Array<{ w: number; h: number; png: Buffer }> = [
  { w: 800, h: 600, png: scene(800, 600, [226, 190, 168], [120, 90, 84], [250, 232, 190], [[62, 80, 129], [176, 96, 80], [92, 128, 110]]) },
  { w: 600, h: 800, png: scene(600, 800, [168, 196, 214], [70, 92, 120], [255, 246, 214], [[190, 120, 90], [54, 70, 102], [208, 172, 96], [100, 60, 80]]) },
  { w: 800, h: 600, png: scene(800, 600, [210, 176, 196], [96, 70, 100], [250, 214, 170], [[60, 100, 96], [176, 80, 90]]) },
  { w: 700, h: 700, png: scene(700, 700, [190, 210, 176], [86, 108, 86], [250, 238, 200], [[150, 86, 70], [70, 90, 140], [200, 160, 80]]) },
]

test('feed photo shots', async ({ browser }) => {
  test.setTimeout(240_000)
  const ida = await signUpMember('Ida Brandt')
  const berit = await signUpMember('Berit Kaiser')
  for (const m of [ida, berit]) await completeMember(m)
  await connectMembers(ida, berit)

  const post = async (count: number, body: string) => {
    const images: FeedImage[] = []
    for (const s of SCENES.slice(0, count)) {
      const stored = await createFeed(ida.client).uploadImage(new Blob([new Uint8Array(s.png)], { type: 'image/jpeg' }))
      if (stored.error) throw new Error(stored.error)
      images.push({ path: stored.data, width: s.w, height: s.h, kind: 'image' })
    }
    const created = await createFeed(ida.client).create(newPostId(), 'all', body, images)
    if (created.error) throw new Error(created.error)
    return created.data.id
  }
  // Oldest first: the four-photo card ends up on top.
  await post(1, 'Mein Platz für den Sonntag.')
  await post(2, 'Die Ausbeute vom Flohmarkt.')
  const threePhotos = await post(3, 'Unser Leseabend, gestern.')
  await post(4, 'Die vier Neuen im Regal.')

  // Under the three-photo post: words, then a GIF alone (a GIF from KLIPY: its address and size).
  const gif = { url: 'https://static.klipy.com/ii/e2e/freude.webp', width: 480, height: 288 }
  await createFeed(berit.client).comment(threePhotos, newPostId(), 'Wie schön, ich wäre gern dabei gewesen!')
  await createFeed(ida.client).comment(threePhotos, newPostId(), '', null, gif)

  for (const theme of ['papier', 'blau'] as const) {
    const context = await browser.newContext({ ...test.info().project.use })
    const page = await context.newPage()
    await setTheme(page, theme)
    await signInWithSession(page, berit)
    await page.goto('/feed')
    await expect(page.getByTestId('feed.image').first()).toBeVisible()
    await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-testid="feed.image"] img')).every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0))
    const shot = (name: string) => page.screenshot({ path: join(OUT, `${theme}-${name}.png`) })

    const card = (text: string) => page.getByTestId('feed.post').filter({ hasText: text })
    for (const [name, text] of [['4-fotos', 'vier Neuen'], ['3-fotos', 'Leseabend'], ['2-fotos', 'Flohmarkt'], ['1-foto', 'Sonntag']] as const) {
      await card(text).scrollIntoViewIfNeeded()
      await page.waitForTimeout(500)
      await shot(name)
    }

    // The viewer: half way through the morph, and open.
    const three = card('Leseabend').getByTestId('feed.image').first()
    await three.scrollIntoViewIfNeeded()
    await three.click()
    await page.waitForTimeout(150)
    await shot('viewer-morph')
    await page.waitForTimeout(700)
    await expect(page.getByTestId('feed.viewerImage')).toBeVisible()
    await shot('viewer')
    await page.getByTestId('feed.viewerClose').click()
    await expect(page.getByTestId('feed.viewer')).toHaveCount(0)

    // The composer with photos (the real pipeline: the file input, the canvas).
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.getByTestId('feed.compose').click()
    await expect(page.getByTestId('feed.composer')).toBeVisible()
    await shot('composer-text')
    await page.getByTestId('feed.kind.image').click()
    await page.getByTestId('feed.photoInput').setInputFiles(SCENES.slice(0, 3).map((s, i) => ({ name: `foto${i}.png`, mimeType: 'image/png', buffer: s.png })))
    await expect(page.getByTestId('feed.composerPhoto')).toHaveCount(3)
    await page.getByTestId('feed.composerText').fill('Drei Fotos vom Wochenende.')
    await page.waitForTimeout(500)
    await shot('composer-fotos')
    await context.close()

    // The comments of the three-photo post, with a GIF, and the bar's GIF chip.
    const second = await browser.newContext({ ...test.info().project.use })
    const post3 = await second.newPage()
    await setTheme(post3, theme)
    await post3.route('https://static*.klipy.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/gif', body: sampleGif() }))
    await signInWithSession(post3, berit)
    await post3.goto(`/feed/${threePhotos}`)
    await expect(post3.getByTestId('feed.commentGif')).toBeVisible()
    await post3.getByTestId('feed.commentGif').evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await post3.waitForTimeout(600)
    await post3.screenshot({ path: join(OUT, `${theme}-kommentar-gif.png`) })
    await second.close()
  }
})
