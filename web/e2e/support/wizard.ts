import { randomUUID } from 'node:crypto'
import { deflateSync } from 'node:zlib'
import { expect, type Page } from '@playwright/test'
import {
  createInviteCode,
  readMailedCode,
  sql,
  TEST_WEEKEND_PREFIX,
  uniqueEmail,
} from '../../tests/support/stack'
import { seedFeatureIntroSeen } from './feature-intro'

/**
 * What the wizard flows share: a member who signed up through the screens, a
 * weekend of the test's own, a fixed answer from the city search and a
 * picture to upload. Everything a flow creates carries the run's TEST_DOMAIN
 * or weekend prefix, so the Vitest teardown sweeps it.
 */

// ------------------------------------------------------------------ people

/**
 * A fresh address through the real way in: invite, consent, mailed code. Ends
 * signed in. With `weekendId` the invite code belongs to that weekend, so she
 * has it from the start; without, the code is one of the Orga's (no weekend).
 */
export async function signUpThroughScreens(
  page: Page,
  prefix = 'e2e-wizard',
  { weekendId = null }: { weekendId?: string | null } = {},
): Promise<string> {
  const email = uniqueEmail(prefix)
  const invite = await createInviteCode({ maxUses: 1, weekendId })

  await page.goto('/')
  await expect(page).toHaveURL(/\/sign-in$/)
  await page.getByTestId('signIn.email').fill(email)
  await page.getByTestId('signIn.submit').click()
  await expect(page).toHaveURL(/\/sign-up$/)
  await page.getByTestId('signUp.inviteCode').fill(invite)
  await page.getByTestId('signUp.terms').check()
  await page.getByTestId('signUp.submit').click()
  await expect(page).toHaveURL(/\/verify$/)
  await page.getByTestId('verify.code').fill(await readMailedCode(email))
  await expect(page).not.toHaveURL(/\/(verify|sign-in|sign-up)$/)
  const [row] = await sql<{ id: string }>('select id from auth.users where email = $1', [email])
  if (!row) throw new Error(`No account for ${email}`)
  await seedFeatureIntroSeen(page, row.id)
  return email
}

/** Signs a member in who already exists (made by a Node fixture). */
export async function signInThroughScreens(page: Page, email: string): Promise<void> {
  const [row] = await sql<{ id: string }>('select id from auth.users where email = $1', [email])
  if (!row) throw new Error(`No account for ${email}`)
  await seedFeatureIntroSeen(page, row.id)
  await page.goto('/')
  await page.getByTestId('signIn.email').fill(email)
  await page.getByTestId('signIn.submit').click()
  await expect(page).toHaveURL(/\/verify$/)
  await page.getByTestId('verify.code').fill(await readMailedCode(email))
  await expect(page).not.toHaveURL(/\/(verify|sign-in|sign-up)$/)
}

export type ProfileRow = {
  id: string
  name: string | null
  /** ISO `YYYY-MM-DD`. */
  birth_date: string | null
  city: string | null
  genres: string[] | null
  genre_other: string | null
  bio: string | null
  avatar_path: string | null
  wizard_step: string | null
  completed_at: Date | null
}

/** Her row as the database holds it, read over SQL: the screens' claims checked at the source. */
export async function profileOf(email: string): Promise<ProfileRow> {
  const [row] = await sql<ProfileRow>(
    `select p.id, p.name, to_char(p.birth_date, 'YYYY-MM-DD') as birth_date, p.city, p.genres, p.genre_other, p.bio, p.avatar_path,
            p.wizard_step, p.completed_at
       from public.profiles p join auth.users u on u.id = p.id
      where u.email = $1`,
    [email],
  )
  if (!row) throw new Error(`No profile for ${email}`)
  return row
}

export async function booksOf(email: string, kind: 'top' | 'hate'): Promise<string[]> {
  const rows = await sql<{ title: string }>(
    `select b.title from public.books b join auth.users u on u.id = b.profile_id
      where u.email = $1 and b.kind = $2 order by b.position`,
    [email, kind],
  )
  return rows.map((row) => row.title)
}

export async function avatarObject(
  path: string,
): Promise<{ mimetype: string; size: number } | null> {
  const [row] = await sql<{ mimetype: string; size: string }>(
    `select metadata->>'mimetype' as mimetype, metadata->>'size' as size
       from storage.objects where bucket_id = 'avatars' and name = $1`,
    [path],
  )
  return row ? { mimetype: row.mimetype, size: Number(row.size) } : null
}

/**
 * The 256 px face the app writes next to her photo (`data/avatarFace.ts`). Only a browser can make one
 * (canvas), so no Vitest run can guard this path: the flow asserts it after the wizard uploaded a photo.
 */
export async function avatarFaceObject(
  path: string,
): Promise<{ mimetype: string; size: number } | null> {
  const [row] = await sql<{ mimetype: string; size: string }>(
    `select metadata->>'mimetype' as mimetype, metadata->>'size' as size
       from storage.objects where bucket_id = 'avatars' and name = $1`,
    [path.replace(/(\.[a-z]+)$/i, '-256$1')],
  )
  return row ? { mimetype: row.mimetype, size: Number(row.size) } : null
}

// ---------------------------------------------------------------- weekends

/** Her Serien & Filme as the database holds them, in her order. */
export async function screensOf(email: string): Promise<{ title: string; kind: string | null; tmdb_id: number | null; year: number | null }[]> {
  return sql(
    `select s.title, s.kind, s.tmdb_id, s.year::int as year from public.screens s
      where s.profile_id = (select id from auth.users where email = $1) order by s.position`,
    [email],
  )
}

/** Takes her favourite books away behind her back, so completing finds one missing. */
export async function dropTopBooks(email: string): Promise<void> {
  await sql(
    `delete from public.books
      where kind = 'top' and profile_id = (select id from auth.users where email = $1)`,
    [email],
  )
}

/** An active weekend with a title the flow can find among the seed's, and the Volume number it got. */
export async function createNamedWeekend(): Promise<{ id: string; title: string; volume: number }> {
  const [row] = await sql<{ id: string; volume: number; title: string }>(
    `insert into public.weekends (title, starts_on, ends_on, location, is_active)
     values ('', '2026-05-01', '2026-05-03', $1, true) returning id, volume, title`,
    [`${TEST_WEEKEND_PREFIX} Eifel ${randomUUID().slice(0, 6)}`],
  )
  return { id: row!.id, title: row!.title, volume: row!.volume }
}

// -------------------------------------------------------------- city search

/**
 * Photon, answered locally: the flows never reach the internet. The shape is
 * Photon's own GeoJSON, so the data layer's parsing is exercised as it is.
 */
export const PHOTON_ANSWER = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [7.8494005, 47.9960901] },
      properties: {
        name: 'Freiburg im Breisgau',
        osm_key: 'place',
        osm_value: 'city',
        countrycode: 'DE',
        state: 'Baden-Württemberg',
      },
    },
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [9.2908, 53.8247] },
      properties: {
        name: 'Freiburg (Elbe)',
        osm_key: 'place',
        osm_value: 'village',
        countrycode: 'DE',
        county: 'Landkreis Stade',
        state: 'Niedersachsen',
      },
    },
    {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [13.3399, 50.9119] },
      properties: {
        name: 'Freiberg',
        osm_key: 'place',
        osm_value: 'town',
        countrycode: 'DE',
        county: 'Landkreis Mittelsachsen',
        state: 'Sachsen',
      },
    },
  ],
}

export async function stubPhoton(page: Page): Promise<string[]> {
  const asked: string[] = []
  await page.route('https://photon.komoot.io/api/**', async (route) => {
    asked.push(new URL(route.request().url()).searchParams.get('q') ?? '')
    await route.fulfill({ json: PHOTON_ANSWER, headers: { 'access-control-allow-origin': '*' } })
  })
  return asked
}

/**
 * Geoapify's autocomplete (`format=json`), answered locally. The e2e server
 * runs with a stand-in key (playwright.config.ts), so every search goes here
 * first, as in production. `status` other than 200 makes it fail (the search
 * then says it is unavailable; with a key, Photon is never asked). Places can
 * be added, e.g. one the database will refuse.
 */
export const GEOAPIFY_ANSWER = {
  results: [
    {
      city: 'Freiburg im Breisgau',
      county: 'Freiburg im Breisgau',
      state: 'Baden-Württemberg',
      country_code: 'de',
      result_type: 'city',
      lat: 47.9960901,
      lon: 7.8494005,
    },
    {
      city: 'Freiburg (Elbe)',
      county: 'Landkreis Stade',
      state: 'Niedersachsen',
      country_code: 'de',
      result_type: 'city',
      lat: 53.8247,
      lon: 9.2908,
    },
    {
      city: 'Freiberg',
      county: 'Landkreis Mittelsachsen',
      state: 'Sachsen',
      country_code: 'de',
      result_type: 'city',
      lat: 50.9119,
      lon: 13.3399,
    },
  ],
  query: { text: 'Freib' },
}

export async function stubGeoapify(
  page: Page,
  { status = 200, extra = [] }: { status?: number; extra?: object[] } = {},
): Promise<string[]> {
  const asked: string[] = []
  await page.route('https://api.geoapify.com/v1/geocode/autocomplete**', async (route) => {
    asked.push(new URL(route.request().url()).searchParams.get('text') ?? '')
    const headers = { 'access-control-allow-origin': '*' }
    if (status !== 200) {
      await route.fulfill({ status, json: { message: 'stubbed failure' }, headers })
      return
    }
    await route.fulfill({
      json: { ...GEOAPIFY_ANSWER, results: [...GEOAPIFY_ANSWER.results, ...extra] },
      headers,
    })
  })
  return asked
}

// ------------------------------------------------------------------ picture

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

/**
 * A landscape PNG made on the spot (1600 × 1200, two warm bands and a circle),
 * so the crop has something to cut and the resize something to shrink: the
 * upload has to come out as a JPEG of at most 1024 px.
 */
export function landscapePng(
  width = 1600,
  height = 1200,
): { name: string; mimeType: string; buffer: Buffer } {
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1)
    raw[row] = 0
    for (let x = 0; x < width; x++) {
      const inCircle = (x - width / 2) ** 2 + (y - height / 2) ** 2 < (height / 4) ** 2
      const [r, g, b] = inCircle
        ? [62, 80, 129]
        : y < height / 2
          ? [212, 173, 161]
          : [160, 186, 183]
      raw[row + 1 + x * 3] = r
      raw[row + 2 + x * 3] = g
      raw[row + 3 + x * 3] = b
    }
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bit depth
  header[9] = 2 // truecolour
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
  return { name: 'urlaub.png', mimeType: 'image/png', buffer: png }
}

// ------------------------------------------------------------------ books

/** The three Lieblingsbücher a profile needs (the Lieblingsbücher step does not go on with fewer). */
export const THREE_BOOKS = ['Middlemarch', 'Die Wand', 'Stoner']

/** Fills the first places of a list one after the other (`enterBook`). */
export async function enterBooks(page: Page, field: string, titles: readonly string[]): Promise<void> {
  for (const [index, title] of titles.entries()) await enterBook(page, field, index, title)
}

/**
 * Fills a place of a book list the way a member does it now: a tap on the place opens the search
 * palette, she types the title and takes it as typed (Return, „… so eintragen“). `field` is the
 * list's title test id (`wizardTop.title`, `wizardMore.sub.title`).
 */
export async function enterBook(page: Page, field: string, index: number, title: string): Promise<void> {
  // A place that is not there yet (a list grows with its books): „Buch hinzufügen“ opens it, and its search.
  if ((await page.getByTestId(field).count()) <= index) await page.getByTestId(field.replace(/\.title$/, '.add')).click()
  else await page.getByTestId(field).nth(index).click()
  const query = page.getByTestId(`${field}Query`)
  await query.fill(title)
  await query.press('Enter')
  await expect(page.getByTestId(`${field}Palette`)).toHaveCount(0)
  await expect(page.getByTestId(field).nth(index)).toHaveText(title)
}
